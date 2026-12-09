import { describe, expect, it } from 'vitest';
import { destination, haversine, pathLength, type LngLat } from './geo.js';

const lisboa: LngLat = [-9.1393, 38.7223];

describe('geo', () => {
  it('haversine mede ~111 km por grau de latitude', () => {
    expect(haversine([0, 0], [0, 1])).toBeCloseTo(111_195, -1);
  });

  it('destination e haversine são coerentes em qualquer direção', () => {
    for (const bearing of [0, 45, 90, 180, 270, 333]) {
      const p = destination(lisboa, bearing, 5_000);
      expect(haversine(lisboa, p)).toBeCloseTo(5_000, 0);
    }
  });

  it('destination para norte aumenta a latitude e mantém a longitude', () => {
    const p = destination(lisboa, 0, 1_000);
    expect(p[0]).toBeCloseTo(lisboa[0], 6);
    expect(p[1]).toBeGreaterThan(lisboa[1]);
  });

  it('pathLength soma os segmentos', () => {
    const a = destination(lisboa, 90, 1_000);
    expect(pathLength([lisboa, a, lisboa])).toBeCloseTo(2_000, 0);
  });
});
