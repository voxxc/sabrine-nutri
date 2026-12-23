// Ficha lateral do contato: abre por cima de qualquer tela do CRM com ?ficha=<id> (o voltar do navegador fecha).
// Quem desenha é o CrmShell; quem mostra contatos escuta "crm-contato" para atualizar na hora.
import { useCallback, useEffect, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { CrmContato } from './crmClient';

const comFicha = (loc: { pathname: string; search: string }, id: string) => {
  const p = new URLSearchParams(loc.search);
  p.delete('paciente'); p.set('ficha', id);
  return `${loc.pathname}?${p}`;
};

export const useAbrirFicha = () => {
  const nav = useNavigate();
  const loc = useLocation();
  return useCallback((id: string) => nav(comFicha(loc, id)), [nav, loc]);
};

export const LinkFicha = ({ id, children, className, onClick }: { id: string; children: ReactNode; className?: string; onClick?: (e: React.MouseEvent) => void }) => {
  const loc = useLocation();
  return <Link className={className} to={comFicha(loc, id)} onClick={onClick}>{children}</Link>;
};

type Mudanca = { id: string; contato: CrmContato | null }; // null = apagado
export const avisarContato = (m: Mudanca) => window.dispatchEvent(new CustomEvent<Mudanca>('crm-contato', { detail: m }));
export const useContatoMudou = (f: (m: Mudanca) => void) => {
  useEffect(() => {
    const h = (e: Event) => f((e as CustomEvent<Mudanca>).detail);
    window.addEventListener('crm-contato', h);
    return () => window.removeEventListener('crm-contato', h);
  }, [f]);
};
