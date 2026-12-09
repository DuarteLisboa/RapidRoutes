/** Quanto da fase atual a barra pode avançar só com o tempo (o resto espera pelo servidor). */
const CREEP_SHARE = 0.85;
/** Constante de tempo do avanço dentro de uma fase, em ms. */
const CREEP_TAU_MS = 6_000;
/** Número de direções assumido antes de o servidor dizer o total. */
const DEFAULT_TOTAL = 6;

/**
 * Valor da barra de progresso (0–1).
 *
 * `done / total` é o progresso real (direções calculadas). Entre atualizações, a barra
 * avança devagar dentro da fase atual, sem a ultrapassar, para nunca parecer parada.
 * Como cada fase começa acima do máximo da anterior, a barra nunca anda para trás.
 */
export function progressValue(done: number, total: number, msSinceUpdate: number): number {
  const steps = total > 0 ? total : DEFAULT_TOTAL;
  if (done >= steps) return 1;
  const step = 1 / steps;
  const creep = step * CREEP_SHARE * (1 - Math.exp(-Math.max(0, msSinceUpdate) / CREEP_TAU_MS));
  return done * step + creep;
}
