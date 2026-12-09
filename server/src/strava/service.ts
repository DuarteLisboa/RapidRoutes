import { randomUUID } from 'node:crypto';
import type { StravaAthlete, StravaClient, StravaTokens } from './client.js';
import { KnownRoads } from './knownRoads.js';
import { decodePolyline } from './polyline.js';

export type RoadsStatus = 'loading' | 'ready' | 'error';

export interface StravaSession {
  tokens: StravaTokens;
  athlete: StravaAthlete;
  roads: KnownRoads;
  roadsStatus: RoadsStatus;
  activityCount: number;
  /** Momento da ligação (ms), para expirar a sessão. */
  createdAt: number;
}

/** Duração máxima de uma sessão (igual ao cookie, e à Política de Privacidade). */
export const SESSION_TTL_MS = 7 * 24 * 3600_000;

export interface StravaServiceOptions {
  /** Páginas de atividades a ler (cada uma com `perPage`). 5 × 200 = últimas 1000 atividades. */
  maxPages?: number;
  perPage?: number;
  sessionTtlMs?: number;
  now?: () => number;
}

/**
 * Sessões de utilizadores ligados ao Strava, guardadas em memória (só para o MVP: perdem-se
 * quando a API reinicia). Ao ligar, as atividades são lidas em segundo plano para construir o
 * mapa de estradas conhecidas.
 */
export class StravaService {
  private sessions = new Map<string, StravaSession>();
  private readonly maxPages: number;
  private readonly perPage: number;
  private readonly now: () => number;
  private readonly sessionTtlMs: number;

  constructor(
    readonly client: StravaClient,
    { maxPages = 5, perPage = 200, sessionTtlMs = SESSION_TTL_MS, now = () => Date.now() }: StravaServiceOptions = {},
  ) {
    this.maxPages = maxPages;
    this.perPage = perPage;
    this.sessionTtlMs = sessionTtlMs;
    this.now = now;
    // Limpeza de hora a hora das sessões expiradas de quem não voltou (unref: não impede o processo de terminar).
    setInterval(() => this.purgeExpired(), 3600_000).unref();
  }

  /** Apaga as sessões com mais de `sessionTtlMs`. */
  purgeExpired(): void {
    for (const [id, session] of this.sessions) {
      if (this.isExpired(session)) this.sessions.delete(id);
    }
  }

  private isExpired(session: StravaSession): boolean {
    return this.now() - session.createdAt > this.sessionTtlMs;
  }

  /** Troca o código OAuth por tokens, cria a sessão e começa a ler as atividades. */
  async connect(code: string): Promise<{ sessionId: string; loaded: Promise<void> }> {
    const { tokens, athlete } = await this.client.exchangeCode(code);
    const sessionId = randomUUID();
    const session: StravaSession = {
      tokens,
      athlete,
      roads: new KnownRoads(),
      roadsStatus: 'loading',
      activityCount: 0,
      createdAt: this.now(),
    };
    this.sessions.set(sessionId, session);
    const loaded = this.loadRoads(session);
    return { sessionId, loaded };
  }

  get(sessionId: string | undefined): StravaSession | undefined {
    const session = sessionId ? this.sessions.get(sessionId) : undefined;
    if (session && this.isExpired(session)) {
      this.sessions.delete(sessionId!);
      return undefined;
    }
    return session;
  }

  disconnect(sessionId: string | undefined): void {
    if (sessionId) this.sessions.delete(sessionId);
  }

  private async accessToken(session: StravaSession): Promise<string> {
    // Os tokens do Strava duram 6 horas; renova-se com 1 minuto de margem.
    if (session.tokens.expiresAt * 1000 - 60_000 < this.now()) {
      session.tokens = await this.client.refresh(session.tokens.refreshToken);
    }
    return session.tokens.accessToken;
  }

  private async loadRoads(session: StravaSession): Promise<void> {
    try {
      for (let page = 1; page <= this.maxPages; page++) {
        const activities = await this.client.listActivities(await this.accessToken(session), page, this.perPage);
        for (const activity of activities) {
          if (!activity.summaryPolyline) continue; // atividades indoor não têm mapa
          session.roads.addPath(decodePolyline(activity.summaryPolyline));
          session.activityCount++;
        }
        if (activities.length < this.perPage) break;
      }
      session.roadsStatus = 'ready';
    } catch (err) {
      console.error('Erro ao ler atividades do Strava:', err);
      session.roadsStatus = session.activityCount > 0 ? 'ready' : 'error';
    }
  }
}
