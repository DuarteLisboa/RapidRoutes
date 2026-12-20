import express, { type ErrorRequestHandler, type RequestHandler } from 'express';
import { z } from 'zod';
import type { LngLat } from './geo.js';
import { generateLoops, NoLoopsError, type GenerateOptions, type LoopRequest } from './loops/generateLoops.js';
import { rateLimit, type RateLimitOptions } from './rateLimit.js';
import type { Router } from './routing/types.js';

const NDJSON = 'application/x-ndjson';

const LoopRequestSchema = z.object({
  start: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  distanceKm: z.number().min(1).max(200),
  activity: z.enum(['road', 'gravel', 'mtb', 'run']),
  elevation: z.enum(['any', 'flat', 'hilly']).default('any'),
  count: z.number().int().min(1).max(5).default(3),
});

/** O mapa precisa dos mosaicos da OpenFreeMap, de um worker e de estilos inline (MapLibre). */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "connect-src 'self' https://tiles.openfreemap.org",
  "img-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const securityHeaders: RequestHandler = (_req, res, next) => {
  res.set({
    'Content-Security-Policy': CONTENT_SECURITY_POLICY,
    'Strict-Transport-Security': 'max-age=31536000',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  });
  next();
};

/** Valida o pedido antes do limite por IP, para que pedidos inválidos não gastem a quota. */
const validateLoopRequest: RequestHandler = (req, res, next) => {
  const parsed = LoopRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Pedido inválido.', details: parsed.error.issues });
    return;
  }
  const { start, distanceKm, ...rest } = parsed.data;
  res.locals.loopRequest = {
    start: [start.lng, start.lat] as LngLat,
    distanceM: distanceKm * 1000,
    ...rest,
  } satisfies LoopRequest;
  next();
};

/** Erros em JSON (ex.: corpo malformado), em vez da página HTML do Express. */
const jsonErrors: ErrorRequestHandler = (err: { status?: number }, _req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const status = err.status ?? 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status < 500 ? 'Pedido inválido.' : 'Erro interno.' });
};

export interface AppOptions {
  generateOptions?: GenerateOptions;
  /** Pasta do frontend compilado (web/dist). Se indicada, a API também serve o site. */
  staticDir?: string;
  /** Limite de pedidos de voltas por IP. */
  loopsRateLimit?: RateLimitOptions;
  /** Atrás de um proxy (Render, Caddy...): usar o IP real do cliente. */
  trustProxy?: boolean;
}

export function createApp(
  router: Router,
  {
    generateOptions = {},
    staticDir,
    loopsRateLimit = { windowMs: 60_000, max: 6 },
    trustProxy = false,
  }: AppOptions = {},
) {
  const app = express();
  if (trustProxy) app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/loops', validateLoopRequest, rateLimit(loopsRateLimit), async (req, res) => {
    const loopRequest = res.locals.loopRequest as LoopRequest;

    // Se o cliente fechar a página, não vale a pena continuar a pedir rotas.
    const abort = new AbortController();
    res.on('close', () => abort.abort());

    const failure = (err: unknown) => {
      if (err instanceof NoLoopsError) return { status: 422, error: err.message };
      console.error(err);
      return { status: 500, error: 'Erro interno ao gerar voltas.' };
    };

    // Com "Accept: application/x-ndjson", a resposta é uma linha JSON por evento:
    // {"type":"progress","done":2,"total":6} ... e no fim {"type":"result","loops":[...]}
    // (ou {"type":"error",...}). Assim o browser pode mostrar o progresso real.
    if (req.get('accept')?.includes(NDJSON)) {
      res.status(200);
      res.set({ 'Content-Type': `${NDJSON}; charset=utf-8`, 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
      res.flushHeaders();
      const send = (event: object) => {
        if (!res.writableEnded && !res.destroyed) res.write(`${JSON.stringify(event)}\n`);
      };
      try {
        const loops = await generateLoops(router, loopRequest, {
          ...generateOptions,
          signal: abort.signal,
          onProgress: (done, total) => send({ type: 'progress', done, total }),
        });
        send({ type: 'result', loops });
      } catch (err) {
        send({ type: 'error', ...failure(err) });
      }
      res.end();
      return;
    }

    try {
      const loops = await generateLoops(router, loopRequest, { ...generateOptions, signal: abort.signal });
      res.json({ loops });
    } catch (err) {
      const { status, error } = failure(err);
      res.status(status).json({ error });
    }
  });

  // Rotas /api desconhecidas: 404 em JSON (não devolver o index.html).
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Não encontrado.' });
  });

  if (staticDir) {
    // Ficheiros com hash no nome (assets/) podem ficar em cache "para sempre".
    app.use(
      express.static(staticDir, {
        setHeaders: (res, filePath) => {
          if (/[\\/]assets[\\/]/.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        },
      }),
    );
  }

  // As páginas do site usam o hash (#/termos), por isso qualquer outro caminho não existe.
  app.use((_req, res) => {
    res
      .status(404)
      .type('html')
      .send(
        '<!doctype html><html lang="pt-PT"><meta charset="utf-8"><title>Página não encontrada · RapidRoutes</title>' +
          '<h1>Página não encontrada</h1><p><a href="/">Voltar ao RapidRoutes</a></p></html>',
      );
  });

  app.use(jsonErrors);

  return app;
}
