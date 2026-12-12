import { useEffect, useRef, type ReactNode } from 'react';
import { carregarFontes } from './npClient';
import './neuropaladar.css';
import './neuropaladar-app.css';

/**
 * Casca de toda página do NeuroPaladar: escopo .np, fontes, e o "revelar ao rolar"
 * (.np-rev ganha .np-in quando entra na tela). `calmo` desliga todas as animações.
 */
export const NpPagina = ({ children, calmo = false, className = '' }: { children: ReactNode; calmo?: boolean; className?: string }) => {
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    carregarFontes();
    document.title = 'NeuroPaladar · Terapia alimentar infantil';
  }, []);

  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const alvos = () => Array.from(el.querySelectorAll<HTMLElement>('.np-rev:not(.np-in)'));
    if (!('IntersectionObserver' in window) || calmo) {
      alvos().forEach((a) => a.classList.add('np-in'));
      return;
    }
    const io = new IntersectionObserver(
      (entradas) => entradas.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('np-in');
          io.unobserve(e.target);
        }
      }),
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );
    const observar = () => alvos().forEach((a) => io.observe(a));
    observar();
    // conteúdo que chega depois (listas carregadas do banco) também entra
    const mo = new MutationObserver(observar);
    mo.observe(el, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); };
  }, [calmo]);

  return (
    <div ref={raiz} className={`np np-js ${calmo ? 'np-calmo' : ''} ${className}`}>
      {children}
    </div>
  );
};

export const NpCarregando = () => (
  <NpPagina>
    <div className="np-carregando" role="status" aria-label="Carregando">
      <span className="np-marca"><b>Neuro</b><span className="np-marca-pto" /><i>Paladar</i></span>
    </div>
  </NpPagina>
);
