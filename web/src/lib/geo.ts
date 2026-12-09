const EARTH_RADIUS_M = 6_371_008.8;
const toRad = (deg: number) => (deg * Math.PI) / 180;

export function haversine(a: readonly number[], b: readonly number[]): number {
  const [lng1 = 0, lat1 = 0] = a;
  const [lng2 = 0, lat2 = 0] = b;
  const h =
    Math.sin(toRad(lat2 - lat1) / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(toRad(lng2 - lng1) / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface ProfilePoint {
  /** Distância acumulada desde a partida, em metros. */
  distanceM: number;
  elevationM: number;
  index: number;
}

/** Perfil de elevação: distância acumulada × elevação para cada ponto do percurso. */
export function computeProfile(coords: readonly (readonly number[])[]): ProfilePoint[] {
  let distanceM = 0;
  return coords.map((c, index) => {
    if (index > 0) distanceM += haversine(coords[index - 1]!, c);
    return { distanceM, elevationM: c[2] ?? 0, index };
  });
}

/** Índice do ponto do perfil mais próximo de uma distância (pesquisa binária). */
export function nearestByDistance(profile: readonly ProfilePoint[], distanceM: number): number {
  let lo = 0;
  let hi = profile.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (profile[mid]!.distanceM < distanceM) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && distanceM - profile[lo - 1]!.distanceM < profile[lo]!.distanceM - distanceM) return lo - 1;
  return lo;
}
