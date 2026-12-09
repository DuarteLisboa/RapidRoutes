import type { Loop, LoopRequest } from './types';

export async function fetchLoops(request: LoopRequest, signal?: AbortSignal): Promise<Loop[]> {
  const res = await fetch('/api/loops', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  });
  const data = (await res.json().catch(() => ({}))) as { loops?: Loop[]; error?: string };
  if (!res.ok || !data.loops) {
    throw new Error(data.error ?? `O servidor respondeu com erro ${res.status}.`);
  }
  return data.loops;
}

