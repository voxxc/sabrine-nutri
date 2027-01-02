// Gestão · gaveta da ficha do paciente: desliza da direita por cima da tela, igual à ficha do lead no CRM.
import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import '@/crm/ficha.css';
import GesPaciente from './GesPaciente';
import { confirmar } from '@/lib/dialogo';

const GesFicha = ({ id, aoFechar }: { id: string; aoFechar: () => void }) => {
  const [saindo, setSaindo] = useState(false);
  const painel = useRef<HTMLDivElement>(null);
  const pendente = useRef(false); // texto escrito e ainda não salvo
  const fechar = useCallback(async () => {
    if (pendente.current && !await confirmar('Fechar a ficha e descartar o que ainda não foi salvo?', { ok: 'Descartar', nao: 'Continuar editando', perigo: true })) return;
    pendente.current = false; setSaindo(true); window.setTimeout(aoFechar, 190);
  }, [aoFechar]);
  useEffect(() => { setSaindo(false); painel.current?.querySelector('.fc-rolagem')?.scrollTo(0, 0); }, [id]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.cx-janela-fundo')) fechar(); };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [fechar]);
  useEffect(() => {
    const antes = document.body.style.overflow; const foco = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden'; painel.current?.focus();
    return () => { document.body.style.overflow = antes; foco?.focus?.(); };
  }, []);
  return (
    <div className={`fc-fundo${saindo ? ' saindo' : ''}`} onMouseDown={(e) => { if (e.target === e.currentTarget) fechar(); }}>
      <div className="fc-painel gp-gaveta" role="dialog" aria-modal="true" aria-label="Ficha do paciente" tabIndex={-1} ref={painel}>
        <button type="button" className="fc-x" onClick={fechar} aria-label="Fechar ficha"><X /></button>
        <div className="fc-rolagem"><GesPaciente key={id} gaveta={{ id, pendente }} /></div>
      </div>
    </div>
  );
};
export default GesFicha;
