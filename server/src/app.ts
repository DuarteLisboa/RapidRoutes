import cors from 'cors';
import express from 'express';
import { z } from 'zod';
import { generateLoops, NoLoopsError, type GenerateOptions } from './loops/generateLoops.js';
import { rateLimit, type RateLimitOptions } from './rateLimit.js';
import type { Router } from './routing/types.js';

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
  app.use(cors());
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/loops', rateLimit(loopsRateLimit), async (req, res) => {
    const parsed = LoopRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Pedido inválido.', details: parsed.error.issues });
      return;
    }
    const { start, distanceKm, activity, elevation, count } = parsed.data;

    try {
      const loops = await generateLoops(
        router,
        {
          start: [start.lng, start.lat],
          distanceM: distanceKm * 1000,
          activity,
          elevation,
          count,
        },
        generateOptions,
      );
      res.json({ loops });
    } catch (err) {
      if (err instanceof NoLoopsError) {
        res.status(422).json({ error: err.message });
        return;
      }
      console.error(err);
      res.status(500).json({ error: 'Erro interno ao gerar voltas.' });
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
    app.get(/.*/, (_req, res) => {
      res.sendFile('index.html', { root: staticDir });
    });
  }

  return app;
}
