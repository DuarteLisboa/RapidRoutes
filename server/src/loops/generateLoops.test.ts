import { describe, expect, it, vi } from 'vitest';
import { haversine, pathLength, type Coord3, type LngLat } from '../geo.js';
import { RoutingError, type Router } from '../routing/types.js';
import { generateLoops, initialRadius, loopWaypoints, NoLoopsError, type LoopRequest } from './generateLoops.js';

const start: LngLat = [-9.1393, 38.7223];

/** Router falso: liga os pontos em linha reta e aplica um fator de "estrada". */
function fakeRouter(roadFactor = 1.4): Router {
  return {
    route: vi.fn(async (points: LngLat[]) => {
      const coordinates = points.map(([lng, lat]) => [lng, lat, 50] as Coord3);
      return { coordinates, distanceM: pathLength(coordinates) * roadFactor, ascentM: 100 };
    }),
  };
}

const request: LoopRequest = { start, distanceM: 40_000, activity: 'road', elevation: 'any', count: 3 };

describe('loopWaypoints', () => {
  it('coloca os pontos na circunferência que passa pela partida', () => {
    const radius = 3_000;
    const wps = loopWaypoints(start, 90, radius, 3);
    expect(wps).toHaveLength(3);
    // O ponto oposto à partida fica a 2 raios (diâmetro).
    expect(haversine(start, wps[1]!)).toBeCloseTo(2 * radius, -1);
  });

  it('o raio inicial dá um perímetro próximo do pedido', () => {
    const r = initialRadius(40_000, 3);
    const wps = loopWaypoints(start, 0, r, 3);
    const perimeter = pathLength([start, ...wps, start]);
    expect(perimeter * 1.3).toBeCloseTo(40_000, -2);
  });
});

describe('generateLoops', () => {
  it('devolve voltas distintas perto da distância pedida, ordenadas por pontuação', async () => {
    const loops = await generateLoops(fakeRouter(), request, { random: () => 0 });
    expect(loops).toHaveLength(3);
    for (const loop of loops) {
      expect(Math.abs(loop.distanceM - 40_000) / 40_000).toBeLessThanOrEqual(0.08);
      expect(loop.coordinates[0]).toEqual(loop.coordinates.at(-1));
      expect(loop.estimatedTimeS).toBeGreaterThan(0);
    }
    const scores = loops.map((l) => l.score);
    expect(scores).toEqual([...scores].sort((a, b) => a - b));
  });

  it('ignora direções que falham e usa as restantes', async () => {
    const ok = fakeRouter();
    let calls = 0;
    const flaky: Router = {
      route: async (points, profile) => {
        if (calls++ % 2 === 0) throw new RoutingError('position not mapped');
        return ok.route(points, profile);
      },
    };
    const loops = await generateLoops(flaky, request, { random: () => 0, concurrency: 1 });
    expect(loops.length).toBeGreaterThan(0);
  });

  it('lança NoLoopsError quando nenhuma direção funciona', async () => {
    const broken: Router = {
      route: async () => {
        throw new RoutingError('position not mapped');
      },
    };
    await expect(generateLoops(broken, request)).rejects.toBeInstanceOf(NoLoopsError);
  });
});
