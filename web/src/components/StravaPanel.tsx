import { useEffect, useState } from 'react';
import { fetchStravaStatus, logoutStrava, STRAVA_LOGIN_URL } from '../api';
import type { StravaStatus } from '../types';

interface Props {
  preferNew: boolean;
  onPreferNewChange: (value: boolean) => void;
  /** Avisa a app se já há estradas conhecidas para usar. */
  onReadyChange: (ready: boolean) => void;
}

const RESULT_MESSAGES: Record<string, string> = {
  denied: 'Ligação ao Strava cancelada (é preciso autorizar a leitura de atividades).',
  error: 'Não foi possível ligar ao Strava. Tenta outra vez.',
};

export function StravaPanel({ preferNew, onPreferNewChange, onReadyChange }: Props) {
  const [status, setStatus] = useState<StravaStatus | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Resultado do login (?strava=connected|denied|error), depois limpa o URL.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get('strava');
    if (!result) return;
    setMessage(RESULT_MESSAGES[result] ?? null);
    params.delete('strava');
    const query = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
  }, []);

  // Estado da ligação; enquanto as atividades estão a ser lidas, volta a perguntar.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      const next = await fetchStravaStatus().catch((): StravaStatus => ({ configured: false, connected: false }));
      if (cancelled) return;
      setStatus(next);
      if (next.roads?.status === 'loading') timer = setTimeout(poll, 2_000);
    };
    void poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  const ready = status?.connected === true && status.roads?.status === 'ready';
  useEffect(() => onReadyChange(ready), [ready, onReadyChange]);

  const disconnect = async () => {
    await logoutStrava();
    setStatus((s) => (s ? { configured: s.configured, connected: false } : s));
    onPreferNewChange(false);
  };

  if (!status?.configured) return null;

  return (
    <section className="field strava">
      <span className="field-label">Strava</span>
      {message && <p className="hint strava-message">{message}</p>}

      {!status.connected ? (
        <>
          <a className="strava-connect" href={STRAVA_LOGIN_URL}>
            Ligar ao Strava
          </a>
          <p className="hint">
            Só leitura: usamos as tuas atividades para sugerir voltas por estradas onde nunca estiveste.{' '}
            <a href="#/privacidade">Saber mais</a>
          </p>
        </>
      ) : (
        <>
          <div className="strava-row">
            <span>
              Ligado como <strong>{status.athlete?.name}</strong>
            </span>
            <button className="link-button" onClick={disconnect}>
              Desligar
            </button>
          </div>
          {status.roads?.status === 'loading' && <p className="hint">A ler as tuas atividades…</p>}
          {status.roads?.status === 'error' && <p className="error">Não foi possível ler as atividades do Strava.</p>}
          {ready && (
            <label className="checkbox">
              <input type="checkbox" checked={preferNew} onChange={(e) => onPreferNewChange(e.target.checked)} />
              <span>
                Preferir estradas novas
                <small>{status.roads?.activityCount} atividades analisadas</small>
              </span>
            </label>
          )}
        </>
      )}
      <span className="strava-attribution">Powered by Strava</span>
    </section>
  );
}
