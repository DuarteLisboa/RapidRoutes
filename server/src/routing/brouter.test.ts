import { describe, expect, it, vi } from 'vitest';
import { createBRouter } from './brouter.js';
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

  it('não repete erros definitivos e expõe a mensagem do BRouter', async () => {
    const fetchImpl = vi.fn(async () => new Response('target island detected for section 0', { status: 400 }));
    const router = createBRouter('https://example.test', { fetchImpl, retryDelayMs: 1 });

    const error = await router.route(points, 'fastbike').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RoutingError);
    expect((error as Error).message).toContain('target island');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
