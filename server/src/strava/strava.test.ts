import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { destination, pathLength, type Coord3, type LngLat } from '../geo.js';
import type { Router } from '../routing/types.js';
import { createStravaClient, type StravaActivity, type StravaClient } from './client.js';
import { KnownRoads } from './knownRoads.js';
import { decodePolyline } from './polyline.js';
import { StravaService } from './service.js';

const start: LngLat = [-9.1393, 38.7223];

describe('decodePolyline', () => {
  it('descodifica o exemplo oficial da Google', () => {
    const points = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(points).toHaveLength(3);
    expect(points[0]![0]).toBeCloseTo(-120.2, 5);
    expect(points[0]![1]).toBeCloseTo(38.5, 5);
    expect(points[2]![0]).toBeCloseTo(-126.453, 5);
    expect(points[2]![1]).toBeCloseTo(43.252, 5);
  });

  it('devolve lista vazia para string vazia', () => {
    expect(decodePolyline('')).toEqual([]);
  });
});

describe('KnownRoads', () => {
  it('densifica segmentos longos e mede a fração conhecida de um percurso', () => {
    const roads = new KnownRoads();
    // Um único segmento de 2 km (como numa polyline simplificada).
    const end = destination(start, 90, 2_000);
    roads.addPath([start, end]);

    const sameRoad = Array.from({ length: 21 }, (_, i) => destination(start, 90, i * 100));
    expect(roads.coverage(sameRoad)).toBe(1);

    const elsewhere = Array.from({ length: 21 }, (_, i) => destination(destination(start, 0, 3_000), 90, i * 100));
    expect(roads.coverage(elsewhere)).toBe(0);

    // Metade por estrada conhecida, metade por estrada nova.
    const half = [...sameRoad.slice(0, 11), ...Array.from({ length: 10 }, (_, i) => destination(sameRoad[10]!, 0, (i + 1) * 100))];
    expect(roads.coverage(half)).toBeCloseTo(0.5, 1);
  });

  it('tolera desvios de ~20 m (GPS e simplificação)', () => {
    const roads = new KnownRoads();
    roads.addPath([start, destination(start, 90, 1_000)]);
    expect(roads.isKnown(destination(destination(start, 90, 500), 0, 20))).toBe(true);
    expect(roads.isKnown(destination(destination(start, 90, 500), 0, 150))).toBe(false);
  });
});

/** Cliente falso do Strava: uma atividade em linha reta para leste da partida. */
function fakeClient(overrides: Partial<StravaClient> = {}): StravaClient {
  const ridden = [start, destination(start, 90, 5_000)];
  const encode = (points: LngLat[]) => {
    // Codificador mínimo de polylines (só para os testes).
    let out = '';
    let prevLat = 0;
    let prevLng = 0;
    const enc = (v: number) => {
      let n = v < 0 ? ~(v << 1) : v << 1;
      while (n >= 0x20) {
        out += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
        n >>= 5;
      }
      out += String.fromCharCode(n + 63);
    };
    for (const [lng, lat] of points) {
      const la = Math.round(lat * 1e5);
      const ln = Math.round(lng * 1e5);
      enc(la - prevLat);
      enc(ln - prevLng);
      prevLat = la;
      prevLng = ln;
    }
    return out;
  };
  const activities: StravaActivity[] = [
    { id: 1, sportType: 'Ride', summaryPolyline: encode(ridden) },
    { id: 2, sportType: 'VirtualRide', summaryPolyline: null },
  ];
  return {
    authorizeUrl: (redirectUri, state) =>
      `https://www.strava.com/oauth/authorize?redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}`,
    exchangeCode: async () => ({
      tokens: { accessToken: 'a1', refreshToken: 'r1', expiresAt: Date.now() / 1000 + 3600 },
      athlete: { id: 7, name: 'Ana Teste' },
    }),
    refresh: async () => ({ accessToken: 'a2', refreshToken: 'r2', expiresAt: Date.now() / 1000 + 3600 }),
    listActivities: async (_token, page) => (page === 1 ? activities : []),
    ...overrides,
  };
}

describe('StravaService', () => {
  it('lê as atividades com mapa e ignora as indoor', async () => {
    const service = new StravaService(fakeClient());
    const { sessionId, loaded } = await service.connect('code');
    await loaded;
    const session = service.get(sessionId)!;
    expect(session.roadsStatus).toBe('ready');
    expect(session.activityCount).toBe(1);
    expect(session.roads.isKnown(destination(start, 90, 2_500))).toBe(true);
  });

  it('apaga as sessões ao desligar e quando expiram', async () => {
    let now = Date.now();
    const service = new StravaService(fakeClient(), { now: () => now, sessionTtlMs: 1_000 });

    const a = await service.connect('code');
    await a.loaded;
    service.disconnect(a.sessionId);
    expect(service.get(a.sessionId)).toBeUndefined();

    const b = await service.connect('code');
    await b.loaded;
    expect(service.get(b.sessionId)).toBeDefined();
    now += 1_001;
    expect(service.get(b.sessionId)).toBeUndefined();
  });

  it('renova o token quando está a expirar', async () => {
    const tokensUsed: string[] = [];
    const service = new StravaService(
      fakeClient({
        exchangeCode: async () => ({
          tokens: { accessToken: 'velho', refreshToken: 'r1', expiresAt: 0 },
          athlete: { id: 1, name: 'X' },
        }),
        listActivities: async (token) => {
          tokensUsed.push(token);
          return [];
        },
      }),
    );
    await (await service.connect('code')).loaded;
    expect(tokensUsed).toEqual(['a2']);
  });
});

