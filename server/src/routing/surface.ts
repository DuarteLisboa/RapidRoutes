/** Pisos pavimentados (a calçada conta como pavimento, apesar de irregular). */
const PAVED = new Set([
  'asphalt',
  'paved',
  'concrete',
  'concrete:plates',
  'concrete:lanes',
  'paving_stones',
  'sett',
  'cobblestone',
  'unhewn_cobblestone',
  'metal',
  'wood',
  'chipseal',
]);

const UNPAVED = new Set([
  'unpaved',
  'gravel',
  'fine_gravel',
  'compacted',
  'dirt',
  'earth',
  'ground',
  'grass',
  'sand',
  'mud',
  'pebblestone',
  'rock',
  'woodchips',
  'grass_paver',
]);

/** Caminhos que, sem indicação de piso, são quase sempre de terra. */
const USUALLY_UNPAVED = new Set(['track', 'path', 'bridleway']);

/**
 * Um troço é de terra? Usa as etiquetas OSM (`"highway=track surface=gravel ..."`):
 * primeiro o piso (`surface`), depois o tipo de caminho. Estradas sem piso indicado contam como pavimento.
 */
export function isUnpaved(wayTags: string): boolean {
  const tags = new Map(
    wayTags
      .split(/\s+/)
      .filter((kv) => kv.includes('='))
      .map((kv) => kv.split('=', 2) as [string, string]),
  );
  const surface = tags.get('surface');
  if (surface && PAVED.has(surface)) return false;
  if (surface && UNPAVED.has(surface)) return true;
  if (tags.get('tracktype') === 'grade1') return false;
  return USUALLY_UNPAVED.has(tags.get('highway') ?? '');
}

/**
 * Piso de cada troço do percurso: `flags[i]` diz se o troço que acaba em `coords[i]` é de terra
 * (`flags[0]` não tem troço e é `false`).
 *
 * O BRouter devolve em `messages` uma linha por troço de via, com as coordenadas do ponto final
 * (em milionésimos de grau) e as etiquetas OSM. As coordenadas do percurso são percorridas em
 * paralelo: enquanto não chegam ao ponto final de uma linha, pertencem a essa linha.
 * Devolve `undefined` se a tabela não tiver o formato esperado.
 */
export function surfaceFlags(coords: readonly (readonly number[])[], messages: unknown): boolean[] | undefined {
  if (!Array.isArray(messages) || messages.length < 2 || !Array.isArray(messages[0])) return undefined;
  const header = messages[0] as unknown[];
  const lngCol = header.indexOf('Longitude');
  const latCol = header.indexOf('Latitude');
  const tagsCol = header.indexOf('WayTags');
  if (lngCol < 0 || latCol < 0 || tagsCol < 0) return undefined;

  const rows = messages.slice(1).filter(Array.isArray) as unknown[][];
  const ends = rows.map((r) => [Number(r[lngCol]) / 1e6, Number(r[latCol]) / 1e6] as const);
  const unpaved = rows.map((r) => isUnpaved(String(r[tagsCol] ?? '')));
  if (rows.length === 0) return undefined;

  const flags = new Array<boolean>(coords.length).fill(false);
  let row = 0;
  for (let i = 1; i < coords.length; i++) {
    flags[i] = unpaved[Math.min(row, rows.length - 1)]!;
    const end = ends[row];
    if (end && Math.abs(coords[i]![0]! - end[0]) < 2e-6 && Math.abs(coords[i]![1]! - end[1]) < 2e-6) row++;
  }
  return flags;
}
