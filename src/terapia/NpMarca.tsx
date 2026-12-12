import { useEffect, useId, useRef, useState } from 'react';
import { DEGRAUS } from './npClient';

/** "Neuro·Paladar": Neuro em letra limpa, Paladar em serifa itálica, o ponto damasco no meio. */
export const NpWordmark = ({ className = '' }: { className?: string }) => (
  <span className={`np-marca ${className}`} aria-label="NeuroPaladar">
    <b aria-hidden="true">Neuro</b>
    <span className="np-marca-pto" aria-hidden="true" />
    <i aria-hidden="true">Paladar</i>
  </span>
);

/**
 * O prato dividido em três, com o ponto damasco (o alimento novo) chegando em 7 degraus.
 * `animar=false` (modo calmo ou preferência do sistema) mostra o ponto já dentro do prato.
 */
export const NpPrato = ({ animar = true, legenda = true }: { animar?: boolean; legenda?: boolean }) => {
  const novo = useRef<SVGGElement>(null);
  const [passo, setPasso] = useState<number>(-1);
  const tid = useId();
  const inicio = 218; // distância do ponto até o lugar dele no prato

  useEffect(() => {
    const reduz = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const g = novo.current;
    if (!g) return;
    if (!animar || reduz) {
      g.style.transform = 'translateX(0px)';
      setPasso(6);
      return;
    }
    let vivo = true;
    const timers: number[] = [];
    const recomeca = () => {
      g.style.transition = 'none';
      g.style.transform = `translateX(${inicio}px)`;
      void g.getBoundingClientRect();
      g.style.transition = '';
      setPasso(-1);
    };
    const ciclo = (i: number) => {
      if (!vivo) return;
      if (i < 7) {
        g.style.transform = `translateX(${Math.round(inicio - (inicio / 7) * (i + 1))}px)`;
        setPasso(i);
        timers.push(window.setTimeout(() => ciclo(i + 1), 1250));
      } else {
        timers.push(window.setTimeout(() => { recomeca(); timers.push(window.setTimeout(() => ciclo(0), 1600)); }, 3200));
      }
    };
    recomeca();
    timers.push(window.setTimeout(() => ciclo(0), 1600));
    return () => { vivo = false; timers.forEach(clearTimeout); };
  }, [animar]);

  return (
    <figure className="np-prato-wrap">
      <svg className="np-prato" viewBox="0 0 520 420" role="img" aria-labelledby={tid}>
        <title id={tid}>Prato dividido em três partes; um ponto cor de damasco se aproxima em sete degraus até entrar no prato.</title>
        <g className="np-prato-flutua">
          <circle className="np-prato-fundo" cx="210" cy="210" r="170" />
          <circle className="np-prato-aro" cx="210" cy="210" r="170" />
          <line className="np-prato-div" x1="210" y1="66" x2="210" y2="354" />
          <line className="np-prato-div" x1="210" y1="210" x2="354" y2="210" />
          <g className="np-comida"><circle className="np-c-verde" cx="128" cy="168" r="34" /><circle className="np-c-verde" cx="150" cy="232" r="26" /><circle className="np-c-verde" cx="112" cy="252" r="18" /></g>
          <g className="np-comida"><ellipse className="np-c-grao" cx="280" cy="276" rx="44" ry="30" /></g>
          <g className="np-comida"><circle className="np-c-areia" cx="246" cy="300" r="12" /></g>
          <g className="np-comida"><circle className="np-c-alvo" cx="282" cy="150" r="22" /></g>
        </g>
        <g className="np-prato-trilha" aria-hidden="true">
          {[314, 345, 376, 407, 438, 469].map((x) => <circle key={x} cx={x} cy="150" r="3" />)}
        </g>
        <g ref={novo} className="np-prato-novo"><circle cx="282" cy="150" r="14" /></g>
      </svg>
      {legenda && (
        <figcaption className="np-prato-legenda" aria-live="polite">
          <span className="np-pto" aria-hidden="true" />
          {passo < 0
            ? <span>O alimento novo chega <b>um degrau por vez</b></span>
            : <span>Degrau <b>{passo + 1} de 7</b> · {DEGRAUS[passo].nome}</span>}
        </figcaption>
      )}
    </figure>
  );
};
