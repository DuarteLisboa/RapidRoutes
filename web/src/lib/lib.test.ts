import { describe, expect, it } from 'vitest';
import { formatDuration, formatKm, formatUnpaved } from './format';
import { computeProfile, nearestByDistance } from './geo';
import { toGpx } from './gpx';
import { progressValue } from './progress';

describe('computeProfile', () => {
  it('acumula a distância e mantém a elevação', () => {
    const profile = computeProfile([
      [0, 0, 10],
      [0, 0.01, 20],
      [0, 0.02, 15],
    ]);
    expect(profile.map((p) => p.elevationM)).toEqual([10, 20, 15]);
    expect(profile[2]!.distanceM).toBeCloseTo(2_224, -1);
  });

  it('nearestByDistance encontra o ponto mais próximo', () => {
    const profile = [0, 100, 250, 400].map((distanceM, index) => ({ distanceM, elevationM: 0, index }));
    expect(nearestByDistance(profile, 0)).toBe(0);
    expect(nearestByDistance(profile, 160)).toBe(1);
    expect(nearestByDistance(profile, 200)).toBe(2);
    expect(nearestByDistance(profile, 9_999)).toBe(3);
  });
});

describe('format', () => {
  it('formata distâncias e durações em pt-PT', () => {
    expect(formatKm(42_195)).toBe('42,2 km');
    expect(formatDuration(45 * 60)).toBe('45 min');
    expect(formatDuration(95 * 60)).toBe('1h35');
  });
});

describe('toGpx', () => {
  it('gera trkpt com lat/lon/ele e escapa o nome', () => {
    const gpx = toGpx('Volta <1> & café', [[-9.1, 38.7, 12.34]]);
    expect(gpx).toContain('<trkpt lat="38.700000" lon="-9.100000"><ele>12.3</ele></trkpt>');
    expect(gpx).toContain('Volta &lt;1&gt; &amp; café');
  });
});

describe('progressValue', () => {
  it('começa em 0 e acaba em 1', () => {
    expect(progressValue(0, 6, 0)).toBe(0);
    expect(progressValue(6, 6, 0)).toBe(1);
  });

  it('avança com o tempo, mas sem passar a fase atual', () => {
    const early = progressValue(2, 6, 1_000);
    const late = progressValue(2, 6, 60_000);
    expect(late).toBeGreaterThan(early);
    expect(late).toBeLessThan(3 / 6);
  });

  it('nunca anda para trás quando chega uma nova fase', () => {
    for (let done = 0; done < 6; done++) {
      expect(progressValue(done + 1, 6, 0)).toBeGreaterThan(progressValue(done, 6, 1e9));
    }
  });

  it('assume 6 direções enquanto o total não é conhecido', () => {
    expect(progressValue(0, 0, 60_000)).toBeLessThan(1 / 6);
    expect(progressValue(0, 0, 60_000)).toBeGreaterThan(0);
  });
});

describe('formatUnpaved', () => {
  it('mostra a percentagem só quando há terra', () => {
    expect(formatUnpaved(0.124)).toBe('12% terra');
    expect(formatUnpaved(0.004)).toBeNull();
    expect(formatUnpaved(undefined)).toBeNull();
  });
});
