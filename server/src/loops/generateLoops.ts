import { randomUUID } from 'node:crypto';
import { destination, haversine, type Coord3, type LngLat } from '../geo.js';
import { isTransient } from '../routing/brouter.js';
import type { RouteResult, Router } from '../routing/types.js';
import { cleanRoute, unpavedShare } from './cleanRoute.js';
import { ACTIVITIES, estimateTimeS, type Activity, type ElevationPreference } from './activities.js';
import { overlapRatio, scoreLoop, similarity } from './scoring.js';

export interface LoopRequest {
  start: LngLat;
  distanceM: number;
  activity: Activity;
  elevation: ElevationPreference;
  /** Quantas voltas devolver. */
  count: number;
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
  /** Fração do percurso em terra (0–1), se o motor de routing indicar o piso. */
  unpavedShare?: number;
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
  /** Cancela a geração (ex.: o cliente fechou a página). */
  signal?: AbortSignal;
  /** Chamado sempre que uma direção termina (com ou sem volta). */
  onProgress?: (done: number, total: number) => void;
}

export class NoLoopsError extends Error {
  override name = 'NoLoopsError';
}

/** Distância máxima entre o ponto escolhido e a estrada onde a volta começa. */
export const MAX_START_OFFSET_M = 500;

/** Erro de distância a partir do qual uma volta só é mostrada se não houver outra (0,25 = ±25%). */
export const MAX_DISTANCE_ERROR = 0.25;

/** Fração repetida a partir da qual uma volta só é mostrada se não houver outra. */
export const MAX_OVERLAP = 0.15;

/** A partida está longe de qualquer estrada (no mar, num rio...). Não vale a pena tentar outras direções. */
class StartOffRoadError extends Error {
  constructor(readonly offsetM: number) {
    super('Partida longe de estradas.');
  }
}

const formatOffset = (m: number) =>
  m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`;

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
    opts.signal.throwIfAborted();
    const points = [req.start, ...loopWaypoints(req.start, bearing, radius, opts.waypoints), req.start];
    let route: RouteResult;
    try {
      route = cleanRoute(await router.route(points, profile, opts.signal));
    } catch (err) {
      // Já temos uma volta razoável nesta direção: fica essa.
      if (best) return best;
      // Ponto no mar, numa ilha, etc.: tenta uma volta mais pequena.
      lastError = err;
      radius *= 0.7;
      continue;
    }
    // O motor liga a partida à estrada mais próxima, mesmo que esteja a quilómetros.
    const offsetM = haversine(req.start, route.coordinates[0]!);
    if (offsetM > MAX_START_OFFSET_M) throw new StartOffRoadError(offsetM);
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
    signal: new AbortController().signal,
    onProgress: () => {},
    ...options,
  };

  const offset = opts.random() * 360;
  const bearings = Array.from({ length: opts.directions }, (_, i) => (offset + (i * 360) / opts.directions) % 360);

  const errors: unknown[] = [];
  let offRoad: StartOffRoadError | undefined;
  let done = 0;
  opts.onProgress(0, bearings.length);
  const routes = await mapWithConcurrency(bearings, opts.concurrency, async (bearing) => {
    if (offRoad) {
      opts.onProgress(++done, bearings.length);
      return null;
    }
    try {
      return { bearing, route: await loopInDirection(router, req, bearing, opts) };
    } catch (err) {
      if (err instanceof StartOffRoadError) offRoad = err;
      else errors.push(err);
      return null;
    } finally {
      opts.onProgress(++done, bearings.length);
    }
  });

  const candidates: Loop[] = routes
    .filter((r): r is NonNullable<typeof r> => r !== null)
    .map(({ bearing, route }) => {
      const overlap = overlapRatio(route.coordinates);
      const unpaved = unpavedShare(route);
      const score = scoreLoop(
        { distanceM: route.distanceM, ascentM: route.ascentM, overlap, unpavedShare: unpaved },
        req.distanceM,
        req.elevation,
        ACTIVITIES[req.activity].unpavedPenalty,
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
        ...(unpaved === undefined ? {} : { unpavedShare: Math.round(unpaved * 1000) / 1000 }),
      };
    })
    .sort((a, b) => a.score - b.score);

  if (offRoad) {
    throw new NoLoopsError(
      `A partida fica a ${formatOffset(offRoad.offsetM)} da estrada mais próxima (no mar ou num rio?). Escolhe um ponto em terra, junto a uma estrada ou caminho.`,
    );
  }

  // Voltas muito longe da distância pedida (ex.: direções que dão para o mar) não interessam,
  // a não ser que não haja melhor: nesse caso fica só a mais próxima.
  const distanceError = (loop: Loop) => Math.abs(loop.distanceM - req.distanceM) / req.distanceM;
  const close = candidates.filter((c) => distanceError(c) <= MAX_DISTANCE_ERROR);
  // O mesmo para as que passam demasiado pelos mesmos sítios.
  const varied = close.filter((c) => c.overlap <= MAX_OVERLAP);
  const pool = varied.length > 0 ? varied : close.length > 0 ? close : candidates.slice(0, 1);

  const picked: Loop[] = [];
  for (const candidate of pool) {
    if (picked.length >= req.count) break;
    if (picked.every((p) => similarity(p.coordinates, candidate.coordinates) < opts.maxSimilarity)) {
      picked.push(candidate);
    }
  }

  if (picked.length === 0) throw new NoLoopsError(explainFailure(errors));
  return picked;
}

/** Mensagem em português para quando nenhuma direção deu uma volta (o BRouter responde em inglês). */
export function explainFailure(errors: unknown[]): string {
  const messages = errors.map((e) => (e instanceof Error ? e.message : ''));
  if (messages.some((m) => isTransient(new Error(m)))) {
    return 'O servidor de rotas está ocupado neste momento. Tenta outra vez daqui a um minuto.';
  }
  if (messages.length > 0 && messages.every((m) => /ferry/i.test(m))) {
    return 'Daqui só se consegue fazer uma volta atravessando de barco. Escolhe outro ponto de partida.';
  }
  return 'Não foi possível gerar voltas a partir deste ponto. Experimenta outro ponto de partida ou outra distância.';
}
