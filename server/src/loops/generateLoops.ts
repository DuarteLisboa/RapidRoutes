import { randomUUID } from 'node:crypto';
import { destination, type Coord3, type LngLat } from '../geo.js';
import type { RouteResult, Router } from '../routing/types.js';
import type { RoadCoverage } from '../strava/knownRoads.js';
import { ACTIVITIES, estimateTimeS, type Activity, type ElevationPreference } from './activities.js';
import { overlapRatio, scoreLoop, similarity } from './scoring.js';

export interface LoopRequest {
  start: LngLat;
  distanceM: number;
  activity: Activity;
  elevation: ElevationPreference;
  /** Quantas voltas devolver. */
  count: number;
  /** Estradas que o utilizador já conhece (ex.: do Strava). Permite calcular `novelty`. */
  knownRoads?: RoadCoverage;
  /** Dar preferência a voltas por estradas novas (requer `knownRoads`). */
  preferNew?: boolean;
}

export interface Loop {
  id: string;
  coordinates: Coord3[];
  distanceM: number;
  ascentM: number;
  estimatedTimeS: number;
  /** Fração do percurso repetida (0–1). */
  overlap: number;
  score: number;
  /** Direção geral da volta, em graus (0 = norte). */
  bearing: number;
  /** Fração do percurso por estradas onde o utilizador nunca esteve (0–1), se conhecida. */
  novelty?: number;
}

export interface GenerateOptions {
  /** Direções testadas à volta do ponto de partida. */
  directions?: number;
  /** Pontos intermédios por volta (além da partida). */
  waypoints?: number;
  /** Máximo de tentativas por direção para acertar na distância. */
  maxIterations?: number;
  /** Erro de distância aceitável (0,08 = ±8%). */
  tolerance?: number;
  /** Pedidos simultâneos ao motor de routing. */
  concurrency?: number;
  /** Voltas com semelhança acima disto são consideradas duplicadas. */
  maxSimilarity?: number;
  random?: () => number;
}

export class NoLoopsError extends Error {
  override name = 'NoLoopsError';
}

/** Rácio típico entre a distância por estrada e a distância em linha reta. */
const ROAD_TORTUOSITY = 1.3;

/** Perímetro de um polígono regular de `sides` lados inscrito numa circunferência de raio 1. */
const polygonPerimeterFactor = (sides: number) => 2 * sides * Math.sin(Math.PI / sides);

/**
 * Pontos intermédios de uma volta: a partida fica sobre uma circunferência cujo centro está
 * na direção `bearing`, e os `n` pontos ficam igualmente espaçados nessa circunferência.
 */
export function loopWaypoints(start: LngLat, bearing: number, radiusM: number, n: number): LngLat[] {
  const center = destination(start, bearing, radiusM);
  const startAngle = bearing + 180;
  return Array.from({ length: n }, (_, i) =>
    destination(center, startAngle + ((i + 1) * 360) / (n + 1), radiusM),
  );
}

/** Raio inicial para que o polígono, depois de seguir estradas, tenha ~`distanceM`. */
export function initialRadius(distanceM: number, waypoints: number): number {
  return distanceM / (polygonPerimeterFactor(waypoints + 1) * ROAD_TORTUOSITY);
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** Gera uma volta numa direção, ajustando o raio até a distância bater certo. */
async function loopInDirection(
  router: Router,
  req: LoopRequest,
  bearing: number,
  opts: Required<GenerateOptions>,
): Promise<RouteResult> {
  const profile = ACTIVITIES[req.activity].profile;
  const error = (r: RouteResult) => Math.abs(r.distanceM - req.distanceM) / req.distanceM;

  let radius = initialRadius(req.distanceM, opts.waypoints);
  let best: RouteResult | null = null;

  let lastError: unknown;

  for (let i = 0; i < opts.maxIterations; i++) {
    const points = [req.start, ...loopWaypoints(req.start, bearing, radius, opts.waypoints), req.start];
    let route: RouteResult;
    try {
      route = await router.route(points, profile);
    } catch (err) {
      // Já temos uma volta razoável nesta direção: fica essa.
      if (best) return best;
      // Ponto no mar, numa ilha, etc.: tenta uma volta mais pequena.
      lastError = err;
      radius *= 0.7;
      continue;
    }
    if (!best || error(route) < error(best)) best = route;
    if (error(route) <= opts.tolerance || route.distanceM <= 0) break;
    // A distância cresce ~linearmente com o raio: corrige proporcionalmente.
    radius *= Math.min(2, Math.max(0.5, req.distanceM / route.distanceM));
  }
  if (!best) throw lastError;
  return best;
}

/**
 * Gera voltas circulares a partir de `req.start`:
 * 1. testa várias direções à volta da partida;
 * 2. em cada uma, ajusta o tamanho da volta até acertar na distância;
 * 3. pontua as candidatas (distância, troços repetidos, desnível) e remove as quase iguais.
 */
export async function generateLoops(router: Router, req: LoopRequest, options: GenerateOptions = {}): Promise<Loop[]> {
  const opts: Required<GenerateOptions> = {
    directions: 6,
    waypoints: 3,
    maxIterations: 3,
    tolerance: 0.08,
    concurrency: 2,
    maxSimilarity: 0.6,
    random: Math.random,
    ...options,
  };

  const offset = opts.random() * 360;
  const bearings = Array.from({ length: opts.directions }, (_, i) => (offset + (i * 360) / opts.directions) % 360);

  const errors: unknown[] = [];
  const routes = await mapWithConcurrency(bearings, opts.concurrency, async (bearing) => {
    try {
      return { bearing, route: await loopInDirection(router, req, bearing, opts) };
    } catch (err) {
      errors.push(err);
      return null;
    }
  });

  const candidates: Loop[] = routes
    .filter((r): r is NonNullable<typeof r> => r !== null)
    .map(({ bearing, route }) => {
      const overlap = overlapRatio(route.coordinates);
      const familiarity = req.knownRoads?.coverage(route.coordinates);
      const score = scoreLoop(
        {
          distanceM: route.distanceM,
          ascentM: route.ascentM,
          overlap,
          familiarity: req.preferNew ? familiarity : undefined,
        },
        req.distanceM,
        req.elevation,
      );
      return {
        id: randomUUID(),
        coordinates: route.coordinates,
        distanceM: route.distanceM,
        ascentM: route.ascentM,
        estimatedTimeS: estimateTimeS(req.activity, route.distanceM, route.ascentM),
        overlap,
        score,
        bearing: Math.round(bearing),
        ...(familiarity === undefined ? {} : { novelty: 1 - familiarity }),
      };
    })
    .sort((a, b) => a.score - b.score);

  const picked: Loop[] = [];
  for (const candidate of candidates) {
    if (picked.length >= req.count) break;
    if (picked.every((p) => similarity(p.coordinates, candidate.coordinates) < opts.maxSimilarity)) {
      picked.push(candidate);
    }
  }

  if (picked.length === 0) {
    const reason = errors[0] instanceof Error ? ` (${errors[0].message})` : '';
    throw new NoLoopsError(`Não foi possível gerar voltas a partir deste ponto${reason}.`);
  }
  return picked;
}
