import cors from 'cors';
import express from 'express';
import { z } from 'zod';
import { generateLoops, NoLoopsError, type GenerateOptions } from './loops/generateLoops.js';
import type { Router } from './routing/types.js';
import { readCookie, SESSION_COOKIE, stravaRoutes, type StravaRoutesConfig } from './strava/routes.js';
import type { StravaService } from './strava/service.js';

const LoopRequestSchema = z.object({
  start: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  distanceKm: z.number().min(1).max(200),
  activity: z.enum(['road', 'gravel', 'mtb', 'run']),
  elevation: z.enum(['any', 'flat', 'hilly']).default('any'),
  count: z.number().int().min(1).max(5).default(3),
  preferNew: z.boolean().default(false),
});

export interface AppOptions {
  generateOptions?: GenerateOptions;
  /** Integração com o Strava (opcional: só ativa se houver credenciais). */
  strava?: { service: StravaService; config: StravaRoutesConfig };
}

export function createApp(router: Router, { generateOptions = {}, strava }: AppOptions = {}) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  if (strava) {
    app.use('/api/strava', stravaRoutes(strava.service, strava.config));
  } else {
    app.get('/api/strava/status', (_req, res) => {
      res.json({ configured: false, connected: false });
    });
  }

  app.post('/api/loops', async (req, res) => {
    const parsed = LoopRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Pedido inválido.', details: parsed.error.issues });
      return;
    }
    const { start, distanceKm, activity, elevation, count, preferNew } = parsed.data;

    const session = strava?.service.get(readCookie(req, SESSION_COOKIE));
    const knownRoads = session?.roadsStatus === 'ready' ? session.roads : undefined;

    try {
      const loops = await generateLoops(
        router,
        {
          start: [start.lng, start.lat],
          distanceM: distanceKm * 1000,
          activity,
          elevation,
          count,
          knownRoads,
          preferNew: preferNew && knownRoads !== undefined,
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

  return app;
}
