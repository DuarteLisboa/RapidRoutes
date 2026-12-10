import { describe, expect, it, vi } from 'vitest';
import { haversine, pathLength, type Coord3, type LngLat } from '../geo.js';
import { RoutingError, type Router } from '../routing/types.js';
import { explainFailure, generateLoops, initialRadius, loopWaypoints, NoLoopsError, type LoopRequest } from './generateLoops.js';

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

  it('recusa partidas longe de qualquer estrada, sem calcular as outras direções', async () => {
    // O motor "agarra" a partida a uma estrada a ~2 km (como quando se clica no rio).
    const snapped: LngLat = [start[0], start[1] + 0.018];
    const ok = fakeRouter();
    const route = vi.fn(async (points: LngLat[], profile: string) => {
      const result = await ok.route(points, profile);
      return { ...result, coordinates: [[...snapped, 0] as Coord3, ...result.coordinates.slice(1)] };
    });
    const error = await generateLoops({ route }, request, { random: () => 0, concurrency: 1 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NoLoopsError);
    expect((error as Error).message).toMatch(/2,0 km da estrada mais próxima/);
    expect(route).toHaveBeenCalledTimes(1);
  });

  it('descarta voltas muito mais curtas do que o pedido quando há outras boas', async () => {
    // A oeste da partida é "mar": o motor devolve sempre a mesma volta de ~4 km, seja qual for o raio.
    const ok = fakeRouter();
    const seaside: Router = {
      route: async (points, profile) => {
        const west = points.slice(1, -1).some(([lng]) => lng < start[0] - 0.05);
        if (!west) return ok.route(points, profile);
        const tip: Coord3 = [start[0] - 0.02, start[1], 0];
        const coordinates: Coord3[] = [[...start, 0], tip, [start[0] - 0.02, start[1] + 0.01, 0], [...start, 0]];
        return { coordinates, distanceM: 4_000, ascentM: 0 };
      },
    };
    // Pedem-se 5 voltas: sem o filtro, a volta curta entraria para preencher a lista.
    const loops = await generateLoops(seaside, { ...request, count: 5 }, { random: () => 0 });
    expect(loops.length).toBeGreaterThan(0);
    for (const loop of loops) expect(loop.distanceM).toBeGreaterThan(40_000 * 0.75);
  });

  it('se nenhuma volta acerta na distância, devolve só a mais próxima', async () => {
    const short: Router = {
      route: async (points) => {
        const coordinates = points.map(([lng, lat]) => [lng, lat, 0] as Coord3);
        return { coordinates, distanceM: 5_000, ascentM: 0 };
      },
    };
    await expect(generateLoops(short, request, { random: () => 0 })).resolves.toHaveLength(1);
  });

  it('aceita partidas a poucos metros da estrada', async () => {
    const snapped: LngLat = [start[0], start[1] + 0.001]; // ~110 m
    const ok = fakeRouter();
    const router: Router = {
      route: async (points, profile) => {
        const result = await ok.route(points, profile);
        return { ...result, coordinates: [[...snapped, 0] as Coord3, ...result.coordinates.slice(1)] };
      },
    };
    await expect(generateLoops(router, request, { random: () => 0 })).resolves.not.toHaveLength(0);
  });
});

describe('explainFailure', () => {
  it('explica em português os erros conhecidos do BRouter', () => {
    expect(explainFailure([new Error('Please, retry later!')])).toMatch(/ocupado/);
    expect(explainFailure([new Error('operation killed by thread-priority-watchdog')])).toMatch(/ocupado/);
    expect(explainFailure([new Error('O percurso usa um ferry.'), new Error('O percurso usa um ferry.')])).toMatch(/barco/);
    expect(explainFailure([new Error('target island detected for section 0')])).toMatch(/outro ponto de partida/);
    expect(explainFailure([])).toMatch(/outro ponto de partida/);
  });
});
