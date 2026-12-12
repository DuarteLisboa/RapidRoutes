import { haversine, pathLength, type Coord3 } from '../geo.js';
import type { RouteResult } from '../routing/types.js';

export interface SpurOptions {
  /** Distância máxima, em metros, para considerar que a ida e a volta passam no mesmo sítio. */
  toleranceM?: number;
  /** Troços sem saída mais curtos do que isto ficam (ex.: retornos numa rotunda). */
  minLengthM?: number;
}

/** Remove pontos consecutivos repetidos (o BRouter repete o ponto de cada waypoint). */
function dedupe(coords: Coord3[]): Coord3[] {
  return coords.filter((c, i) => i === 0 || haversine(coords[i - 1]!, c) > 0.5);
}

/**
 * Remove os "vai e volta" sem saída: troços em que o percurso entra num caminho e sai pelo
 * mesmo, como acontece quando um ponto intermédio da volta cai no mar ou num beco.
 *
 * Procura pontos de inversão (o ponto anterior e o seguinte coincidem) e alarga a partir daí,
 * enquanto a ida e a volta coincidirem. Se o troço for comprido, é cortado. Os troços que
 * chegam à partida ou à chegada ficam, para a volta continuar a começar no mesmo sítio.
 */
export function removeSpurs(coords: Coord3[], { toleranceM = 12, minLengthM = 30 }: SpurOptions = {}): Coord3[] {
  const pts = dedupe(coords);
  const near = (a: number, b: number) => haversine(pts[a]!, pts[b]!) <= toleranceM;

  let changed = true;
  while (changed) {
    changed = false;
    for (let apex = 1; apex < pts.length - 1; apex++) {
      if (!near(apex - 1, apex + 1)) continue;

      // Alarga a partir do ponto de inversão enquanto ida e volta coincidirem.
      // Os dois lados podem ter números de pontos diferentes, por isso avança-se um de cada vez se preciso.
      let a = apex - 1;
      let b = apex + 1;
      while (a > 0 && b < pts.length - 1) {
        if (near(a - 1, b + 1)) {
          a--;
          b++;
        } else if (near(a - 1, b)) a--;
        else if (near(a, b + 1)) b++;
        else break;
      }
      // Chegou à partida ou à chegada: é o próprio início da volta, não um desvio.
      if (a === 0 || b === pts.length - 1) continue;
      if (pathLength(pts.slice(a, apex + 1)) < minLengthM) continue;

      // pts[a] ≈ pts[b]: fica pts[a] e continua em pts[b + 1].
      pts.splice(a + 1, b - a);
      changed = true;
      break;
    }
  }
  return pts;
}

export interface DetourOptions {
  /** Comprimento máximo de um desvio a cortar, em metros. */
  maxLengthM?: number;
  /** E também como fração do percurso, para não desfazer voltas curtas. */
  maxShare?: number;
}

/**
 * Remove os desvios que voltam ao mesmo cruzamento pouco depois: o percurso dá a volta a uma
 * rotunda, sobe pela outra faixa, inverte a marcha e continua de onde estava. Acontece quando um
 * ponto intermédio cai do lado "errado" de uma estrada, e só serve para somar quilómetros.
 *
 * Só conta passar exatamente no mesmo ponto: o BRouter usa os nós do OpenStreetMap, por isso os
 * dois troços estão mesmo ligados (uma estrada que passa por cima de outra não partilha o nó).
 */
export function removeDetours(coords: Coord3[], { maxLengthM = 3000, maxShare = 0.2 }: DetourOptions = {}): Coord3[] {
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

  const result: Coord3[] = [];
  for (let i = 0; i < coords.length; i++) {
    result.push(coords[i]!);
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
 * para continuarem coerentes com os valores das outras voltas.
 */
export function cleanRoute(route: RouteResult, options?: SpurOptions): RouteResult {
  // Cortar um desvio pode deixar à vista outro (ex.: um "vai e volta" com um laço na ponta).
  let coordinates = route.coordinates;
  for (let previous = Infinity; coordinates.length < previous; ) {
    previous = coordinates.length;
    coordinates = removeDetours(removeSpurs(coordinates, options));
  }
  const before = pathLength(route.coordinates);
  const after = pathLength(coordinates);
  if (before <= 0 || after >= before - 1) return route;

  const climbBefore = climb(route.coordinates);
  return {
    coordinates,
    distanceM: route.distanceM * (after / before),
    ascentM: climbBefore > 0 ? route.ascentM * (climb(coordinates) / climbBefore) : route.ascentM,
  };
}
