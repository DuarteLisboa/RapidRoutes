import { useId } from 'react';

interface Props<T extends string> {
  label: string;
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

/** Grupo de opções exclusivas. Usa radios nativos, para o teclado (Tab e setas) funcionar sem código extra. */
export function Segmented<T extends string>({ label, options, value, onChange }: Props<T>) {
  const id = useId();
  return (
    <section className="field">
      <span className="field-label" id={id}>{label}</span>
      <div className="segmented" role="radiogroup" aria-labelledby={id}>
        {options.map((o) => (
          <label key={o.id} className={value === o.id ? 'active' : ''}>
            <input type="radio" name={id} value={o.id} checked={value === o.id} onChange={() => onChange(o.id)} />
            {o.label}
          </label>
        ))}
      </div>
    </section>
  );
}
