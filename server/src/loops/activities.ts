export type Activity = 'road' | 'gravel' | 'mtb' | 'run';
export type ElevationPreference = 'any' | 'flat' | 'hilly';

interface ActivityConfig {
  /** Perfil do BRouter. */
  profile: string;
  /** Velocidade média em plano, em km/h. */
  speedKmh: number;
  /** Quantos metros em plano "custa" cada metro de subida (para estimar o tempo). */
  climbFactor: number;
  /** Peso da fração em terra na pontuação (0 = indiferente; em gravel e BTT a terra é o objetivo). */
  unpavedPenalty: number;
}

export const ACTIVITIES: Record<Activity, ActivityConfig> = {
  road: { profile: 'fastbike-lowtraffic', speedKmh: 26, climbFactor: 10, unpavedPenalty: 6 },
  gravel: { profile: 'gravel', speedKmh: 19, climbFactor: 10, unpavedPenalty: 0 },
  mtb: { profile: 'mtb', speedKmh: 14, climbFactor: 8, unpavedPenalty: 0 },
  run: { profile: 'hiking-beta', speedKmh: 10, climbFactor: 8, unpavedPenalty: 1.5 },
};

/** Tempo estimado em segundos: distância equivalente (com subidas) a velocidade constante. */
export function estimateTimeS(activity: Activity, distanceM: number, ascentM: number): number {
  const { speedKmh, climbFactor } = ACTIVITIES[activity];
  const equivalentM = distanceM + ascentM * climbFactor;
  return Math.round(equivalentM / (speedKmh / 3.6));
}
