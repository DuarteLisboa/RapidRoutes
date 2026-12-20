import { haversine, pathLength, type Coord3 } from '../geo.js';
import type { RouteResult } from '../routing/types.js';

export interface SpurOptions {
  /** Distância máxima, em metros, para considerar que a ida e a volta passam no mesmo sítio. */
  toleranceM?: number;
  /** Troços sem saída mais curtos do que isto ficam (ex.: retornos numa rotunda). */
  minLengthM?: number;
}

/**
 * Índices dos pontos que ficam depois de remover os "vai e volta" sem saída: troços em que o
 * percurso entra num caminho e sai pelo mesmo, como acontece quando um ponto intermédio da
 * volta cai no mar ou num beco. Também remove pontos repetidos seguidos.
 *
 * Procura pontos de inversão (o ponto anterior e o seguinte coincidem) e alarga a partir daí,
 * enquanto a ida e a volta coincidirem. Se o troço for comprido, é cortado. Os troços que
 * chegam à partida ou à chegada ficam, para a volta continuar a começar no mesmo sítio.
 */
export function spurFreeIndices(coords: Coord3[], { toleranceM = 12, minLengthM = 30 }: SpurOptions = {}): number[] {
  // O BRouter repete o ponto de cada waypoint: fica só o primeiro.
  const idx = coords.map((_, i) => i).filter((i) => i === 0 || haversine(coords[i - 1]!, coords[i]!) > 0.5);
  const pt = (k: number) => coords[idx[k]!]!;
  const near = (a: number, b: number) => haversine(pt(a), pt(b)) <= toleranceM;

  let changed = true;
  while (changed) {
    changed = false;
    for (let apex = 1; apex < idx.length - 1; apex++) {
      if (!near(apex - 1, apex + 1)) continue;

      // Alarga a partir do ponto de inversão enquanto ida e volta coincidirem.
      // Os dois lados podem ter números de pontos diferentes, por isso avança-se um de cada vez se preciso.
      let a = apex - 1;
      let b = apex + 1;
      while (a > 0 && b < idx.length - 1) {
        if (near(a - 1, b + 1)) {
          a--;
          b++;
        } else if (near(a - 1, b)) a--;
        else if (near(a, b + 1)) b++;
        else break;
      }
      // Chegou à partida ou à chegada: é o próprio início da volta, não um desvio.
      if (a === 0 || b === idx.length - 1) continue;
      if (pathLength(idx.slice(a, apex + 1).map((i) => coords[i]!)) < minLengthM) continue;

      // pt(a) ≈ pt(b): fica pt(a) e continua em pt(b + 1).
      idx.splice(a + 1, b - a);
      changed = true;
      break;
    }
  }
  return idx;
}

/** O percurso sem os troços sem saída (ver `spurFreeIndices`). */
export function removeSpurs(coords: Coord3[], options?: SpurOptions): Coord3[] {
  return spurFreeIndices(coords, options).map((i) => coords[i]!);
}

export interface DetourOptions {
  /** Comprimento máximo de um desvio a cortar, em metros. */
  maxLengthM?: number;
  /** E também como fração do percurso, para não desfazer voltas curtas. */
  maxShare?: number;
}

/**
 * Índices dos pontos que ficam depois de remover os desvios que voltam ao mesmo cruzamento pouco
 * depois: o percurso dá a volta a uma rotunda, sobe pela outra faixa, inverte a marcha e continua
 * de onde estava. Acontece quando um ponto intermédio cai do lado "errado" de uma estrada, e só
 * serve para somar quilómetros.
 *
 * Só conta passar exatamente no mesmo ponto: o BRouter usa os nós do OpenStreetMap, por isso os
 * dois troços estão mesmo ligados (uma estrada que passa por cima de outra não partilha o nó).
 */
