import { createApp } from './app.js';
import { createBRouter } from './routing/brouter.js';
import { createStravaClient } from './strava/client.js';
import { StravaService } from './strava/service.js';

try {
  process.loadEnvFile();
} catch {
  // Sem ficheiro .env: usam-se os valores por omissão.
}

const env = process.env;
const port = Number(env.API_PORT ?? 3001);
const brouterUrl = env.BROUTER_URL ?? 'https://brouter.de/brouter';
const appUrl = env.APP_URL ?? 'http://localhost:5173/';

const strava =
  env.STRAVA_CLIENT_ID && env.STRAVA_CLIENT_SECRET
    ? {
        service: new StravaService(
          createStravaClient({ clientId: env.STRAVA_CLIENT_ID, clientSecret: env.STRAVA_CLIENT_SECRET }),
        ),
        config: {
          redirectUri: env.STRAVA_REDIRECT_URI ?? new URL('api/strava/callback', appUrl).href,
          appUrl,
          secureCookies: appUrl.startsWith('https://'),
        },
      }
    : undefined;

createApp(createBRouter(brouterUrl), { strava }).listen(port, () => {
  console.log(`API em http://localhost:${port} (BRouter: ${brouterUrl})`);
  console.log(strava ? 'Strava: ativo' : 'Strava: desativado (define STRAVA_CLIENT_ID e STRAVA_CLIENT_SECRET)');
});
