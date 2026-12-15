// NeuroPaladar · visão de quem administra (admin, equipe, nutricionista): o mesmo menu lateral de vidro
// do CRM (visual Solvenza), com as seções do NeuroPaladar e as Configurações. A família continua
// com a tela de botões no meio (NpShell). O conteúdo das páginas segue o visual do NeuroPaladar.
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarDays, ChefHat, CirclePlay, ClipboardList, Handshake, House, LibraryBig, Lightbulb, LogOut, Menu, Send, Settings,
  Users, UtensilsCrossed,
} from 'lucide-react';
import { Avatar, carregarFonteCx, Grupo, LogoMarca, type Item } from '@/crm/CrmShell';
import { AparenciaProvider } from '@/crm/tema/aparencia';
import { NpPagina } from './NpPagina';
import { NpVerComoBotao } from './NpVerComo';
import { useNpAuth } from './NpAuthContext';
import type { NpShellCtx } from './NpShell';
import '@/crm/crm-temas.css';
import '@/crm/crm-tema.css';
import '@/crm/crm.css';

const ROTULOS: [RegExp, string][] = [
  [/^\/app\/?$/, 'Início'], [/^\/app\/pacientes\/./, 'Criança'], [/^\/app\/pacientes/, 'Planejamento individualizado'],
  [/^\/app\/envio/, 'Envio de conteúdos'], [/^\/app\/estrategias/, 'Estratégias'], [/^\/app\/receitas/, 'Receitas'],
  [/^\/app\/videos/, 'Vídeos'], [/^\/app\/mesa/, 'Organização à mesa'], [/^\/app\/biblioteca\/./, 'Conteúdo'],
  [/^\/app\/biblioteca/, 'Gerenciamento de conteúdo'], [/^\/app\/profissionais/, 'Profissionais'], [/^\/app\/config/, 'Configurações'],
];

const NpAdminShell = () => {
  const { user, perfil, ehAdmin, ehEquipe, ehProfissional, signOut } = useNpAuth();
  const loc = useLocation();
  const nav = useNavigate();
  const [aberto, setAberto] = useState(false);
  useEffect(() => { carregarFonteCx(); }, []);
  useEffect(() => setAberto(false), [loc.pathname]);
  if (!user || !perfil) return null;

  const geral: Item[] = [{ titulo: 'Início', url: '/app', icone: House, fim: true }];
  if (ehProfissional) {
    geral.push({ titulo: 'Planejamento individualizado', url: '/app/pacientes', icone: ClipboardList });
    geral.push({ titulo: 'Envio de conteúdos', url: '/app/envio', icone: Send });
  }
  const bibliotecas: Item[] = [
    { titulo: 'Estratégias', url: '/app/estrategias', icone: Lightbulb },
    { titulo: 'Receitas', url: '/app/receitas', icone: ChefHat },
    { titulo: 'Vídeos', url: '/app/videos', icone: CirclePlay },
    { titulo: 'Organização à mesa', url: '/app/mesa', icone: UtensilsCrossed },
  ];
  const admin: Item[] = [];
  if (ehEquipe) admin.push({ titulo: 'Gerenciamento de conteúdo', url: '/app/biblioteca', icone: LibraryBig });
  if (ehAdmin) admin.push({ titulo: 'Profissionais', url: '/app/profissionais', icone: Users });
  if (ehEquipe) admin.push({ titulo: 'Configurações', url: '/app/config', icone: Settings });

  const rotulo = ROTULOS.find(([r]) => r.test(loc.pathname))?.[1] ?? '';
  const ehConfig = loc.pathname.startsWith('/app/config');
  const sair = async () => { await signOut(); nav('/', { replace: true }); };
  const ctx: NpShellCtx = { calmo: false };

  return (
    <AparenciaProvider userId={user.id}>
      <div className={`crmx cx-shell np-admin ${aberto ? 'menu-aberto' : ''}`}>
        <div className="cx-fundo-menu" onClick={() => setAberto(false)} aria-hidden="true" />
        <aside className="cx-lateral" aria-label="Menu do NeuroPaladar">
          <div className="cx-lateral-vidro" data-sidebar="sidebar">
            <LogoMarca para="/app" titulo="Ir para o início do NeuroPaladar" />
            <nav className="cx-nav">
              <Grupo rotulo="Geral" itens={geral} />
              <Grupo rotulo="Bibliotecas" itens={bibliotecas} />
              {admin.length > 0 && <Grupo rotulo="Admin" itens={admin} />}
              {ehProfissional && (
                <>
                  <p className="cx-nav-secao">Outros sistemas</p>
                  <Link to="/crm" className="cx-nav-item"><Handshake className="cx-ico" /><span>CRM</span></Link>
                  <Link to="/gestao" className="cx-nav-item"><CalendarDays className="cx-ico" /><span>Gestão</span></Link>
                </>
              )}
            </nav>
            <div className="cx-lateral-pe">
              <NavLink to={ehProfissional ? '/crm/perfil' : '/app'} className="cx-eu-link" title="Meu perfil">
                <Avatar nome={perfil.nome} />
                <span className="cx-eu"><b>{perfil.nome}</b><small>{perfil.papel === 'admin' ? 'Administração' : perfil.papel === 'equipe' ? 'Equipe' : 'Nutricionista'}</small></span>
              </NavLink>
              <button type="button" className="cx-icone-btn" onClick={() => void sair()} aria-label="Sair" title="Sair"><LogOut className="cx-ico" /></button>
            </div>
          </div>
        </aside>
        <div className="cx-painel">
          <header className="cx-topo">
            <button type="button" className="cx-icone-btn cx-so-celular" onClick={() => setAberto(true)} aria-label="Abrir menu"><Menu className="cx-ico" /></button>
            <nav className="cx-caminho" aria-label="Você está em">
              <Link to="/app">NeuroPaladar</Link>{rotulo && <><span aria-hidden="true">/</span><b>{rotulo}</b></>}
            </nav>
            {ehAdmin && <span className="np-ver-como-lugar"><NpVerComoBotao /></span>}
          </header>
          <main className="cx-conteudo">
            {ehConfig ? <Outlet context={ctx} /> : (
              <NpPagina className="np-dentro-admin">
                <Outlet context={ctx} />
              </NpPagina>
            )}
          </main>
        </div>
      </div>
    </AparenciaProvider>
  );
};

export default NpAdminShell;
