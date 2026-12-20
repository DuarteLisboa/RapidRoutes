import { describe, expect, it } from 'vitest';
import { destination, type LngLat } from '../geo.js';
import { overlapRatio, scoreLoop, similarity } from './scoring.js';

const start: LngLat = [-9.1393, 38.7223];

/** Linha de `steps` pontos a partir de `from`, a cada 50 m numa direção. */
const line = (from: LngLat, bearing: number, steps: number): LngLat[] =>
  Array.from({ length: steps }, (_, i) => destination(from, bearing, i * 50));

describe('overlapRatio', () => {
  it('é ~0 num quadrado (volta sem repetições)', () => {
    const a = line(start, 0, 20);
    const b = line(a.at(-1)!, 90, 20);
    const c = line(b.at(-1)!, 180, 20);
    const d = line(c.at(-1)!, 270, 21);
    expect(overlapRatio([...a, ...b, ...c, ...d])).toBeLessThan(0.05);
  });

  it('é ~0,5 num vai-e-volta pelo mesmo caminho', () => {
    const out = line(start, 45, 40);
    const back = [...out].reverse();
    expect(overlapRatio([...out, ...back])).toBeCloseTo(0.5, 1);
  });
});

describe('similarity', () => {
  it('é 1 para percursos iguais e 0 para percursos distantes', () => {
    const a = line(start, 0, 30);
    const far = line(destination(start, 90, 5_000), 0, 30);
    expect(similarity(a, a)).toBe(1);
    expect(similarity(a, far)).toBe(0);
  });
});

describe('scoreLoop', () => {
  const base = { distanceM: 30_000, ascentM: 300, overlap: 0 };

  it('penaliza erros de distância e troços repetidos', () => {
    const perfect = scoreLoop(base, 30_000, 'any');
    expect(scoreLoop({ ...base, distanceM: 36_000 }, 30_000, 'any')).toBeGreaterThan(perfect);
    expect(scoreLoop({ ...base, overlap: 0.3 }, 30_000, 'any')).toBeGreaterThan(perfect);
  });

  it('penaliza a terra conforme o peso da atividade', () => {
    const dirt = { ...base, unpavedShare: 0.1 };
    expect(scoreLoop(dirt, 30_000, 'any', 6)).toBeGreaterThan(scoreLoop(base, 30_000, 'any', 6));
    // Em gravel/BTT o peso é 0: a terra não conta.
    expect(scoreLoop(dirt, 30_000, 'any', 0)).toBe(scoreLoop(base, 30_000, 'any', 0));
    // Na estrada, 10% de terra pesa mais do que falhar a distância em 10%.
    expect(scoreLoop(dirt, 30_000, 'any', 6)).toBeGreaterThan(scoreLoop({ ...base, distanceM: 33_000 }, 30_000, 'any', 6));
  });

  it('respeita a preferência de desnível', () => {
    const flat = { ...base, ascentM: 50 };
    const hilly = { ...base, ascentM: 900 };
    expect(scoreLoop(flat, 30_000, 'flat')).toBeLessThan(scoreLoop(hilly, 30_000, 'flat'));
    expect(scoreLoop(hilly, 30_000, 'hilly')).toBeLessThan(scoreLoop(flat, 30_000, 'hilly'));
  });
});
