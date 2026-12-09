import { haversine, type LngLat } from '../geo.js';

/** Célula de ~30 m. As polylines resumidas do Strava são simplificadas, por isso é preciso folga. */
const CELL_DEG = 3e-4;
/** Espaçamento ao densificar segmentos longos, em metros. */
const STEP_M = 15;

const cellOf = (lng: number, lat: number): [number, number] => [Math.round(lng / CELL_DEG), Math.round(lat / CELL_DEG)];

/** Algo que diz que fração de um percurso já foi percorrida pelo utilizador (0–1). */
export interface RoadCoverage {
  coverage(coords: readonly (readonly number[])[]): number;
}

/**
 * Mapa das estradas por onde o utilizador já passou, guardado como uma grelha de células.
 * Consultar uma célula verifica também as 8 vizinhas, para tolerar desvios de GPS e simplificação.
 */
export class KnownRoads implements RoadCoverage {
  private cells = new Set<string>();

  get size(): number {
    return this.cells.size;
  }

  /** Marca um percurso como conhecido (os segmentos são densificados a cada ~15 m). */
  addPath(path: readonly LngLat[]): void {
    for (let i = 0; i < path.length; i++) {
      const b = path[i]!;
      const a = path[i - 1];
      if (!a) {
        this.addPoint(b);
        continue;
      }
      const steps = Math.max(1, Math.ceil(haversine(a, b) / STEP_M));
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        this.addPoint([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
  }

  isKnown(point: readonly number[]): boolean {
    const [cx, cy] = cellOf(point[0] ?? 0, point[1] ?? 0);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (this.cells.has(`${cx + dx}:${cy + dy}`)) return true;
      }
    }
    return false;
  }

  /** Fração do comprimento do percurso que passa por estradas conhecidas. */
  coverage(coords: readonly (readonly number[])[]): number {
    let total = 0;
    let known = 0;
    for (let i = 1; i < coords.length; i++) {
      const len = haversine(coords[i - 1]!, coords[i]!);
      total += len;
      if (this.isKnown(coords[i]!)) known += len;
    }
    return total > 0 ? known / total : 0;
  }

  private addPoint([lng, lat]: LngLat): void {
    const [cx, cy] = cellOf(lng, lat);
    this.cells.add(`${cx}:${cy}`);
  }
}
