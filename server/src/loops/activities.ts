export type Activity = 'road' | 'gravel' | 'mtb' | 'run';
export type ElevationPreference = 'any' | 'flat' | 'hilly';

interface ActivityConfig {
  /** Perfil do BRouter. */
  profile: string;
  /** Velocidade média em plano, em km/h. */
  speedKmh: number;
  /** Quantos metros em plano "custa" cada metro de subida (para estimar o tempo). */
  climbFactor: number;
}

export const ACTIVITIES: Record<Activity, ActivityConfig> = {
  road: { profile: 'fastbike-lowtraffic', speedKmh: 26, climbFactor: 10 },
  gravel: { profile: 'gravel', speedKmh: 19, climbFactor: 10 },
  mtb: { profile: 'mtb', speedKmh: 14, climbFactor: 8 },
  run: { profile: 'hiking-beta', speedKmh: 10, climbFactor: 8 },
};

/** Tempo estimado em segundos: distância equivalente (com subidas) a velocidade constante. */
export function estimateTimeS(activity: Activity, distanceM: number, ascentM: number): number {
  const { speedKmh, climbFactor } = ACTIVITIES[activity];
  const equivalentM = distanceM + ascentM * climbFactor;
  return Math.round(equivalentM / (speedKmh / 3.6));
}
