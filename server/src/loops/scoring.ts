import { haversine } from '../geo.js';
import type { ElevationPreference } from './activities.js';

/** Tamanho da célula da grelha (~15 m), para tratar pontos muito próximos como o mesmo sítio. */
const CELL_DEG = 1.5e-4;

const cellKey = (c: readonly number[]) =>
  `${Math.round((c[0] ?? 0) / CELL_DEG)}:${Math.round((c[1] ?? 0) / CELL_DEG)}`;

/**
 * Fração (0–1) do percurso que passa por troços já percorridos (em qualquer sentido).
 * Uma volta perfeita tem 0; um "vai e volta" pelo mesmo caminho tem ~0,5.
 */
export function overlapRatio(coords: readonly (readonly number[])[]): number {
  const seen = new Set<string>();
  let total = 0;
  let repeated = 0;
  let prevKey: string | null = null;
  let prevCoord: readonly number[] | null = null;

  for (const c of coords) {
    const key = cellKey(c);
    if (prevKey !== null && prevCoord !== null && key !== prevKey) {
      const edge = prevKey < key ? `${prevKey}|${key}` : `${key}|${prevKey}`;
      const len = haversine(prevCoord, c);
      total += len;
      if (seen.has(edge)) repeated += len;
      else seen.add(edge);
    }
    if (key !== prevKey) {
      prevKey = key;
      prevCoord = c;
    }
  }
  return total > 0 ? repeated / total : 0;
}

/** Semelhança entre dois percursos (0–1): fração de células partilhadas. */
export function similarity(a: readonly (readonly number[])[], b: readonly (readonly number[])[]): number {
  const cellsA = new Set(a.map(cellKey));
  const cellsB = new Set(b.map(cellKey));
  let shared = 0;
  for (const k of cellsA) if (cellsB.has(k)) shared++;
  return shared / Math.max(1, Math.min(cellsA.size, cellsB.size));
}

export interface ScoreInput {
  distanceM: number;
  ascentM: number;
  overlap: number;
  /** Fração do percurso em terra (0–1), se conhecida. */
  unpavedShare?: number;
}

/** Pontuação de uma volta candidata: quanto mais baixa, melhor. */
export function scoreLoop(
  { distanceM, ascentM, overlap, unpavedShare = 0 }: ScoreInput,
  targetM: number,
  elevation: ElevationPreference,
  /** Peso da terra: depende da atividade (ver `ACTIVITIES`). */
  unpavedPenalty = 0,
): number {
  const distanceError = Math.abs(distanceM - targetM) / targetM;
  const ascentPerKm = distanceM > 0 ? ascentM / (distanceM / 1000) : 0;

  let elevationPenalty = 0;
  if (elevation === 'flat') elevationPenalty = ascentPerKm / 15;
  if (elevation === 'hilly') elevationPenalty = Math.max(0, 1 - ascentPerKm / 20);

  return distanceError * 4 + overlap * 2 + elevationPenalty + unpavedShare * unpavedPenalty;
}
