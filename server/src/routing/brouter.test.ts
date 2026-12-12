import { describe, expect, it, vi } from 'vitest';
import { createBRouter, usesFerry } from './brouter.js';
import { RoutingError } from './types.js';

const geojson = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { 'track-length': '5835', 'filtered ascend': '86' },
      geometry: { type: 'LineString', coordinates: [[-9.1393, 38.7223, 61.25], [-9.13, 38.73, 70]] },
    },
  ],
};

const points: [number, number][] = [[-9.1393, 38.7223], [-9.13, 38.73]];

describe('createBRouter', () => {
  it('converte a resposta GeoJSON e envia os parâmetros certos', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(geojson)));
    const router = createBRouter('https://example.test/brouter', { fetchImpl });

    const result = await router.route(points, 'fastbike');

    expect(result).toEqual({
      coordinates: [[-9.1393, 38.7223, 61.25], [-9.13, 38.73, 70]],
      distanceM: 5835,
      ascentM: 86,
    });
    const url = new URL(String((fetchImpl.mock.calls[0] as unknown[])[0]));
    expect(url.searchParams.get('profile')).toBe('fastbike');
    expect(url.searchParams.get('lonlats')).toBe('-9.139300,38.722300|-9.130000,38.730000');
    expect(url.searchParams.get('profile:allow_ferries')).toBe('0');
  });

  it('repete pedidos quando o servidor está ocupado', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response('operation killed by thread-priority-watchdog', { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(geojson)));
    const router = createBRouter('https://example.test', { fetchImpl, retryDelayMs: 1 });

    await expect(router.route(points, 'fastbike')).resolves.toMatchObject({ distanceM: 5835 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('repete os erros 5xx que trazem uma página HTML', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response('<html><h1>502 Bad Gateway</h1></html>', { status: 502 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(geojson)));
    const router = createBRouter('https://example.test', { fetchImpl, retryDelayMs: 1 });

    await expect(router.route(points, 'fastbike')).resolves.toMatchObject({ distanceM: 5835 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('limita os pedidos simultâneos no total, mesmo quando alguns falham', async () => {
    let active = 0;
    let peak = 0;
    let calls = 0;
    const fetchImpl = vi.fn(async () => {
      peak = Math.max(peak, ++active);
      const fail = ++calls % 3 === 0;
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return fail ? new Response('target island', { status: 400 }) : new Response(JSON.stringify(geojson));
    });
    const router = createBRouter('https://example.test', { fetchImpl, maxConcurrent: 2 });

    const results = await Promise.allSettled(Array.from({ length: 9 }, () => router.route(points, 'fastbike')));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(6);
    expect(peak).toBe(2);
  });

  it('não faz nem repete pedidos cancelados', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(geojson)));
    const router = createBRouter('https://example.test', { fetchImpl, retryDelayMs: 1 });

    await expect(router.route(points, 'fastbike', AbortSignal.abort())).rejects.toThrow();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('não repete erros definitivos e expõe a mensagem do BRouter', async () => {
    const fetchImpl = vi.fn(async () => new Response('target island detected for section 0', { status: 400 }));
    const router = createBRouter('https://example.test', { fetchImpl, retryDelayMs: 1 });

    const error = await router.route(points, 'fastbike').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RoutingError);
    expect((error as Error).message).toContain('target island');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

const header = ['Longitude', 'Latitude', 'Elevation', 'Distance', 'CostPerKm', 'ElevCost', 'TurnCost', 'NodeCost', 'InitialCost', 'WayTags', 'NodeTags', 'Time', 'Energy'];
const row = (tags: string) => ['-9139300', '38722300', '61', '120', '1000', '0', '0', '0', '0', tags, '', '10', '100'];

describe('ferries', () => {
  it('deteta troços de ferry na tabela de mensagens', () => {
    expect(usesFerry([header, row('highway=residential'), row('route=ferry motor_vehicle=yes')])).toBe(true);
    expect(usesFerry([header, row('highway=residential surface=asphalt')])).toBe(false);
    expect(usesFerry(undefined)).toBe(false);
  });

  it('rejeita percursos que usam ferry, sem repetir o pedido', async () => {
    const withFerry = structuredClone(geojson);
    (withFerry.features[0]!.properties as Record<string, unknown>).messages = [header, row('route=ferry')];
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(withFerry)));
    const router = createBRouter('https://example.test', { fetchImpl, retryDelayMs: 1 });

    await expect(router.route(points, 'gravel')).rejects.toThrow(/ferry/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
