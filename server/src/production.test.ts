import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, type AppOptions } from './app.js';
import { pathLength, type Coord3 } from './geo.js';
import type { Router } from './routing/types.js';

const router: Router = {
  route: async (points) => {
    const coordinates = points.map(([lng, lat]) => [lng, lat, 0] as Coord3);
    return { coordinates, distanceM: pathLength(coordinates) * 1.3, ascentM: 0 };
  },
};

let close = () => {};
afterEach(() => close());

async function start(options: AppOptions) {
  const server = createApp(router, options).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  close = () => server.close();
  return `http://localhost:${(server.address() as AddressInfo).port}`;
}

const loopsRequest = (base: string) =>
  fetch(`${base}/api/loops`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ start: { lat: 38.72, lng: -9.14 }, distanceKm: 10, activity: 'run' }),
  });

describe('limite de pedidos', () => {
  it('responde 429 com Retry-After quando se excede o limite', async () => {
    const base = await start({ loopsRateLimit: { windowMs: 60_000, max: 2 } });
    expect((await loopsRequest(base)).status).toBe(200);
    expect((await loopsRequest(base)).status).toBe(200);
    const blocked = await loopsRequest(base);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('não conta os pedidos inválidos', async () => {
    const base = await start({ loopsRateLimit: { windowMs: 60_000, max: 1 } });
    for (let i = 0; i < 3; i++) {
      const res = await fetch(`${base}/api/loops`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      expect(res.status).toBe(400);
    }
    expect((await loopsRequest(base)).status).toBe(200);
  });
});

describe('frontend em produção', () => {
  const staticDir = mkdtempSync(join(tmpdir(), 'rapidroutes-web-'));
  mkdirSync(join(staticDir, 'assets'));
  writeFileSync(join(staticDir, 'index.html'), '<!doctype html><title>RapidRoutes</title>');
  writeFileSync(join(staticDir, 'assets', 'app-abc123.js'), 'console.log(1)');

  it('serve o index.html e os assets com cache longa', async () => {
    const base = await start({ staticDir });
    const page = await fetch(`${base}/`);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('RapidRoutes');

    const asset = await fetch(`${base}/assets/app-abc123.js`);
    expect(asset.headers.get('cache-control')).toContain('immutable');
  });

  it('devolve 404 em páginas inexistentes, e em JSON nas rotas /api desconhecidas', async () => {
    const base = await start({ staticDir });
    for (const path of ['/qualquer/pagina', '/assets/antigo.js']) {
      expect((await fetch(`${base}${path}`)).status).toBe(404);
    }

    const missing = await fetch(`${base}/api/nao-existe`);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'Não encontrado.' });
  });

  it('envia cabeçalhos de segurança e não abre a API a outros sites', async () => {
    const base = await start({ staticDir });
    const { headers } = await fetch(`${base}/`, { headers: { Origin: 'https://example.com' } });
    expect(headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(headers.get('x-content-type-options')).toBe('nosniff');
    expect(headers.get('access-control-allow-origin')).toBeNull();
    expect(headers.get('x-powered-by')).toBeNull();
  });

  it('a API continua a funcionar com o frontend ativo', async () => {
    const base = await start({ staticDir });
    expect(await (await fetch(`${base}/api/health`)).json()).toEqual({ ok: true });
  });
});
