import { useCallback, useRef, useState } from 'react';
import { fetchLoops } from './api';
import { ElevationProfile } from './components/ElevationProfile';
import { ExportPanel } from './components/ExportPanel';
import { MapView } from './components/MapView';
import { StravaPanel } from './components/StravaPanel';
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

export function App() {
  const [activity, setActivity] = useState<Activity>('road');
  const [distanceKm, setDistanceKm] = useState(60);
  const [elevation, setElevation] = useState<ElevationPreference>('any');
  const [start, setStart] = useState<LngLat | null>(null);
  const [loops, setLoops] = useState<Loop[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoverPoint, setHoverPoint] = useState<LngLat | null>(null);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preferNew, setPreferNew] = useState(false);
  const [stravaReady, setStravaReady] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const legalRoute = useLegalRoute();

  const option = ACTIVITY_OPTIONS.find((o) => o.id === activity)!;
  const selectedIndex = loops.findIndex((l) => l.id === selectedId);
  const selected = loops[selectedIndex];

  const changeActivity = (next: Activity) => {
    setActivity(next);
    setDistanceKm(ACTIVITY_OPTIONS.find((o) => o.id === next)!.defaultKm);
  };

  const pickStart = useCallback((point: LngLat) => {
    setStart(point);
    setError(null);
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
    setError(null);
    try {
      const result = await fetchLoops(
        { start: { lng: start[0], lat: start[1] }, distanceKm, activity, elevation, preferNew: preferNew && stravaReady },
        controller.signal,
      );
      setLoops(result);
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
        <header className="brand">
          <img src="/favicon.svg" alt="" width={32} height={32} />
          <div>
            <h1>RapidRoutes</h1>
            <p>Descobre voltas circulares para treinar.</p>
          </div>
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

        <StravaPanel preferNew={preferNew} onPreferNewChange={setPreferNew} onReadyChange={setStravaReady} />

        <section className="field">
          <span className="field-label">Partida</span>
          <div className="start-row">
            <span className={start ? 'start-value' : 'start-value muted'}>
              {start ? formatCoords(start[1], start[0]) : 'Clica no mapa para escolher'}
            </span>
            <button className="link-button" onClick={useMyLocation} disabled={locating}>
              {locating ? 'A localizar…' : 'Usar a minha localização'}
            </button>
          </div>
        </section>

        <button className="primary" onClick={generate} disabled={!start || loading}>
          {loading ? 'A calcular voltas…' : loops.length ? 'Gerar outras voltas' : 'Gerar voltas'}
        </button>
        {loading && <p className="hint">Isto pode demorar 10–20 segundos: cada volta é ajustada até acertar na distância.</p>}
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
                      {loop.novelty !== undefined && (
                        <span className="novelty" title="Percentagem do percurso por estradas onde nunca estiveste">
                          {Math.round(loop.novelty * 100)}% novo
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>

            {selected && (
              <div className="details">
                <ElevationProfile coordinates={selected.coordinates} color={loopColor(selectedIndex)} onHover={setHoverPoint} />
                <p className="hint">
                  {Math.round(selected.overlap * 100)}% do percurso repete troços · tempo estimado{' '}
                  {formatDuration(selected.estimatedTimeS)}
                </p>
                <ExportPanel
                  filename={`volta-${activity}-${Math.round(selected.distanceM / 1000)}km.gpx`}
                  name={`Volta ${selectedIndex + 1} · ${option.label} ${formatKm(selected.distanceM)}`}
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
          onSelect={setSelectedId}
        />
        {!start && <div className="map-hint">Clica no mapa para escolher o ponto de partida</div>}
      </main>

      {legalRoute && <LegalPage route={legalRoute} />}
    </div>
  );
}
