import { randomUUID } from 'node:crypto';
import express, { type Request, type Response } from 'express';
import { SESSION_TTL_MS, type StravaService } from './service.js';

export const SESSION_COOKIE = 'rr_sid';
const STATE_COOKIE = 'rr_oauth_state';

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}

export interface StravaRoutesConfig {
  /** URL de callback registado na app do Strava (ex.: http://localhost:5173/api/strava/callback). */
  redirectUri: string;
  /** Para onde voltar no frontend depois do login. */
  appUrl: string;
  secureCookies: boolean;
}

export function stravaRoutes(service: StravaService, config: StravaRoutesConfig) {
  const router = express.Router();
  const cookieOptions = { httpOnly: true, sameSite: 'lax' as const, secure: config.secureCookies, path: '/' };
  const back = (res: Response, result: string) => res.redirect(`${config.appUrl}?strava=${result}`);

  router.get('/status', (req, res) => {
    const session = service.get(readCookie(req, SESSION_COOKIE));
    if (!session) {
      res.json({ configured: true, connected: false });
      return;
    }
    res.json({
      configured: true,
      connected: true,
      athlete: session.athlete,
      roads: { status: session.roadsStatus, activityCount: session.activityCount },
    });
  });

  router.get('/login', (_req, res) => {
    // O "state" protege contra CSRF: o callback só é aceite se coincidir com este cookie.
    const state = randomUUID();
    res.cookie(STATE_COOKIE, state, { ...cookieOptions, maxAge: 10 * 60_000 });
    res.redirect(service.client.authorizeUrl(config.redirectUri, state));
  });

  router.get('/callback', async (req, res) => {
    const { code, state, error, scope } = req.query;
    const expectedState = readCookie(req, STATE_COOKIE);
    res.clearCookie(STATE_COOKIE, cookieOptions);

    if (error) return back(res, 'denied');
    if (typeof code !== 'string' || typeof state !== 'string' || !expectedState || state !== expectedState) {
      return back(res, 'error');
    }
    if (typeof scope === 'string' && !scope.split(',').some((s) => s.startsWith('activity:read'))) {
      // O utilizador desmarcou a permissão de ler atividades.
      return back(res, 'denied');
    }

    try {
      const { sessionId } = await service.connect(code);
      res.cookie(SESSION_COOKIE, sessionId, { ...cookieOptions, maxAge: SESSION_TTL_MS });
      back(res, 'connected');
    } catch (err) {
      console.error(err);
      back(res, 'error');
    }
  });

  router.post('/logout', (req, res) => {
    service.disconnect(readCookie(req, SESSION_COOKIE));
    res.clearCookie(SESSION_COOKIE, cookieOptions);
    res.status(204).end();
  });

  return router;
}
