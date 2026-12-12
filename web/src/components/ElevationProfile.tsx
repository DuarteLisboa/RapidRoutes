import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { formatKm, formatMeters } from '../lib/format';
import { computeProfile, nearestByDistance } from '../lib/geo';
import type { Coord3, LngLat } from '../types';

interface Props {
  coordinates: Coord3[];
  color: string;
  onHover: (point: LngLat | null) => void;
}

const HEIGHT = 150;
const PAD = { left: 44, right: 10, top: 12, bottom: 24 };

export function ElevationProfile({ coordinates, color, onHover }: Props) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Ao trocar de volta, o ponto da anterior sai do mapa.
  useEffect(() => () => onHover(null), [onHover]);

  const profile = useMemo(() => computeProfile(coordinates), [coordinates]);
  const totalM = profile.at(-1)?.distanceM ?? 0;

  // Escala vertical com pelo menos 30 m de amplitude, arredondada a 10 m.
  const elevations = profile.map((p) => p.elevationM);
  const rawMin = Math.min(...elevations);
  const rawMax = Math.max(...elevations);
  const span = Math.max(30, rawMax - rawMin);
  const lo = Math.floor((rawMin - span * 0.1) / 10) * 10;
  const hi = Math.ceil((rawMax + span * 0.1) / 10) * 10;

  const innerW = Math.max(1, width - PAD.left - PAD.right);
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const x = (d: number) => PAD.left + (totalM > 0 ? (d / totalM) * innerW : 0);
  const y = (e: number) => PAD.top + (1 - (e - lo) / (hi - lo)) * innerH;

  const line = profile.map((p, i) => `${i ? 'L' : 'M'}${x(p.distanceM).toFixed(1)},${y(p.elevationM).toFixed(1)}`).join('');
  const area = `${line}L${x(totalM).toFixed(1)},${PAD.top + innerH}L${PAD.left},${PAD.top + innerH}Z`;
  const ticks = [lo, (lo + hi) / 2, hi];

  const handleMove = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const d = ((e.clientX - rect.left - PAD.left) / innerW) * totalM;
    const index = nearestByDistance(profile, Math.min(totalM, Math.max(0, d)));
    setHoverIndex(index);
    const c = coordinates[index];
    onHover(c ? [c[0], c[1]] : null);
  };

  const handleLeave = (e: PointerEvent<SVGSVGElement>) => {
    // Com o dedo, o ponto fica marcado depois de levantar.
    if (e.pointerType !== 'mouse') return;
    setHoverIndex(null);
    onHover(null);
  };

  const hover = hoverIndex !== null ? profile[hoverIndex] : undefined;

  return (
    <div ref={wrapperRef} className="profile">
      <svg
        width={width}
        height={HEIGHT}
        onPointerDown={handleMove}
        onPointerMove={handleMove}
        onPointerLeave={handleLeave}
        role="img"
        aria-label={`Perfil de elevação entre ${formatMeters(rawMin)} e ${formatMeters(rawMax)}`}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className="profile-grid" />
            <text x={PAD.left - 6} y={y(t)} className="profile-label" textAnchor="end" dominantBaseline="middle">
              {Math.round(t)}
            </text>
          </g>
        ))}
        <path d={area} fill={color} fillOpacity={0.18} />
        <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
        <text x={PAD.left} y={HEIGHT - 6} className="profile-label">0 km</text>
        <text x={width - PAD.right} y={HEIGHT - 6} className="profile-label" textAnchor="end">
          {formatKm(totalM)}
        </text>
        {hover && (
          <g>
            <line x1={x(hover.distanceM)} x2={x(hover.distanceM)} y1={PAD.top} y2={PAD.top + innerH} className="profile-cursor" />
            <circle cx={x(hover.distanceM)} cy={y(hover.elevationM)} r={4} fill="#fff" stroke={color} strokeWidth={2} />
          </g>
        )}
      </svg>
      <div className="profile-readout" aria-live="polite">
        {hover ? `${formatKm(hover.distanceM)} · ${formatMeters(hover.elevationM)}` : 'Percorre o perfil para ver no mapa'}
      </div>
    </div>
  );
}
