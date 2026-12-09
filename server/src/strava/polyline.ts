import type { LngLat } from '../geo.js';

/**
 * Descodifica uma "encoded polyline" (formato Google, precisão 5), usada pelo Strava
 * em `map.summary_polyline`. Devolve pontos [lng, lat].
 */
export function decodePolyline(encoded: string, precision = 5): LngLat[] {
  const factor = 10 ** precision;
  const points: LngLat[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  const nextValue = () => {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20); // fim da string → NaN → termina
    return result & 1 ? ~(result >> 1) : result >> 1;
  };

  while (index < encoded.length) {
    lat += nextValue();
    lng += nextValue();
    points.push([lng / factor, lat / factor]);
  }
  return points;
}
