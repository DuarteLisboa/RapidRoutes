import type { RequestHandler } from 'express';

export interface RateLimitOptions {
  /** Janela de tempo, em milissegundos. */
  windowMs: number;
  /** Pedidos permitidos por IP dentro da janela. */
  max: number;
  now?: () => number;
}

/**
 * Limite simples de pedidos por IP, em memória (janela deslizante).
 * Protege o servidor de routing (ex.: o BRouter público) de abusos: cada pedido de voltas
 * gera até ~18 pedidos de routing.
 */
export function rateLimit({ windowMs, max, now = () => Date.now() }: RateLimitOptions): RequestHandler {
  const hits = new Map<string, number[]>();

  const sweep = setInterval(() => {
    const cutoff = now() - windowMs;
    for (const [key, times] of hits) {
      if (times.every((t) => t <= cutoff)) hits.delete(key);
    }
  }, windowMs);
  sweep.unref();

  return (req, res, next) => {
    const key = req.ip ?? 'desconhecido';
    const current = now();
    const recent = (hits.get(key) ?? []).filter((t) => t > current - windowMs);

    if (recent.length >= max) {
      const retryAfterS = Math.ceil((recent[0]! + windowMs - current) / 1000);
      res.setHeader('Retry-After', String(retryAfterS));
      res.status(429).json({ error: `Demasiados pedidos. Tenta outra vez daqui a ${retryAfterS} s.` });
      hits.set(key, recent);
      return;
    }

    recent.push(current);
    hits.set(key, recent);
    next();
  };
}