describe('createStravaClient', () => {
  it('pede só permissões de leitura de atividades', () => {
    const client = createStravaClient({ clientId: '123', clientSecret: 's' });
    const url = new URL(client.authorizeUrl('http://localhost:5173/api/strava/callback', 'st'));
    expect(url.searchParams.get('scope')).toBe('activity:read_all');
    expect(url.searchParams.get('client_id')).toBe('123');
    expect(url.searchParams.get('state')).toBe('st');
  });

  it('troca o código por tokens e extrai o nome do atleta', async () => {
    let body = '';
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      body = String(init.body);
      return new Response(
        JSON.stringify({
          access_token: 'at',
          refresh_token: 'rt',
          expires_at: 123,
          athlete: { id: 9, firstname: 'Rui', lastname: 'Costa' },
        }),
      );
    }) as typeof fetch;
    const client = createStravaClient({ clientId: '1', clientSecret: 's', fetchImpl });
    const result = await client.exchangeCode('abc');
    expect(body).toContain('grant_type=authorization_code');
    expect(body).toContain('code=abc');
    expect(result).toEqual({
      tokens: { accessToken: 'at', refreshToken: 'rt', expiresAt: 123 },
      athlete: { id: 9, name: 'Rui Costa' },
    });
  });
});

describe('rotas /api/strava + /api/loops', () => {
  let close = () => {};
  afterEach(() => close());

  async function startApp() {
    const service = new StravaService(fakeClient());
    // Router falso: volta em linha reta pelos pontos, com fator de estrada.
    const router: Router = {
      route: async (points) => {
        const coordinates = points.map(([lng, lat]) => [lng, lat, 0] as Coord3);
        return { coordinates, distanceM: pathLength(coordinates) * 1.3, ascentM: 0 };
      },
    };
    const app = createApp(router, {
      strava: {
        service,
        config: { redirectUri: 'http://localhost/api/strava/callback', appUrl: 'http://localhost/', secureCookies: false },
      },
    });
    const server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    close = () => server.close();
    return { service, base: `http://localhost:${(server.address() as AddressInfo).port}` };
  }

  const cookiesFrom = (res: Response) =>
    res.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');

  it('faz o fluxo OAuth completo e devolve a novidade de cada volta', async () => {
    const { base } = await startApp();

    const login = await fetch(`${base}/api/strava/login`, { redirect: 'manual' });
    expect(login.status).toBe(302);
    const state = new URL(login.headers.get('location')!).searchParams.get('state');
    const stateCookie = cookiesFrom(login);

    const callback = await fetch(`${base}/api/strava/callback?code=abc&state=${state}&scope=read,activity:read_all`, {
      redirect: 'manual',
      headers: { cookie: stateCookie },
    });
    expect(callback.headers.get('location')).toBe('http://localhost/?strava=connected');
    const session = cookiesFrom(callback).split('; ').find((c) => c.startsWith('rr_sid='))!;

    // Espera que as atividades sejam lidas.
    let status: { connected: boolean; roads?: { status: string } } = { connected: false };
    for (let i = 0; i < 20 && status.roads?.status !== 'ready'; i++) {
      status = await (await fetch(`${base}/api/strava/status`, { headers: { cookie: session } })).json();
    }
    expect(status.connected).toBe(true);
    expect(status.roads?.status).toBe('ready');

    const loopsRes = await fetch(`${base}/api/loops`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: session },
      body: JSON.stringify({ start: { lng: start[0], lat: start[1] }, distanceKm: 10, activity: 'run', preferNew: true }),
    });
    const { loops } = (await loopsRes.json()) as { loops: { novelty?: number }[] };
    expect(loops.length).toBeGreaterThan(0);
    for (const loop of loops) {
      expect(loop.novelty).toBeGreaterThanOrEqual(0);
      expect(loop.novelty).toBeLessThanOrEqual(1);
    }
  });

  it('rejeita o callback se o state não coincidir (CSRF)', async () => {
    const { base } = await startApp();
    const res = await fetch(`${base}/api/strava/callback?code=abc&state=falso`, {
      redirect: 'manual',
      headers: { cookie: 'rr_oauth_state=verdadeiro' },
    });
    expect(res.headers.get('location')).toBe('http://localhost/?strava=error');
    expect(cookiesFrom(res)).not.toContain('rr_sid=');
  });

  it('trata a recusa do utilizador', async () => {
    const { base } = await startApp();
    const res = await fetch(`${base}/api/strava/callback?error=access_denied&state=x`, { redirect: 'manual' });
    expect(res.headers.get('location')).toBe('http://localhost/?strava=denied');
  });

  it('sem sessão, as voltas não trazem novidade', async () => {
    const { base } = await startApp();
    const res = await fetch(`${base}/api/loops`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ start: { lng: start[0], lat: start[1] }, distanceKm: 10, activity: 'run', preferNew: true }),
    });
    const { loops } = (await res.json()) as { loops: { novelty?: number }[] };
    expect(loops[0]!.novelty).toBeUndefined();
  });
});