export function detourFreeIndices(coords: Coord3[], { maxLengthM = 3000, maxShare = 0.2 }: DetourOptions = {}): number[] {
  const key = ([lng, lat]: Coord3) => `${lng.toFixed(6)},${lat.toFixed(6)}`;
  const distances = [0];
  for (let i = 1; i < coords.length; i++) distances.push(distances[i - 1]! + haversine(coords[i - 1]!, coords[i]!));
  const limit = Math.min(maxLengthM, (distances.at(-1) ?? 0) * maxShare);

  const visits = new Map<string, number[]>();
  coords.forEach((c, i) => {
    const list = visits.get(key(c));
    if (list) list.push(i);
    else visits.set(key(c), [i]);
  });

  const result: number[] = [];
  for (let i = 0; i < coords.length; i++) {
    result.push(i);
    // Salta para a última passagem por este ponto dentro do limite, e repete a partir daí
    // (pode haver vários desvios seguidos no mesmo cruzamento).
    const sameSpot = visits.get(key(coords[i]!))!;
    for (;;) {
      const last = sameSpot.findLast((j) => distances[j]! - distances[i]! <= limit)!;
      if (last <= i) break;
      i = last;
    }
  }
  return result;
}

/** O percurso sem os desvios que voltam ao mesmo cruzamento (ver `detourFreeIndices`). */
export function removeDetours(coords: Coord3[], options?: DetourOptions): Coord3[] {
  return detourFreeIndices(coords, options).map((i) => coords[i]!);
}

/** Desnível positivo com histerese (ignora oscilações menores do que `thresholdM`). */
export function climb(coords: Coord3[], thresholdM = 5): number {
  if (coords.length === 0) return 0;
  let total = 0;
  let base = coords[0]![2];
  for (const [, , ele] of coords) {
    if (ele > base + thresholdM) {
      total += ele - base;
      base = ele;
    } else if (ele < base) {
      base = ele;
    }
  }
  return total;
}

/**
 * Limpa um percurso do motor de routing (remove os troços sem saída e os desvios que voltam ao mesmo sítio).
 * A distância e o desnível do motor são ajustados na mesma proporção do que foi cortado,
 * para continuarem coerentes com os valores das outras voltas. O piso de cada troço acompanha os pontos.
 */
export function cleanRoute(route: RouteResult, options?: SpurOptions): RouteResult {
  const all = route.coordinates;
  // Índices (no percurso original) dos pontos que ficam. Cortar um desvio pode deixar à vista
  // outro (ex.: um "vai e volta" com um laço na ponta), por isso repete-se até não mudar.
  let kept = all.map((_, i) => i);
  for (let previous = Infinity; kept.length < previous; ) {
    previous = kept.length;
    const afterSpurs = spurFreeIndices(kept.map((i) => all[i]!), options).map((k) => kept[k]!);
    kept = detourFreeIndices(afterSpurs.map((i) => all[i]!)).map((k) => afterSpurs[k]!);
  }
  const coordinates = kept.map((i) => all[i]!);
  const before = pathLength(all);
  const after = pathLength(coordinates);
  if (before <= 0 || after >= before - 1) return route;

  const climbBefore = climb(all);
  return {
    coordinates,
    distanceM: route.distanceM * (after / before),
    ascentM: climbBefore > 0 ? route.ascentM * (climb(coordinates) / climbBefore) : route.ascentM,
    // O troço que acaba num ponto mantido tem o piso desse ponto (o corte junta pontos iguais ou quase).
    ...(route.unpaved ? { unpaved: kept.map((i, k) => (k === 0 ? false : route.unpaved![i]!)) } : {}),
  };
}

/** Fração do percurso (0–1) em terra, ou `undefined` se o piso não for conhecido. */
export function unpavedShare({ coordinates, unpaved }: Pick<RouteResult, 'coordinates' | 'unpaved'>): number | undefined {
  if (!unpaved || unpaved.length !== coordinates.length) return undefined;
  let total = 0;
  let dirt = 0;
  for (let i = 1; i < coordinates.length; i++) {
    const d = haversine(coordinates[i - 1]!, coordinates[i]!);
    total += d;
    if (unpaved[i]) dirt += d;
  }
  return total > 0 ? dirt / total : 0;
}
