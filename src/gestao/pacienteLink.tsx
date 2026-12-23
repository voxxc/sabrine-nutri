// Ficha lateral do paciente: abre por cima de qualquer tela da Gestão com ?paciente=<id> (o voltar do navegador fecha).
// Quem desenha é o GesShell; a página inteira (/gestao/pacientes/:id) só pelo botão de expandir ou por link direto.
import { useCallback, useEffect, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

const comPaciente = (loc: { pathname: string; search: string }, id: string) => {
  const p = new URLSearchParams(loc.search);
  p.delete('ficha'); p.set('paciente', id);
  return `${loc.pathname}?${p}`;
};
export const useAbrirPaciente = () => {
  const nav = useNavigate(); const loc = useLocation();
  return useCallback((id: string) => nav(comPaciente(loc, id)), [nav, loc]);
};
export const LinkPaciente = ({ id, children, className, onClick }: { id: string; children: ReactNode; className?: string; onClick?: () => void }) => {
  const loc = useLocation();
  return <Link className={className} to={comPaciente(loc, id)} onClick={onClick}>{children}</Link>;
};

/** Avisa a lista de que algo mudou nesta ficha. */
export const avisarPaciente = (id: string) => window.dispatchEvent(new CustomEvent<string>('ges-paciente', { detail: id }));
export const usePacienteMudou = (f: (id: string) => void) => {
  useEffect(() => {
    const h = (e: Event) => f((e as CustomEvent<string>).detail);
    window.addEventListener('ges-paciente', h);
    return () => window.removeEventListener('ges-paciente', h);
  }, [f]);
};
