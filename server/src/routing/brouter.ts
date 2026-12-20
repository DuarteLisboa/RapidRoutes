import type { Coord3 } from '../geo.js';
import { surfaceFlags } from './surface.js';
import { RoutingError, type Router } from './types.js';

interface BRouterFeature {
  properties?: Record<string, unknown>;
  geometry?: { type?: string; coordinates?: number[][] };
}

interface BRouterOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Novas tentativas em erros temporários (servidor ocupado, rede). */
  retries?: number;
  retryDelayMs?: number;
  /** Pedidos simultâneos no total, somando todos os utilizadores. */
  maxConcurrent?: number;
}

/** Deixa correr no máximo `max` tarefas ao mesmo tempo; as outras esperam pela sua vez. */
function createLimiter(max: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    // Quem sai passa a sua vaga diretamente ao próximo da fila.
    if (active >= max) await new Promise<void>((resolve) => queue.push(resolve));
    else active++;
    try {
      return await task();
    } finally {
      const next = queue.shift();
      if (next) next();
      else active--;
    }
  };
}

/**
 * Cliente do BRouter (https://brouter.de). Devolve a geometria com elevação,
 * a distância e o desnível positivo já filtrado.
 */
export function createBRouter(
  baseUrl: string,
  { fetchImpl = fetch, timeoutMs = 25_000, retries = 2, retryDelayMs = 600, maxConcurrent = 4 }: BRouterOptions = {},
): Router {
  const limit = createLimiter(maxConcurrent);

  const routeOnce: Router['route'] = async (points, profile, signal) => {
    // O pedido pode ter sido cancelado enquanto esperava na fila.
    signal?.throwIfAborted();
    const lonlats = points.map(([lng, lat]) => `${lng.toFixed(6)},${lat.toFixed(6)}`).join('|');
    const params = new URLSearchParams({ lonlats, profile, alternativeidx: '0', format: 'geojson' });
    // Ferries não servem para treinar. Os perfis que têm esta variável deixam de os usar;
    // nos outros (ex.: gravel), a verificação abaixo rejeita a volta.
    params.set('profile:allow_ferries', '0');

    const timeout = AbortSignal.timeout(timeoutMs);
    let res: Response;
    try {
      res = await fetchImpl(`${baseUrl}?${params}`, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    } catch (err) {
      throw new RoutingError(`Não foi possível contactar o BRouter: ${(err as Error).message}`);
    }

    const text = await res.text();
    // O código tem de ir na mensagem, mesmo que haja corpo, para o erro ser tratado como temporário.
    if (res.status >= 500) {
      throw new RoutingError(`BRouter respondeu HTTP ${res.status}: ${text.trim().slice(0, 150)}`);
    }
    let json: { features?: BRouterFeature[] } | undefined;
    try {
      json = JSON.parse(text);
    } catch {
      // O BRouter devolve erros em texto simples (ex.: "target island detected").
    }

    const feature = json?.features?.[0];
    const coords = feature?.geometry?.coordinates;
    if (!res.ok || !feature || feature.geometry?.type !== 'LineString' || !coords?.length) {
      throw new RoutingError(text.trim().slice(0, 200) || `BRouter respondeu HTTP ${res.status}`);
    }
    if (usesFerry(feature.properties?.['messages'])) {
      throw new RoutingError('O percurso usa um ferry.');
    }

    const coordinates = coords.map((c) => [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0] as Coord3);
    const unpaved = surfaceFlags(coordinates, feature.properties?.['messages']);
    return {
      coordinates,
      distanceM: Number(feature.properties?.['track-length'] ?? 0),
      ascentM: Number(feature.properties?.['filtered ascend'] ?? 0),
      ...(unpaved ? { unpaved } : {}),
    };
  };

  return {
    async route(points, profile, signal) {
      for (let attempt = 0; ; attempt++) {
        try {
          return await limit(() => routeOnce(points, profile, signal));
        } catch (err) {
          if (signal?.aborted || attempt >= retries || !isTransient(err)) throw err;
          await new Promise((resolve) => setTimeout(resolve, retryDelayMs * (attempt + 1)));
        }
      }
    },
  };
}

/**
 * O BRouter devolve em `messages` uma tabela por troço (a 1.ª linha é o cabeçalho),
 * com as etiquetas OSM na coluna "WayTags". Um troço com `route=ferry` é uma travessia de barco.
 */
export function usesFerry(messages: unknown): boolean {
  if (!Array.isArray(messages) || !Array.isArray(messages[0])) return false;
  const column = (messages[0] as unknown[]).indexOf('WayTags');
  if (column < 0) return false;
  return messages.slice(1).some((row) => Array.isArray(row) && /(^|\s)route=ferry(\s|$)/.test(String(row[column] ?? '')));
}

/** Erros de carga/rede que vale a pena repetir (ao contrário de "ponto fora do mapa"). */
export function isTransient(err: unknown): boolean {
  const message = err instanceof Error ? err.message : '';
  return /watchdog|timeout|timed out|busy|retry later|contactar|HTTP 5\d\d/i.test(message);
}
