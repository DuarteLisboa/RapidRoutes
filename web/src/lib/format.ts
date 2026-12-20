const km = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const int = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 0 });

export const formatKm = (meters: number) => `${km.format(meters / 1000)} km`;
export const formatMeters = (meters: number) => `${int.format(meters)} m`;

export function formatDuration(seconds: number): string {
  const totalMin = Math.round(seconds / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} min`;
  return `${h}h${String(m).padStart(2, '0')}`;
}

export function formatCoords(lat: number, lng: number): string {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

/** "12% terra", ou null se a volta for (quase) toda pavimentada ou o piso não for conhecido. */
export function formatUnpaved(share: number | undefined): string | null {
  if (share === undefined) return null;
  const percent = Math.round(share * 100);
  return percent >= 1 ? `${percent}% terra` : null;
}
