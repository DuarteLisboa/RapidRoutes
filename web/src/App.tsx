import { useCallback, useRef, useState } from 'react';
import { fetchLoops, type Progress } from './api';
import { ElevationProfile } from './components/ElevationProfile';
import { ExportPanel } from './components/ExportPanel';
import { GenerateButton } from './components/GenerateButton';
import { MapView } from './components/MapView';
import { LegalPage, useLegalRoute } from './legal/LegalPage';
import { formatCoords, formatDuration, formatKm, formatMeters } from './lib/format';
import {
  ACTIVITY_OPTIONS,
  ELEVATION_OPTIONS,
  loopColor,
  type Activity,
  type ElevationPreference,
  type LngLat,
  type Loop,
} from './types';

/** Desvio da distância pedida a partir do qual se avisa o utilizador (o mesmo limite do servidor). */
const DISTANCE_WARNING = 0.25;

export function App() {
  const [activity, setActivity] = useState<Activity>('road');
  const [distanceKm, setDistanceKm] = useState(60);
  const [elevation, setElevation] = useState<ElevationPreference>('any');
  const [start, setStart] = useState<LngLat | null>(null);
  const [loops, setLoops] = useState<Loop[]>([]);
  /** Opções com que as voltas atuais foram geradas (as do formulário podem já ter mudado). */
  const [request, setRequest] = useState<{ activity: Activity; distanceKm: number } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoverPoint, setHoverPoint] = useState<LngLat | null>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const legalRoute = useLegalRoute();

  const option = ACTIVITY_OPTIONS.find((o) => o.id === activity)!;
  const selectedIndex = loops.findIndex((l) => l.id === selectedId);
  const selected = loops[selectedIndex];
  const usedOption = ACTIVITY_OPTIONS.find((o) => o.id === request?.activity) ?? option;
  const farFromRequest =
    selected && request && Math.abs(selected.distanceM / 1000 / request.distanceKm - 1) > DISTANCE_WARNING;

  const changeActivity = (next: Activity) => {
    setActivity(next);
    setDistanceKm(ACTIVITY_OPTIONS.find((o) => o.id === next)!.defaultKm);
  };

  // As voltas pertencem à partida anterior: saem do mapa (e cancela-se um cálculo a decorrer).
  const pickStart = useCallback((point: LngLat) => {
    abortRef.current?.abort();
    setStart(point);
    setLoops([]);
    setSelectedId(null);
    setError(null);
  }, []);

  const pickWater = useCallback(() => {
    setError('Esse ponto fica na água. Escolhe um ponto em terra, junto a uma estrada ou caminho.');
  }, []);

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setError('O teu browser não suporta geolocalização.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        pickStart([pos.coords.longitude, pos.coords.latitude]);
      },
      () => {
        setLocating(false);
        setError('Não foi possível obter a tua localização. Escolhe a partida no mapa.');
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  const generate = async () => {
    if (!start) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setProgress(null);
    setError(null);
    try {
      const result = await fetchLoops(
        { start: { lng: start[0], lat: start[1] }, distanceKm, activity, elevation },
        {
          signal: controller.signal,
          onProgress: (p) => {
            if (abortRef.current === controller) setProgress(p);
          },
        },
      );
      if (controller.signal.aborted) return;
      setLoops(result);
      setRequest({ activity, distanceKm });
      setSelectedId(result[0]?.id ?? null);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      if (abortRef.current === controller) setLoading(false);
    }
  };


  return (
    <div className="layout">
      <aside className="sidebar">
        <header>
          {/* Link para a página inicial: recarrega a app e volta ao estado inicial. */}
          <a className="brand" href="/" title="Recomeçar">
            <img src="/favicon.svg" alt="" width={32} height={32} />
            <div>
              <h1>RapidRoutes</h1>
              <p>Descobre voltas circulares para treinar.</p>
            </div>
          </a>
        </header>

        <section className="field">
          <span className="field-label" id="activity-label">Atividade</span>
          <div className="segmented" role="radiogroup" aria-labelledby="activity-label">
            {ACTIVITY_OPTIONS.map((o) => (
              <button
                key={o.id}
                role="radio"
                aria-checked={activity === o.id}
                className={activity === o.id ? 'active' : ''}
                onClick={() => changeActivity(o.id)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </section>

        <section className="field">
          <label className="field-label" htmlFor="distance">
            Distância <strong>{distanceKm} km</strong>
          </label>
          <input
            id="distance"
            type="range"
            min={option.min}
            max={option.max}
            step={option.step}
            value={distanceKm}
            onChange={(e) => setDistanceKm(Number(e.target.value))}
          />
        </section>

        <section className="field">
          <span className="field-label" id="elevation-label">Desnível</span>
          <div className="segmented" role="radiogroup" aria-labelledby="elevation-label">
            {ELEVATION_OPTIONS.map((o) => (
              <button
                key={o.id}
                role="radio"
                aria-checked={elevation === o.id}
                className={elevation === o.id ? 'active' : ''}
                onClick={() => setElevation(o.id)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </section>

        <section className="field">
          <span className="field-label">Partida</span>
          <div className="start-row">
            <span className={start ? 'start-value' : 'start-value muted'}>
              {start ? formatCoords(start[1], start[0]) : 'Escolhe um ponto no mapa'}
            </span>
            <button className="link-button" onClick={useMyLocation} disabled={locating}>
              {locating ? 'A localizar…' : 'Usar a minha localização'}
            </button>
          </div>
        </section>

        <GenerateButton
          loading={loading}
          progress={progress}
          disabled={!start}
          hasLoops={loops.length > 0}
          onClick={generate}
        />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {loops.length > 0 && (
          <section className="results" aria-label="Voltas encontradas">
            <ul>
              {loops.map((loop, i) => (
                <li key={loop.id}>
                  <button
                    className={`loop-card ${loop.id === selectedId ? 'selected' : ''}`}
                    onClick={() => setSelectedId(loop.id)}
                    aria-pressed={loop.id === selectedId}
                  >
                    <span className="dot" style={{ background: loopColor(i) }} />
                    <span className="loop-title">Volta {i + 1}</span>
                    <span className="loop-stats">
                      <span>{formatKm(loop.distanceM)}</span>
                      <span>↗ {formatMeters(loop.ascentM)}</span>
                      <span>{formatDuration(loop.estimatedTimeS)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>

            {selected && (
              <div className="details">
                {farFromRequest && (
                  <p className="warning" role="status">
                    Não encontrámos uma volta de {request.distanceKm} km a partir daqui. Esta é a melhor alternativa.
                  </p>
                )}
                <ElevationProfile key={selected.id} coordinates={selected.coordinates} color={loopColor(selectedIndex)} onHover={setHoverPoint} />
                <p className="hint">
                  {Math.round(selected.overlap * 100)}% do percurso repete troços · tempo estimado{' '}
                  {formatDuration(selected.estimatedTimeS)}
                </p>
                <ExportPanel
                  filename={`volta-${usedOption.id}-${Math.round(selected.distanceM / 1000)}km.gpx`}
                  name={`Volta ${selectedIndex + 1} · ${usedOption.label} ${formatKm(selected.distanceM)}`}
                  coordinates={selected.coordinates}
                />
              </div>
            )}
          </section>
        )}

        <footer className="credits">
          Dados © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · routing{' '}
          <a href="https://brouter.de">BRouter</a> · mapa <a href="https://openfreemap.org">OpenFreeMap</a>
          <span className="legal-links">
            <a href="#/termos">Termos</a> · <a href="#/privacidade">Privacidade</a>
          </span>
        </footer>
      </aside>

      <main className="map-wrapper">
        <MapView
          start={start}
          loops={loops}
          selectedId={selectedId}
          hoverPoint={hoverPoint}
          onPickStart={pickStart}
          onPickWater={pickWater}
          onSelect={setSelectedId}
        />
        {!start && <div className={`map-hint ${error ? 'has-error' : ''}`}>Escolhe o ponto de partida no mapa</div>}
        {/* Só em ecrãs pequenos, onde o erro da barra lateral pode estar fora do ecrã (já é lido lá). */}
        {error && (
          <div className="map-error" aria-hidden="true">
            {error}
          </div>
        )}
      </main>

      {legalRoute && <LegalPage route={legalRoute} />}
    </div>
  );
}
