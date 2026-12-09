import type { Loop, LoopRequest, StravaStatus } from './types';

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

export async function fetchStravaStatus(): Promise<StravaStatus> {
  const res = await fetch('/api/strava/status');
  if (!res.ok) return { configured: false, connected: false };
  return (await res.json()) as StravaStatus;
}

export const STRAVA_LOGIN_URL = '/api/strava/login';

export async function logoutStrava(): Promise<void> {
  await fetch('/api/strava/logout', { method: 'POST' });
}
