import type { Coord3, LngLat } from '../geo.js';

export interface RouteResult {
  coordinates: Coord3[];
  distanceM: number;
  ascentM: number;
}

/** Qualquer motor de routing (BRouter, GraphHopper, OSRM...) que ligue uma lista de pontos. */
export interface Router {
  route(points: LngLat[], profile: string, signal?: AbortSignal): Promise<RouteResult>;
}

export class RoutingError extends Error {
  override name = 'RoutingError';
}
