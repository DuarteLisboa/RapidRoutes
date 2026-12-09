export type LngLat = [lng: number, lat: number];
export type Coord3 = [lng: number, lat: number, ele: number];

export type Activity = 'road' | 'gravel' | 'mtb' | 'run';
export type ElevationPreference = 'any' | 'flat' | 'hilly';

export interface Loop {
  id: string;
  coordinates: Coord3[];
  distanceM: number;
  ascentM: number;
  estimatedTimeS: number;
  overlap: number;
  score: number;
  bearing: number;
  /** Fração por estradas onde nunca estiveste (só com o Strava ligado). */
  novelty?: number;
}

export interface LoopRequest {
  start: { lat: number; lng: number };
  distanceKm: number;
  activity: Activity;
  elevation: ElevationPreference;
  preferNew: boolean;
}

export interface StravaStatus {
  configured: boolean;
  connected: boolean;
  athlete?: { id: number; name: string };
  roads?: { status: 'loading' | 'ready' | 'error'; activityCount: number };
}

export interface ActivityOption {
  id: Activity;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultKm: number;
}

export const ACTIVITY_OPTIONS: ActivityOption[] = [
  { id: 'road', label: 'Estrada', min: 20, max: 160, step: 5, defaultKm: 60 },
  { id: 'gravel', label: 'Gravel', min: 15, max: 120, step: 5, defaultKm: 40 },
  { id: 'mtb', label: 'BTT', min: 10, max: 80, step: 5, defaultKm: 30 },
  { id: 'run', label: 'Corrida', min: 3, max: 42, step: 1, defaultKm: 10 },
];

export const ELEVATION_OPTIONS: { id: ElevationPreference; label: string }[] = [
  { id: 'any', label: 'Indiferente' },
  { id: 'flat', label: 'Plano' },
  { id: 'hilly', label: 'Com subidas' },
];

export const LOOP_COLORS = ['#f76707', '#1c7ed6', '#2f9e44', '#ae3ec9', '#e03131'];
export const loopColor = (index: number) => LOOP_COLORS[index % LOOP_COLORS.length]!;
