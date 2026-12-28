// CRM da Sabrine Nutri · casca do sistema em /crm. Mesmo menu e mesmos ícones (lucide) do CRM Solvenza:
// "Geral" (Dashboard, Pipelines, Contatos, Conversas, WhatsApp Meta, Instagram Chat) e "Admin"
// (Meta Ads, Google Ads, Configurações). Menu lateral de vidro + barra de vidro no topo.
// Separado do NeuroPaladar (/app): mesmo login, outro sistema.
import { lazy, Suspense, useCallback, useEffect, useState, type ComponentType, type SVGProps } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  BadgeCheck, BarChart3, Bell, BookOpen, CalendarDays, ChevronRight, Columns3, Contact, Info, Instagram, LayoutDashboard,
  LogOut, Megaphone, Menu, MessageCircle, Settings, Smartphone, FlaskConical,
} from 'lucide-react';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { PAPEL_ROTULO } from '@/terapia/npClient';
import { carregarMinhasCaixas, naoLidasPorCanal, type Caixa } from './waPessoa';
import { contarNaoLidas } from './crmClient';
import { ChaveDemo, FaixaDemo } from './demo/BarraDemo';
import { demoLigado, telaDeAnuncio } from './demo/estado';
import { AparenciaProvider, useAparencia } from './tema/aparencia';
import './crm-temas.css';
import './crm-tema.css';
import './crm.css';

const CrmFicha = lazy(() => import('./CrmFicha'));

export type Icone = ComponentType<SVGProps<SVGSVGElement> & { size?: number | string }>;

/** Ícone do Google Ads em traço, no mesmo peso dos ícones do lucide (igual ao do CRM Solvenza). */
export const GoogleAdsIcon: Icone = (props) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" width={24} height={24} {...props}>
    <path d="M9.5 4.5 3.5 15" /><path d="M14.5 4.5 20.5 15" /><circle cx="5" cy="18" r="2.5" />
  </svg>
);

export type Filho = { titulo: string; url: string; icone: Icone; fim?: boolean };
export type Item = { titulo: string; icone: Icone; url?: string; fim?: boolean; filhos?: Filho[]; badge?: number };

const ROTULOS: [RegExp, string][] = [
  [/^\/crm\/?$/, 'Dashboard'], [/^\/crm\/pipelines/, 'Pipelines'], [/^\/crm\/contatos\/./, 'Ficha do contato'],
  [/^\/crm\/contatos/, 'Contatos'], [/^\/crm\/conversas/, 'Conversas'], [/^\/crm\/whatsapp-meta/, 'WhatsApp Meta'],
  [/^\/crm\/instagram/, 'Instagram Chat'], [/^\/crm\/meta-ads/, 'Meta Ads'], [/^\/crm\/google-ads/, 'Google Ads'],
  [/^\/crm\/tarefas/, 'Tarefas'], [/^\/crm\/agenda/, 'Agenda'], [/^\/crm\/whatsapp$/, 'Conexão do WhatsApp'], [/^\/crm\/simulador-ia/, 'Simulador da IA'], [/^\/crm\/config/, 'Configurações'], [/^\/crm\/perfil/, 'Meu perfil'],
];

const iniciais = (nome: string) =>
  nome.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '·';

