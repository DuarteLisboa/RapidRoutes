import { useEffect, useState } from 'react';
import type { Progress } from '../api';
import { progressValue } from '../lib/progress';

interface Props {
  loading: boolean;
  /** Progresso real enviado pelo servidor (null até chegar o primeiro evento). */
  progress: Progress | null;
  disabled: boolean;
  hasLoops: boolean;
  onClick: () => void;
}

/** Botão "Gerar voltas" que, enquanto calcula, se enche como uma barra de progresso. */
export function GenerateButton({ loading, progress, disabled, hasLoops, onClick }: Props) {
  const [updatedAt, setUpdatedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());

  // Cada evento do servidor marca o início de uma nova fase.
  useEffect(() => {
    const t = Date.now();
    setUpdatedAt(t);
    setNow(t);
  }, [progress?.done, loading]);

  // Enquanto calcula, atualiza a barra algumas vezes por segundo.
  useEffect(() => {
    if (!loading) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [loading]);

  const done = progress?.done ?? 0;
  const total = progress?.total ?? 0;
  const value = progressValue(done, total, now - updatedAt);
  const percent = Math.round(value * 100);
  const finishing = total > 0 && done >= total;

  let label = hasLoops ? 'Gerar outras voltas' : 'Gerar voltas';
  if (loading) label = finishing ? 'A escolher as melhores…' : `A calcular voltas… ${percent}%`;

  return (
    <div className="generate">
      <button
        className={`primary generate-button ${loading ? 'is-loading' : ''}`}
        onClick={onClick}
        disabled={disabled || loading}
        aria-busy={loading}
      >
        {loading && <span className="generate-fill" style={{ width: `${percent}%` }} aria-hidden="true" />}
        <span className="generate-label">{label}</span>
      </button>
      {loading && (
        <p className="hint" role="status" aria-live="polite">
          {total > 0 && !finishing
            ? `${done} de ${total} direções calculadas. Cada volta é ajustada até acertar na distância.`
            : 'Cada volta é ajustada até acertar na distância.'}
        </p>
      )}
    </div>
  );
}
