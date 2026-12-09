import { useEffect, useRef, useState } from 'react';
import { Privacy } from './Privacy';
import { Terms } from './Terms';

export type LegalRoute = 'termos' | 'privacidade';

const PAGES: Record<LegalRoute, { title: string; Component: () => React.JSX.Element }> = {
  termos: { title: 'Termos de Utilização', Component: Terms },
  privacidade: { title: 'Política de Privacidade', Component: Privacy },
};

const routeFromHash = (): LegalRoute | null => {
  const match = /^#\/(termos|privacidade)$/.exec(window.location.hash);
  return (match?.[1] as LegalRoute | undefined) ?? null;
};

/** Página legal aberta (via #/termos ou #/privacidade), ou null. */
export function useLegalRoute(): LegalRoute | null {
  const [route, setRoute] = useState(routeFromHash);
  useEffect(() => {
    const onChange = () => setRoute(routeFromHash());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

/** Fecha a página legal, voltando ao mapa sem perder as voltas geradas. */
export function closeLegal() {
  window.history.pushState(null, '', window.location.pathname + window.location.search);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

/** Página legal sobreposta ao mapa (o estado da app mantém-se por baixo). */
export function LegalPage({ route }: { route: LegalRoute }) {
  const { title, Component } = PAGES[route];
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.title = `${title} · RapidRoutes`;
    ref.current?.scrollTo(0, 0);
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeLegal();
    window.addEventListener('keydown', onKey);
    return () => {
      document.title = 'RapidRoutes · rotas para treinar';
      window.removeEventListener('keydown', onKey);
    };
  }, [title]);

  return (
    <div className="legal" role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1}>
      <article className="legal-content">
        <button className="link-button legal-back" onClick={closeLegal}>
          ← Voltar ao mapa
        </button>
        <Component />
        <nav className="legal-nav">
          <a href="#/termos" aria-current={route === 'termos' ? 'page' : undefined}>
            Termos de Utilização
          </a>
          <a href="#/privacidade" aria-current={route === 'privacidade' ? 'page' : undefined}>
            Política de Privacidade
          </a>
        </nav>
      </article>
    </div>
  );
}
