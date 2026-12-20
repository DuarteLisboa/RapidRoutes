import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { pathLength, type Coord3 } from './geo.js';
import type { Router } from './routing/types.js';

const router: Router = {
  route: async (points) => {
    const coordinates = points.map(([lng, lat]) => [lng, lat, 0] as Coord3);
    return { coordinates, distanceM: pathLength(coordinates) * 1.3, ascentM: 0 };
  },
};

let baseUrl = '';
let close = () => {};

beforeAll(async () => {
  const server = createApp(router).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
  close = () => server.close();
});
afterAll(() => close());

const post = (body: unknown) =>
  fetch(`${baseUrl}/api/loops`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('POST /api/loops', () => {
  it('gera voltas para um pedido válido', async () => {
    const res = await post({ start: { lat: 38.72, lng: -9.14 }, distanceKm: 20, activity: 'run' });
    expect(res.status).toBe(200);
    const { loops } = await res.json();
    expect(loops.length).toBeGreaterThan(0);
  });

  it('rejeita pedidos inválidos com 400', async () => {
    const res = await post({ start: { lat: 999, lng: 0 }, distanceKm: 20, activity: 'skate' });
    expect(res.status).toBe(400);
  });

  it('responde em JSON quando o corpo está malformado', async () => {
    const res = await fetch(`${baseUrl}/api/loops`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{mau',
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Pedido inválido.' });
  });

  it('para de pedir rotas quando o cliente se desliga', async () => {
    let calls = 0;
    const slow: Router = {
      route: async (points) => {
        calls++;
        await new Promise((resolve) => setTimeout(resolve, 50));
        const coordinates = points.map(([lng, lat]) => [lng, lat, 0] as Coord3);
        // Distância sempre errada, para cada direção precisar de várias tentativas.
        return { coordinates, distanceM: pathLength(coordinates) * 2.5, ascentM: 0 };
      },
    };
    const server = createApp(slow).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    try {
      const client = new AbortController();
      setTimeout(() => client.abort(), 70);
      await postNdjson(
        `http://localhost:${(server.address() as AddressInfo).port}`,
        { start: { lat: 38.72, lng: -9.14 }, distanceKm: 20, activity: 'run' },
        client.signal,
      )
        .then((res) => res.text())
        .catch(() => {});
      const atDisconnect = calls;
      await new Promise((resolve) => setTimeout(resolve, 500));
      // Só podem acabar os pedidos que já estavam a decorrer (2 em paralelo).
      expect(calls).toBeLessThanOrEqual(atDisconnect + 2);
      expect(calls).toBeLessThan(12);
    } finally {
      server.close();
    }
  });
});

const postNdjson = (url: string, body: unknown, signal?: AbortSignal) =>
  fetch(`${url}/api/loops`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
    body: JSON.stringify(body),
    signal,
  });

const events = async (res: Response) =>
  (await res.text())
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { type: string; done?: number; total?: number; loops?: unknown[]; status?: number });

describe('POST /api/loops com progresso (NDJSON)', () => {
  it('envia o progresso de cada direção e no fim as voltas', async () => {
    const res = await postNdjson(baseUrl, { start: { lat: 38.72, lng: -9.14 }, distanceKm: 20, activity: 'run' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/x-ndjson');

    const list = await events(res);
    const progress = list.filter((e) => e.type === 'progress');
    expect(progress[0]).toEqual({ type: 'progress', done: 0, total: 6 });
    expect(progress.at(-1)).toEqual({ type: 'progress', done: 6, total: 6 });
    expect(progress.map((e) => e.done)).toEqual([0, 1, 2, 3, 4, 5, 6]);

    const last = list.at(-1)!;
    expect(last.type).toBe('result');
    expect(last.loops!.length).toBeGreaterThan(0);
  });

  it('termina com um evento de erro quando não há voltas', async () => {
    const failing: Router = { route: async () => Promise.reject(new Error('sem rota')) };
    const server = createApp(failing).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    try {
      const res = await postNdjson(`http://localhost:${(server.address() as AddressInfo).port}`, {
        start: { lat: 38.72, lng: -9.14 },
        distanceKm: 20,
        activity: 'run',
      });
      const last = (await events(res)).at(-1)!;
      expect(last).toMatchObject({ type: 'error', status: 422 });
    } finally {
      server.close();
    }
  });

  it('valida o pedido antes de abrir o streaming', async () => {
    const res = await postNdjson(baseUrl, { start: { lat: 999, lng: 0 }, distanceKm: 20, activity: 'run' });
    expect(res.status).toBe(400);
    expect(res.headers.get('content-type')).toContain('application/json');
  });
});
