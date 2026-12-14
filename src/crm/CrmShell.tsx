// CRM da Sabrine Nutri · casca do sistema em /crm: menu lateral de vidro + barra de vidro no topo
// (mesmo padrão visual do CRM Solvenza: creme, azul-marinho, destaque cobre, Inter).
// Separado do NeuroPaladar (/app): mesmo login, outro sistema.
import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { contarNaoLidas, contarTarefasAtrasadas } from './crmClient';
import './crm-tema.css';
import './crm.css';

const I = ({ d }: { d: ReactNode }) => (
  <svg className="cx-ico" viewBox="0 0 24 24" aria-hidden="true">{d}</svg>
);
export const ICONES = {
  funil: <I d={<path d="M3 4h18l-7 8.5V19l-4 2v-8.5z" />} />,
  conversas: <I d={<><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z" /></>} />,
  leads: <I d={<><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /></>} />,
  contatos: <I d={<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.8.8 3 2.6 3.5 5.2" /></>} />,
  tarefas: <I d={<><rect x="3.5" y="3.5" width="17" height="17" rx="3" /><path d="M8 12l2.8 2.8L16.5 9" /></>} />,
  config: <I d={<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>} />,
  terapia: <I d={<><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z" /><path d="M4 19.5V21h16" /></>} />,
  sair: <I d={<><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5M21 12H9" /></>} />,
  menu: <I d={<path d="M4 6h16M4 12h16M4 18h16" />} />,
};

const ROTULOS: [RegExp, string][] = [
  [/^\/crm\/?$/, 'Funil'], [/^\/crm\/conversas/, 'Conversas'], [/^\/crm\/leads/, 'Leads'],
  [/^\/crm\/contatos\/./, 'Ficha do contato'], [/^\/crm\/contatos/, 'Contatos'], [/^\/crm\/tarefas/, 'Tarefas'],
  [/^\/crm\/config/, 'Configurações'],
];

const iniciais = (nome: string) =>
  nome.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '·';

const CrmShell = () => {
  const { user, perfil, loading, ehProfissional, ehAdmin, signOut } = useNpAuth();
  const loc = useLocation();
  const nav = useNavigate();
  const [aberto, setAberto] = useState(false);
  const [naoLidas, setNaoLidas] = useState(0);
  const [atrasadas, setAtrasadas] = useState(0);

  useEffect(() => {
    document.title = 'CRM · Sabrine Nutri';
    if (!document.getElementById('cx-fonte')) {
      const l = document.createElement('link');
      l.id = 'cx-fonte'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Cormorant+Garamond:wght@500;600;700&display=swap';
      document.head.appendChild(l);
    }
    document.documentElement.classList.add('cx-html');
    return () => document.documentElement.classList.remove('cx-html');
  }, []);
  useEffect(() => setAberto(false), [loc.pathname]);
  useEffect(() => {
    if (!user || !ehProfissional) return;
    const contar = () => {
      void contarNaoLidas().then(setNaoLidas);
      void contarTarefasAtrasadas(user.id).then(setAtrasadas);
    };
    contar();
    const t = setInterval(() => { if (!document.hidden) contar(); }, 30000);
    return () => clearInterval(t);
  }, [user, ehProfissional, loc.pathname]);

  if (loading) return <div className="crmx cx-carregando"><span className="cx-marca">Sabrine Nutri <b>CRM</b></span></div>;
  if (!user || !perfil || perfil.status !== 'ativo') return <Navigate to="/crm/entrar" replace state={{ de: loc.pathname }} />;
  if (!ehProfissional) {
    return (
      <div className="crmx cx-tela-login">
        <div className="cx-card cx-login-card">
          <h1>Sem acesso ao CRM</h1>
          <p className="cx-sub">O CRM é só para a equipe da clínica. Sua conta é do NeuroPaladar.</p>
          <Link className="cx-btn cheio" to="/app">Ir para o NeuroPaladar</Link>
        </div>
      </div>
    );
  }

  const itens = [
    { para: '/crm', rot: 'Funil', ico: ICONES.funil, fim: true },
    { para: '/crm/conversas', rot: 'Conversas', ico: ICONES.conversas, badge: naoLidas },
    { para: '/crm/leads', rot: 'Leads', ico: ICONES.leads },
    { para: '/crm/contatos', rot: 'Contatos', ico: ICONES.contatos },
    { para: '/crm/tarefas', rot: 'Tarefas', ico: ICONES.tarefas, badge: atrasadas, alerta: true },
  ];
  const rotulo = ROTULOS.find(([r]) => r.test(loc.pathname))?.[1] ?? '';
  const sair = async () => { await signOut(); nav('/crm/entrar', { replace: true }); };

  return (
    <div className={`crmx cx-shell ${aberto ? 'menu-aberto' : ''}`}>
      <div className="cx-fundo-menu" onClick={() => setAberto(false)} aria-hidden="true" />
      <aside className="cx-lateral" aria-label="Menu do CRM">
        <div className="cx-lateral-vidro">
          <Link to="/crm" className="cx-marca"><span className="cx-marca-pto" />Sabrine Nutri <b>CRM</b></Link>
          <nav className="cx-nav">
            <p className="cx-nav-secao">Atendimento</p>
            {itens.map((i) => (
              <NavLink key={i.para} to={i.para} end={i.fim} className={({ isActive }) => `cx-nav-item ${isActive ? 'ativo' : ''}`}>
                {i.ico}<span>{i.rot}</span>
                {!!i.badge && <em className={`cx-nav-badge ${i.alerta ? 'alerta' : ''}`}>{i.badge}</em>}
              </NavLink>
            ))}
            {ehAdmin && (
              <>
                <p className="cx-nav-secao">Administração</p>
                <NavLink to="/crm/config" className={({ isActive }) => `cx-nav-item ${isActive ? 'ativo' : ''}`}>{ICONES.config}<span>Configurações</span></NavLink>
              </>
            )}
            <p className="cx-nav-secao">Outros sistemas</p>
            <Link to="/app" className="cx-nav-item">{ICONES.terapia}<span>NeuroPaladar</span></Link>
          </nav>
          <div className="cx-lateral-pe">
            <span className="cx-avatar" aria-hidden="true">{iniciais(perfil.nome)}</span>
            <span className="cx-eu"><b>{perfil.nome}</b><small>{perfil.papel === 'admin' ? 'Administração' : 'Nutricionista'}</small></span>
            <button type="button" className="cx-icone-btn" onClick={() => void sair()} aria-label="Sair" title="Sair">{ICONES.sair}</button>
          </div>
        </div>
      </aside>
      <div className="cx-painel">
        <header className="cx-topo">
          <button type="button" className="cx-icone-btn cx-so-celular" onClick={() => setAberto(true)} aria-label="Abrir menu">{ICONES.menu}</button>
          <nav className="cx-caminho" aria-label="Você está em">
            <Link to="/crm">CRM</Link>{rotulo && <><span aria-hidden="true">/</span><b>{rotulo}</b></>}
          </nav>
        </header>
        <main className="cx-conteudo">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default CrmShell;