export const ItemComFilhos = ({ item }: { item: Item }) => {
  const { pathname } = useLocation();
  const ativo = (item.filhos ?? []).some((f) => pathname === f.url || pathname.startsWith(`${f.url}/`));
  const [aberto, setAberto] = useState(ativo);
  useEffect(() => { if (ativo) setAberto(true); }, [ativo]);
  const I = item.icone;
  return (
    <div className={`cx-nav-grupo ${aberto ? 'aberto' : ''}`}>
      <button type="button" className={`cx-nav-item ${ativo ? 'ativo-pai' : ''}`} onClick={() => setAberto((v) => !v)} aria-expanded={aberto}>
        <I className="cx-ico" /><span>{item.titulo}</span>
        <ChevronRight className="cx-ico cx-seta" />
      </button>
      {aberto && (
        <div className="cx-nav-sub">
          {item.filhos!.map((f) => {
            const F = f.icone;
            return (
              <NavLink key={f.url} to={f.url} end={f.fim} className={({ isActive }) => `cx-nav-subitem ${isActive ? 'ativo' : ''}`}>
                <F className="cx-ico" /><span>{f.titulo}</span>
              </NavLink>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const Grupo = ({ rotulo, itens }: { rotulo: string; itens: Item[] }) => (
  <>
    <p className="cx-nav-secao">{rotulo}</p>
    {itens.map((i) => {
      if (i.filhos) return <ItemComFilhos key={i.titulo} item={i} />;
      const I = i.icone;
      return (
        <NavLink key={i.url} to={i.url!} end={i.fim} className={({ isActive }) => `cx-nav-item ${isActive ? 'ativo' : ''}`}>
          <I className="cx-ico" /><span>{i.titulo}</span>
          {!!i.badge && <em className="cx-nav-badge">{i.badge > 99 ? '99+' : i.badge}</em>}
        </NavLink>
      );
    })}
  </>
);

// Luminosidade (0–1) de uma cor CSS computada (mesma lógica das logos do CRM Solvenza).
const luz = (cor: string): number | null => {
  const c = cor.trim();
  const ok = c.match(/^oklch\(\s*([\d.]+)(%?)/i);
  if (ok) return ok[2] ? Number(ok[1]) / 100 : Number(ok[1]);
  const srgb = c.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/i);
  const rgb = c.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
  const v = srgb ? srgb.slice(1, 4).map(Number) : rgb ? rgb.slice(1, 4).map((x) => Number(x) / 255) : null;
  return v ? 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2] : null;
};
/** Logo da Sabrine no topo do menu: bege (original) na sidebar escura, verde-oliva na clara. */
export const LogoMarca = ({ para = '/crm', titulo = 'Ir para o Dashboard' }: { para?: string; titulo?: string }) => {
  const [clara, setClara] = useState(false);
  useEffect(() => {
    const ver = () => {
      const el = document.querySelector<HTMLElement>('[data-sidebar="sidebar"]');
      const bg = el ? getComputedStyle(el).backgroundColor : '';
      const L = luz(bg && !/^rgba\(0, 0, 0, 0\)|transparent/.test(bg) ? bg : getComputedStyle(document.documentElement).getPropertyValue('--sidebar'));
      if (L != null) setClara(L > 0.6);
    };
    ver();
    let t: ReturnType<typeof setTimeout> | undefined;
    const mo = new MutationObserver(() => { requestAnimationFrame(ver); clearTimeout(t); t = setTimeout(ver, 400); });
    mo.observe(document.documentElement, { attributes: true });
    return () => { mo.disconnect(); clearTimeout(t); };
  }, []);
  return (
    <Link to={para} className="cx-logo" title={titulo} aria-label="Sabrine Zambiazi Nutricionista — ir para o início">
      <img src={clara ? '/marca/sabrine-logo-oliva.png' : '/marca/sabrine-logo-bege.png'} alt="Sabrine Zambiazi Nutricionista" />
    </Link>
  );
};

export const Avatar = ({ nome }: { nome: string }) => {
  const { prefs } = useAparencia();
  return <span className="cx-avatar" aria-hidden="true">{prefs.avatar_url ? <img src={prefs.avatar_url} alt="" /> : iniciais(nome)}</span>;
};

/** Fontes do visual Solvenza (CRM e administração do NeuroPaladar). */
export const carregarFonteCx = () => {
  if (document.getElementById('cx-fonte')) return;
  const l = document.createElement('link');
  l.id = 'cx-fonte'; l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Inter+Tight:wght@400;500;600&family=Space+Grotesk:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&family=Cormorant+Garamond:wght@500;600;700&display=swap';
  document.head.appendChild(l);
};

const CrmShell = () => {
  const { user, perfil, loading, ehCrm, ehAtendente, ehAdmin, signOut } = useNpAuth();
  const loc = useLocation();
  const nav = useNavigate();
  const [aberto, setAberto] = useState(false);
  const [naoLidas, setNaoLidas] = useState(0);
  const [params, setParams] = useSearchParams();
  const fichaId = params.get('ficha');
  const fecharFicha = useCallback(() => setParams((p) => { const n = new URLSearchParams(p); n.delete('ficha'); return n; }, { replace: true }), [setParams]);
  // WhatsApp por pessoa: cada número da pessoa logada vira uma caixa de Conversas própria no menu
  const [caixas, setCaixas] = useState<Caixa[]>([]);
  const [naoLidasCaixa, setNaoLidasCaixa] = useState<Record<string, number>>({});

  useEffect(() => {
    document.title = 'CRM · Sabrine Nutri';
    carregarFonteCx();
  }, []);
  useEffect(() => {
    if (!document.getElementById('cx-fonte')) {
      const l = document.createElement('link');
      l.id = 'cx-fonte'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Inter+Tight:wght@400;500;600&family=Space+Grotesk:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&family=Cormorant+Garamond:wght@500;600;700&display=swap';
      document.head.appendChild(l);
    }
  }, []);
  useEffect(() => setAberto(false), [loc.pathname]);
  useEffect(() => {
    if (!user || !ehCrm) return;
    const contar = () => {
      void contarNaoLidas().then(setNaoLidas);
      void carregarMinhasCaixas(user.id).then(async (cx) => {
        setCaixas(cx);
        setNaoLidasCaixa(await naoLidasPorCanal(cx.map((c) => c.id)));
      });
    };
    contar();
    const t = setInterval(() => { if (!document.hidden) contar(); }, 30000);
    return () => clearInterval(t);
  }, [user, ehCrm, loc.pathname]);

  if (loading) return <div className="crmx cx-carregando"><span className="cx-marca">Sabrine Nutri <b>CRM</b></span></div>;
  if (!user || !perfil || perfil.status !== 'ativo') return <Navigate to="/crm/entrar" replace state={{ de: loc.pathname }} />;
  if (!ehCrm) {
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

  const geral: Item[] = [
    { titulo: 'Dashboard', url: '/crm', icone: LayoutDashboard, fim: true },
    { titulo: 'Pipelines', url: '/crm/pipelines', icone: Columns3 },
    { titulo: 'Contatos', url: '/crm/contatos', icone: Contact },
    // sem número próprio: a caixa geral; com números: uma caixa por número (+ "Todas" para a administração)
    ...(caixas.length === 0
      ? [{ titulo: 'Conversas', url: '/crm/conversas', icone: MessageCircle, badge: naoLidas, fim: true }]
      : [
          ...(ehAdmin ? [{ titulo: 'Conversas — Todas', url: '/crm/conversas', icone: MessageCircle, badge: naoLidas, fim: true }] : []),
          ...caixas.map((c) => ({ titulo: c.rotulo, url: `/crm/conversas/n/${c.id}`, icone: MessageCircle, badge: naoLidasCaixa[c.id] ?? 0 })),
        ]),
    // a mesma agenda da Gestão (mesmos dados), aberta DENTRO do CRM: ninguém troca de sistema para ver horário
    { titulo: 'Agenda', url: '/crm/agenda', icone: CalendarDays },
    // quem não é admin não entra em Configurações: aqui só reconecta o WhatsApp quando ele cai
    ...(ehAdmin ? [] : [{ titulo: 'Conexão do WhatsApp', url: '/crm/whatsapp', icone: Smartphone }]),
    { titulo: 'Simulador da IA', url: '/crm/simulador-ia', icone: FlaskConical },
    {
      titulo: 'WhatsApp Meta', icone: BadgeCheck, filhos: [
        { titulo: 'Conversas', url: '/crm/whatsapp-meta', icone: MessageCircle, fim: true },
        { titulo: 'Campanhas/Disparos', url: '/crm/whatsapp-meta/disparos', icone: Megaphone },
        { titulo: 'Configurações', url: '/crm/whatsapp-meta/config', icone: Settings },
      ],
    },
    {
      titulo: 'Instagram Chat', icone: Instagram, filhos: [
        { titulo: 'Conversas', url: '/crm/instagram', icone: MessageCircle, fim: true },
        { titulo: 'Notificações', url: '/crm/instagram/notificacoes', icone: Bell },
        { titulo: 'Painel', url: '/crm/instagram/painel', icone: BarChart3 },
        { titulo: 'Configurações', url: '/crm/instagram/config', icone: Settings },
        { titulo: 'Info', url: '/crm/instagram/info', icone: Info },
      ],
    },
  ];
  const adminItens: Item[] = [
    { titulo: 'Meta Ads', url: '/crm/meta-ads', icone: Megaphone },
    { titulo: 'Google Ads', url: '/crm/google-ads', icone: GoogleAdsIcon },
    { titulo: 'Configurações', url: '/crm/config', icone: Settings },
  ];
  const rotulo = ROTULOS.find(([r]) => r.test(loc.pathname))?.[1] ?? '';
  const sair = async () => { await signOut(); nav('/crm/entrar', { replace: true }); };

  return (
    <AparenciaProvider userId={user.id}>
    <div className={`crmx cx-shell ${aberto ? 'menu-aberto' : ''}`}>
      <div className="cx-fundo-menu" onClick={() => setAberto(false)} aria-hidden="true" />
      <aside className="cx-lateral" aria-label="Menu do CRM">
        <div className="cx-lateral-vidro" data-sidebar="sidebar">
          <LogoMarca />
          <nav className="cx-nav">
            <Grupo rotulo="Geral" itens={geral} />
            {ehAdmin && <Grupo rotulo="Admin" itens={adminItens} />}
            <p className="cx-nav-secao">Outros sistemas</p>
            {/* a atendente (recepção) usa a Agenda do próprio CRM, não a Gestão */}
            {!ehAtendente && <Link to="/gestao" className="cx-nav-item"><CalendarDays className="cx-ico" /><span>Gestão</span></Link>}
            {/* atendente (recepção) não vê a parte clínica */}
            {!ehAtendente && <Link to="/app" className="cx-nav-item"><BookOpen className="cx-ico" /><span>NeuroPaladar</span></Link>}
          </nav>
          <div className="cx-lateral-pe">
            <NavLink to="/crm/perfil" className={({ isActive }) => `cx-eu-link ${isActive ? 'ativo' : ''}`} title="Meu perfil">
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
            <Link to="/crm">CRM</Link>{rotulo && <><span aria-hidden="true">/</span><b>{rotulo}</b></>}
          </nav>
          {ehAdmin && telaDeAnuncio(loc.pathname) && <ChaveDemo />}
        </header>
        <main className="cx-conteudo">
          {demoLigado && (telaDeAnuncio(loc.pathname) || !!fichaId?.startsWith('demo-') || loc.pathname.includes('/demo-')) && <FaixaDemo />}
          <Outlet />
        </main>
      </div>
      {/* ficha lateral do contato: abre por cima de qualquer tela do CRM */}
      {fichaId && <Suspense fallback={null}><CrmFicha id={fichaId} aoFechar={fecharFicha} /></Suspense>}
    </div>
    </AparenciaProvider>
  );
};

export default CrmShell;
