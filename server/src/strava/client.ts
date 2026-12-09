const STRAVA_URL = 'https://www.strava.com';

export interface StravaTokens {
  accessToken: string;
  refreshToken: string;
  /** Expiração em segundos desde a época Unix. */
  expiresAt: number;
}

export interface StravaAthlete {
  id: number;
  name: string;
}

export interface StravaActivity {
  id: number;
  sportType: string;
  summaryPolyline: string | null;
}

export interface StravaClient {
  authorizeUrl(redirectUri: string, state: string): string;
  exchangeCode(code: string): Promise<{ tokens: StravaTokens; athlete: StravaAthlete }>;
  refresh(refreshToken: string): Promise<StravaTokens>;
  listActivities(accessToken: string, page: number, perPage: number): Promise<StravaActivity[]>;
}

export class StravaError extends Error {
  override name = 'StravaError';
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  athlete?: { id: number; firstname?: string; lastname?: string };
}

/**
 * Cliente mínimo da API do Strava, só com permissões de leitura:
 * OAuth (autorização, troca e renovação de tokens) e lista de atividades.
 */
export function createStravaClient({
  clientId,
  clientSecret,
  fetchImpl = fetch,
}: {
  clientId: string;
  clientSecret: string;
  fetchImpl?: typeof fetch;
}): StravaClient {
  const tokenRequest = async (params: Record<string, string>): Promise<TokenResponse> => {
    const res = await fetchImpl(`${STRAVA_URL}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...params }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new StravaError(`O Strava recusou o pedido de token (HTTP ${res.status}).`, res.status);
    return (await res.json()) as TokenResponse;
  };

  const toTokens = (t: TokenResponse): StravaTokens => ({
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: t.expires_at,
  });

  return {
    authorizeUrl(redirectUri, state) {
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        approval_prompt: 'auto',
        // Só leitura de atividades (incluindo as privadas, para o mapa ficar completo).
        scope: 'activity:read_all',
        state,
      });
      return `${STRAVA_URL}/oauth/authorize?${params}`;
    },

    async exchangeCode(code) {
      const t = await tokenRequest({ code, grant_type: 'authorization_code' });
      const name = [t.athlete?.firstname, t.athlete?.lastname].filter(Boolean).join(' ') || 'Atleta';
      return { tokens: toTokens(t), athlete: { id: t.athlete?.id ?? 0, name } };
    },

    async refresh(refreshToken) {
      return toTokens(await tokenRequest({ refresh_token: refreshToken, grant_type: 'refresh_token' }));
    },

    async listActivities(accessToken, page, perPage) {
      const params = new URLSearchParams({ page: String(page), per_page: String(perPage) });
      const res = await fetchImpl(`${STRAVA_URL}/api/v3/athlete/activities?${params}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new StravaError(`Erro ao ler atividades do Strava (HTTP ${res.status}).`, res.status);
      const data = (await res.json()) as {
        id: number;
        sport_type?: string;
        type?: string;
        map?: { summary_polyline?: string | null };
      }[];
      return data.map((a) => ({
        id: a.id,
        sportType: a.sport_type ?? a.type ?? 'Unknown',
        summaryPolyline: a.map?.summary_polyline || null,
      }));
    },
  };
}
