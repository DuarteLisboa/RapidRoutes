import type { Feature, FeatureCollection, LineString, Point } from 'geojson';
import {
  LngLatBounds,
  MapLibreMap,
  Marker,
  NavigationControl,
  ScaleControl,
  setWorkerUrl,
  type GeoJSONSource,
  type MapMouseEvent,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useEffect, useRef, useState } from 'react';
import { loopColor, type LngLat, type Loop } from '../types';

// A MapLibre v6 procura o worker ao lado do próprio módulo, o que falha com o
// pré-empacotamento do Vite; indicamos o URL explicitamente.
setWorkerUrl(workerUrl);

/** Estilo vetorial gratuito e sem chave (OpenFreeMap, dados OpenStreetMap). */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const DEFAULT_CENTER: LngLat = [-9.1393, 38.7223]; // Lisboa
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

/** Textos do mapa em português. */
const LOCALE = {
  'Map.Title': 'Mapa',
  'NavigationControl.ZoomIn': 'Aproximar',
  'NavigationControl.ZoomOut': 'Afastar',
  'AttributionControl.ToggleAttribution': 'Mostrar ou esconder créditos',
};

/** O estilo dá prioridade aos nomes em inglês ("Lisbon"): usa os portugueses ou, sem eles, os locais. */
function setPortugueseNames(map: MapLibreMap) {
  for (const layer of map.getStyle().layers) {
    if (layer.type !== 'symbol') continue;
    if (!JSON.stringify(layer.layout?.['text-field'] ?? '').includes('name_en')) continue;
    map.setLayoutProperty(layer.id, 'text-field', ['coalesce', ['get', 'name:pt'], ['get', 'name']]);
  }
}

interface Props {
  start: LngLat | null;
  loops: Loop[];
  selectedId: string | null;
  hoverPoint: LngLat | null;
  onPickStart: (point: LngLat) => void;
  /** Clique em água (mar, rio, lago): não serve de partida. */
  onPickWater: () => void;
  onSelect: (id: string) => void;
}

export function MapView({ start, loops, selectedId, hoverPoint, onPickStart, onPickWater, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const callbacks = useRef({ onPickStart, onPickWater, onSelect });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    callbacks.current = { onPickStart, onPickWater, onSelect };
  }, [onPickStart, onPickWater, onSelect]);

  // Criação do mapa (uma vez).
  useEffect(() => {
    const map = new MapLibreMap({
      container: containerRef.current!,
      style: STYLE_URL,
      center: DEFAULT_CENTER,
      zoom: 11,
      locale: LOCALE,
    });
    mapRef.current = map;
    // Touchpad: o zoom por omissão (1/100) é demasiado sensível. A roda do rato fica igual.
    map.scrollZoom.setZoomRate(1 / 200);
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-right');

    map.on('style.load', () => setPortugueseNames(map));
    map.on('load', () => {
      map.addSource('loops', { type: 'geojson', data: EMPTY });
      map.addSource('hover', { type: 'geojson', data: EMPTY });
      const lineLayout = { 'line-join': 'round', 'line-cap': 'round' } as const;
      map.addLayer({
        id: 'loops-casing',
        type: 'line',
        source: 'loops',
        layout: lineLayout,
        paint: {
          'line-color': '#ffffff',
          'line-width': ['case', ['get', 'selected'], 9, 5],
          'line-opacity': ['case', ['get', 'selected'], 1, 0.5],
        },
      });
      map.addLayer({
        id: 'loops-line',
        type: 'line',
        source: 'loops',
        layout: lineLayout,
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['case', ['get', 'selected'], 5, 3],
          'line-opacity': ['case', ['get', 'selected'], 1, 0.55],
        },
      });
      map.addLayer({
        id: 'hover-point',
        type: 'circle',
        source: 'hover',
        paint: {
          'circle-radius': 6,
          'circle-color': '#ffffff',
          'circle-stroke-width': 3,
          'circle-stroke-color': '#212529',
        },
      });
      setReady(true);
    });

    // Clicar numa volta seleciona-a; clicar noutro sítio define a partida.
    map.on('click', (e: MapMouseEvent) => {
      const tolerance = 6;
      const hits = map.getLayer('loops-line')
        ? map.queryRenderedFeatures(
            [
              [e.point.x - tolerance, e.point.y - tolerance],
              [e.point.x + tolerance, e.point.y + tolerance],
            ],
            { layers: ['loops-line'] },
          )
        : [];
      const id = hits[0]?.properties?.id;
      if (typeof id === 'string') {
        callbacks.current.onSelect(id);
        return;
      }
      // Água sem estrada por cima (uma ponte conta como estrada).
      const here = map.queryRenderedFeatures(e.point);
      const onWater = here.some((f) => f.sourceLayer === 'water') && !here.some((f) => f.sourceLayer === 'transportation');
      if (onWater) callbacks.current.onPickWater();
      else callbacks.current.onPickStart([e.lngLat.lng, e.lngLat.lat]);
    });
    map.on('mouseenter', 'loops-line', () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', 'loops-line', () => (map.getCanvas().style.cursor = ''));

    return () => {
      setReady(false);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Desenha as voltas (a selecionada por cima).
  useEffect(() => {
    const source = mapRef.current?.getSource<GeoJSONSource>('loops');
    if (!ready || !source) return;
    const features: Feature<LineString>[] = loops.map((loop, i) => ({
      type: 'Feature',
      properties: { id: loop.id, color: loopColor(i), selected: loop.id === selectedId },
      geometry: { type: 'LineString', coordinates: loop.coordinates.map(([lng, lat]) => [lng, lat]) },
    }));
    features.sort((a, b) => Number(a.properties!.selected) - Number(b.properties!.selected));
    source.setData({ type: 'FeatureCollection', features });
  }, [ready, loops, selectedId]);

  // Enquadra as voltas quando chegam novas.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || loops.length === 0) return;
    const bounds = new LngLatBounds();
    for (const loop of loops) for (const [lng, lat] of loop.coordinates) bounds.extend([lng, lat]);
    map.fitBounds(bounds, { padding: 60, duration: 800 });
  }, [ready, loops]);

  // Marcador de partida.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!start) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    if (!markerRef.current) {
      const el = document.createElement('div');
      el.className = 'start-marker';
      el.title = 'Partida';
      markerRef.current = new Marker({ element: el }).setLngLat(start).addTo(map);
    } else {
      markerRef.current.setLngLat(start);
    }
    if (!map.getBounds().contains(start)) map.easeTo({ center: start, zoom: Math.max(map.getZoom(), 12) });
  }, [start]);

  // Ponto do perfil de altimetria por baixo do rato.
  useEffect(() => {
    const source = mapRef.current?.getSource<GeoJSONSource>('hover');
    if (!ready || !source) return;
    const point: Feature<Point> | null = hoverPoint
      ? { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: hoverPoint } }
      : null;
    source.setData({ type: 'FeatureCollection', features: point ? [point] : [] });
  }, [ready, hoverPoint]);

  return <div ref={containerRef} className="map" role="application" aria-label="Mapa" />;
}
