import type { Loop, LoopRequest } from './types';

const NDJSON = 'application/x-ndjson';

export interface Progress {
  /** Direções já calculadas. */
  done: number;
  /** Direções no total. */
  total: number;
}

type LoopEvent =
  | ({ type: 'progress' } & Progress)
  | { type: 'result'; loops: Loop[] }
  | { type: 'error'; error: string; status?: number };

/**
 * Pede voltas ao servidor. A resposta chega em NDJSON (uma linha por evento),
 * para que `onProgress` possa ser chamado à medida que cada direção fica calculada.
 */
export async function fetchLoops(
  request: LoopRequest,
  { signal, onProgress }: { signal?: AbortSignal; onProgress?: (p: Progress) => void } = {},
): Promise<Loop[]> {
  const res = await fetch('/api/loops', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: `${NDJSON}, application/json` },
    body: JSON.stringify(request),
    signal,
  });

  // Erros de validação e de limite de pedidos chegam em JSON, antes do streaming.
  if (!res.ok || !res.headers.get('content-type')?.includes(NDJSON) || !res.body) {
    const data = (await res.json().catch(() => ({}))) as { loops?: Loop[]; error?: string };
    if (!res.ok || !data.loops) throw new Error(data.error ?? `O servidor respondeu com erro ${res.status}.`);
    return data.loops;
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buffer += value;
    const lines = buffer.split('\n');
    buffer = done ? '' : lines.pop()!;
    for (const line of lines) {
      if (!line.trim()) continue;
      const event = JSON.parse(line) as LoopEvent;
      if (event.type === 'progress') onProgress?.({ done: event.done, total: event.total });
      else if (event.type === 'result') return event.loops;
      else throw new Error(event.error);
    }
    if (done) break;
  }
  throw new Error('A ligação ao servidor terminou antes de chegarem as voltas. Tenta outra vez.');
}
