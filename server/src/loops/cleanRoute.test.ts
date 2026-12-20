import { describe, expect, it } from 'vitest';
import { destination, pathLength, type Coord3, type LngLat } from '../geo.js';
import { cleanRoute, climb, removeSpurs, unpavedShare } from './cleanRoute.js';

/** Caminho reto a partir de `from`, na direção `bearing`, com um ponto a cada `stepM`. */
const line = (from: LngLat, bearing: number, lengthM: number, stepM = 20): Coord3[] =>
  Array.from({ length: Math.round(lengthM / stepM) + 1 }, (_, i) => [...destination(from, bearing, i * stepM), 0] as Coord3);

const start: LngLat = [-9.14, 38.72];
const north = line(start, 0, 1000); // A → B
const corner = north.at(-1)!;
const east = line([corner[0], corner[1]], 90, 1000).slice(1); // B → C
const spurOut = line([corner[0], corner[1]], 270, 300).slice(1); // B → molhe (sem saída)
const spurBack = [...spurOut].reverse().slice(1).concat([corner]); // molhe → B

describe('removeSpurs', () => {
  it('corta um "vai e volta" a meio do percurso', () => {
    const route = [...north, ...spurOut, ...spurBack, ...east];
    const cleaned = removeSpurs(route);
    expect(pathLength(cleaned)).toBeCloseTo(pathLength([...north, ...east]), -1);
    // O molhe desapareceu: nenhum ponto fica a oeste da esquina.
    expect(cleaned.every(([lng]) => lng >= corner[0] - 1e-6)).toBe(true);
  });

  it('não mexe num percurso sem troços repetidos', () => {
    const route = [...north, ...east];
    expect(removeSpurs(route)).toHaveLength(route.length);
  });

  it('mantém o "vai e volta" que começa na partida (ex.: partida num beco)', () => {
    const out = line(start, 0, 500);
    const route = [...out, ...[...out].reverse().slice(1)];
    expect(removeSpurs(route)).toHaveLength(route.length);
  });

  it('ignora retornos muito curtos', () => {
    const tiny = line([corner[0], corner[1]], 270, 20).slice(1);
    const route = [...north, ...tiny, corner, ...east];
    expect(removeSpurs(route)).toHaveLength(route.length);
  });

  it('remove pontos repetidos seguidos', () => {
    const route = [...north.slice(0, 3), north[2]!, ...north.slice(3)];
    expect(removeSpurs(route)).toHaveLength(north.length);
  });
});

describe('climb', () => {
  it('soma as subidas e ignora oscilações pequenas', () => {
    const profile = [0, 2, 1, 3, 20, 18, 40, 10, 15].map((ele, i) => [i, 0, ele] as Coord3);
    // 0→20 (+20) e 18→40 (+22); as oscilações de 1–2 m e a subida final de 5 m não contam.
    expect(climb(profile)).toBe(20 + 22);
  });
});

describe('cleanRoute', () => {
  it('ajusta a distância e o desnível na proporção do que foi cortado', () => {
    const coordinates = [...north, ...spurOut, ...spurBack, ...east];
    const route = { coordinates, distanceM: 2600, ascentM: 0 };
    const cleaned = cleanRoute(route);
    expect(cleaned.coordinates.length).toBeLessThan(coordinates.length);
    expect(cleaned.distanceM).toBeCloseTo(2000, -1);
  });

  it('devolve o mesmo percurso quando não há nada a cortar', () => {
    const route = { coordinates: [...north, ...east], distanceM: 2000, ascentM: 10 };
    expect(cleanRoute(route)).toBe(route);
  });
});

describe('piso', () => {
  it('calcula a fração em terra pela distância de cada troço', () => {
    const coordinates = line(start, 0, 1000, 100); // 10 troços de 100 m
    const unpaved = coordinates.map((_, i) => i > 7); // os 3 últimos troços são de terra
    expect(unpavedShare({ coordinates, unpaved })).toBeCloseTo(0.3, 2);
    expect(unpavedShare({ coordinates })).toBeUndefined();
  });

  it('o corte de um beco de terra leva também o piso desse beco', () => {
    const coordinates = [...north, ...spurOut, ...spurBack, ...east];
    const inSpur = (i: number) => i >= north.length && i < north.length + spurOut.length + spurBack.length - 1;
    const unpaved = coordinates.map((_, i) => inSpur(i));
    const before = unpavedShare({ coordinates, unpaved })!;
    const cleaned = cleanRoute({ coordinates, distanceM: 2600, ascentM: 0, unpaved });

    expect(before).toBeGreaterThan(0.2);
    expect(cleaned.unpaved).toHaveLength(cleaned.coordinates.length);
    expect(unpavedShare(cleaned)).toBe(0);
  });
});
