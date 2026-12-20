import { describe, expect, it } from 'vitest';
import { isUnpaved, surfaceFlags } from './surface.js';

describe('isUnpaved', () => {
  it('usa o piso quando está indicado', () => {
    expect(isUnpaved('highway=track surface=asphalt')).toBe(false);
    expect(isUnpaved('highway=residential surface=gravel')).toBe(true);
    expect(isUnpaved('highway=tertiary surface=sett')).toBe(false); // calçada
  });

  it('sem piso indicado, caminhos agrícolas e trilhos contam como terra', () => {
    expect(isUnpaved('highway=track')).toBe(true);
    expect(isUnpaved('highway=path foot=yes')).toBe(true);
    expect(isUnpaved('highway=track tracktype=grade1')).toBe(false);
    expect(isUnpaved('highway=secondary')).toBe(false);
    expect(isUnpaved('')).toBe(false);
  });
});

const header = ['Longitude', 'Latitude', 'Elevation', 'Distance', 'WayTags'];
const row = (lng: number, lat: number, tags: string) => [String(Math.round(lng * 1e6)), String(Math.round(lat * 1e6)), '0', '0', tags];

describe('surfaceFlags', () => {
  // 0 ── 1 ── 2 (asfalto) ── 3 ── 4 (terra) ── 5 (asfalto)
  const coords = [0, 1, 2, 3, 4, 5].map((i) => [-9 + i * 0.001, 38.7, 0]);
  const at = (i: number) => coords[i]!;

  it('atribui a cada troço o piso da linha da tabela a que pertence', () => {
    const messages = [
      header,
      row(at(2)[0]!, at(2)[1]!, 'highway=tertiary surface=asphalt'),
      row(at(4)[0]!, at(4)[1]!, 'highway=track'),
      row(at(5)[0]!, at(5)[1]!, 'highway=residential'),
    ];
    expect(surfaceFlags(coords, messages)).toEqual([false, false, false, true, true, false]);
  });

  it('devolve undefined se a tabela não tiver o formato esperado', () => {
    expect(surfaceFlags(coords, undefined)).toBeUndefined();
    expect(surfaceFlags(coords, [['Longitude', 'Latitude']])).toBeUndefined();
  });
});
