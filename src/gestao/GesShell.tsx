// Gestão da clínica (/gestao): o consultório digital da Sabrine. Mesmo login e mesmo menu de vidro do CRM.
// Fase 1: Agenda, Pacientes e Configurações (tipos de consulta, horários de atendimento, bloqueios).
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { BookOpen, CalendarDays, Handshake, LogOut, Menu, Settings, Users } from 'lucide-react';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { PAPEL_ROTULO } from '@/terapia/npClient';
import { Avatar, carregarFonteCx, Grupo, LogoMarca, type Item } from '@/crm/CrmShell';
import { AparenciaProvider } from '@/crm/tema/aparencia';
import '@/crm/crm-temas.css';
import '@/crm/crm-tema.css';
import '@/crm/crm.css';
import './gestao.css';

const CrmFicha = lazy(() => import('@/crm/CrmFicha'));
const GesFicha = lazy(() => import('./GesFicha'));

const ROTULOS: [RegExp, string][] = [
  [/^\/gestao\/?$/, 'Agenda'], [/^\/gestao\/pacientes/, 'Pacientes'], [/^\/gestao\/config/, 'Configurações'],
];

const GesShell = () => {
  const { user, perfil, loading, ehCrm, ehAtendente, ehAdmin, signOut } = useNpAuth();
  const loc = useLocation();
  const nav = useNavigate();
  const [aberto, setAberto] = useState(false);
  const [params, setParams] = useSearchParams();
  const fichaId = params.get('ficha'); const pacienteId = params.get('paciente');
  const fecharFicha = useCallback(() => setParams((p) => { const n = new URLSearchParams(p); n.delete('ficha'); n.delete('paciente'); return n; }, { replace: true }), [setParams]);
  useEffect(() => { document.title = 'Gestão · Sabrine Nutri'; carregarFonteCx(); }, []);
  useEffect(() => setAberto(false), [loc.pathname]);

  if (loading) return <div className="crmx cx-carregando"><span className="cx-marca">Sabrine Nutri <b>Gestão</b></span></div>;
  if (!user || !perfil || perfil.status !== 'ativo') return <Navigate to="/crm/entrar" replace state={{ de: loc.pathname }} />;
  if (!ehCrm) return <Navigate to="/app" replace />;
  // atendente (recepção) usa a Gestão só para a Agenda: nada de Pacientes nem parte clínica
  if (ehAtendente && loc.pathname.startsWith('/gestao/pacientes')) return <Navigate to="/gestao" replace />;

  const geral: Item[] = [
    { titulo: 'Agenda', url: '/gestao', icone: CalendarDays, fim: true },
    ...(ehAtendente ? [] : [{ titulo: 'Pacientes', url: '/gestao/pacientes', icone: Users }]),
  ];
  const admin: Item[] = [{ titulo: 'Configurações', url: '/gestao/config', icone: Settings }];
  const rotulo = ROTULOS.find(([r]) => r.test(loc.pathname))?.[1] ?? '';
  const sair = async () => { await signOut(); nav('/crm/entrar', { replace: true }); };

  return (
    <AparenciaProvider userId={user.id}>
      <div className={`crmx cx-shell ges ${aberto ? 'menu-aberto' : ''}`}>
        <div className="cx-fundo-menu" onClick={() => setAberto(false)} aria-hidden="true" />
        <aside className="cx-lateral" aria-label="Menu da Gestão">
          <div className="cx-lateral-vidro" data-sidebar="sidebar">
            <LogoMarca para="/gestao" titulo="Ir para a agenda" />
            <nav className="cx-nav">
              <Grupo rotulo="Geral" itens={geral} />
              {ehAdmin && <Grupo rotulo="Admin" itens={admin} />}
              <p className="cx-nav-secao">Outros sistemas</p>
              <Link to="/crm" className="cx-nav-item"><Handshake className="cx-ico" /><span>CRM</span></Link>
              {!ehAtendente && <Link to="/app" className="cx-nav-item"><BookOpen className="cx-ico" /><span>NeuroPaladar</span></Link>}
            </nav>
            <div className="cx-lateral-pe">
              <NavLink to="/crm/perfil" className="cx-eu-link" title="Meu perfil">
                <Avatar nome={perfil.nome} />
                <span className="cx-eu"><b>{perfil.nome}</b><small>{PAPEL_ROTULO[perfil.papel] ?? perfil.papel}</small></span>
              </NavLink>
              <button type="button" className="cx-icone-btn" onClick={() => void sair()} aria-label="Sair" title="Sair"><LogOut className="cx-ico" /></button>
            </div>
          </div>
        </aside>
        <div className="cx-painel">
          <header className="cx-topo">
            <button type="button" className="cx-icone-btn cx-so-celular" onClick={() => setAberto(true)} aria-label="Abrir menu"><Menu className="cx-ico" /></button>
            <nav className="cx-caminho" aria-label="Você está em">
              <Link to="/gestao">Gestão</Link>{rotulo && <><span aria-hidden="true">/</span><b>{rotulo}</b></>}
            </nav>
          </header>
          <main className="cx-conteudo">
            <Outlet />
          </main>
        </div>
        {/* fichas em gaveta, por cima de qualquer tela da Gestão: paciente (só quem atende) ou contato do CRM */}
        <Suspense fallback={null}>
          {pacienteId && !ehAtendente ? <GesFicha id={pacienteId} aoFechar={fecharFicha} /> : fichaId ? <CrmFicha id={fichaId} aoFechar={fecharFicha} /> : null}
        </Suspense>
      </div>
    </AparenciaProvider>
  );
};

export default GesShell;
