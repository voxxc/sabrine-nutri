// CRM · Meta Ads no modelo do CRM Solvenza: abas Visão geral, Campanhas, Criativos, Públicos,
// Análise IA, Leads e GTM, com os filtros COMPARTILHADOS no topo (conta · período · campanha).
// Os dados vêm da função meta-ads (cache de 15 min no servidor + memória aqui: trocar de aba é imediato).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  Activity, AlertTriangle, BarChart3, CalendarCheck, CheckCircle2, Clock, DollarSign, Eye, Loader2, Megaphone,
  MousePointerClick, Percent, RefreshCw, Sparkles, Target, Trash2, TrendingUp, Trophy, Users2, Zap,
} from 'lucide-react';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { CrmCabecalho } from './CrmUi';
import { chamarFuncao, crm } from './crmClient';
import { trocarDemo } from './demo/estado';
import './meta-ads.css';
import { confirmar } from '@/lib/dialogo';

// ------------------------------------------------------------------ formatos
export const brl = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
export const int = (v: number | null | undefined) => Math.round(v ?? 0).toLocaleString('pt-BR');
export const pct = (v: number | null | undefined) => `${(v ?? 0).toFixed(2).replace('.', ',')}%`;
export const PERIODOS = [
  { id: 'today', rot: 'Hoje' }, { id: 'last_7d', rot: 'Últimos 7 dias' }, { id: 'last_30d', rot: 'Últimos 30 dias' },
  { id: 'last_90d', rot: 'Últimos 90 dias' }, { id: 'this_month', rot: 'Este mês' }, { id: 'last_month', rot: 'Mês passado' },
];
export const rotuloPeriodo = (p: string | null) => {
  if (!p) return '';
  if (p.startsWith('custom:')) { const [, a, b] = p.split(':'); return `${a.split('-').reverse().join('/')} a ${b.split('-').reverse().join('/')}`; }
  return PERIODOS.find((x) => x.id === p)?.rot ?? p;
};

// ------------------------------------------------------------------ dados (memória + função)
const memoria = new Map<string, { em: number; dado: unknown }>();
const ouvintesAviso = new Set<(t: string) => void>();

/** Chama a função meta-ads guardando a resposta: volta a aba e o número aparece na hora, depois atualiza. */
export function useMeta<T>(action: string, params: Record<string, unknown> | null) {
  const chave = params ? `${action}|${JSON.stringify(params)}` : '';
  const guardado = chave ? (memoria.get(chave)?.dado as T | undefined) : undefined;
  const [dado, setDado] = useState<T | undefined>(guardado);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const atual = useRef(chave);
  const buscar = useCallback(async (forcar = false) => {
    if (!chave || !params) return;
    atual.current = chave;
    const m = memoria.get(chave);
    if (m) setDado(m.dado as T); else setDado(undefined);
    if (m && !forcar && Date.now() - m.em < 5 * 60_000) { setErro(''); return; }
    setCarregando(true);
    const r = await chamarFuncao<T & { warning?: string }>('meta-ads', { action, ...params, ...(forcar ? { forcar: true } : {}) });
    if (atual.current !== chave) return;
    setCarregando(false);
    if (r.error) { setErro(r.error); return; }
    setErro('');
    memoria.set(chave, { em: Date.now(), dado: r.data });
    setDado(r.data as T);
    const aviso = (r.data as { warning?: string } | undefined)?.warning;
    if (aviso) ouvintesAviso.forEach((f) => f(aviso));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);
  useEffect(() => { void buscar(); }, [buscar]);
  return { dado, erro, carregando: carregando && dado === undefined, atualizando: carregando, recarregar: () => buscar(true) };
}

// ------------------------------------------------------------------ filtros compartilhados
export type Conexao = { id: string; nome: string; ad_account_id: string | null; status: string; ultimo_erro: string | null; tem_token: boolean };
export type Campanha = {
  id: string; nome: string; status: string; objetivo: string | null; orcamento_dia: number | null;
  spend: number; impressions: number; reach: number; clicks: number; ctr: number; cpc: number; cpm: number; frequency: number;
  leads: number; cpl: number | null; leads_crm: number; consultas: number;
};
type Ctx = {
  conexao: string; setConexao: (v: string) => void;
  periodo: string; setPeriodo: (v: string) => void;
  campanha: string; setCampanha: (v: string) => void;
  conexoes: Conexao[] | null; usaveis: Conexao[];
  campanhas: Campanha[]; campanhasErro: string; campanhasCarregando: boolean; recarregarCampanhas: () => void;
  params: { conexao_id: string; periodo: string; campanha: string } | null;
};
const FiltrosCtx = createContext<Ctx | null>(null);
/** Fora do Meta Ads devolve null (a aba Leads também é usada sozinha). */
export const useFiltrosOpcional = () => useContext(FiltrosCtx);
/** Janela do período em horário local: [desde, ate). */
export const janelaDoPeriodo = (p: string): [Date, Date | null] => {
  const h = new Date(); h.setHours(0, 0, 0, 0);
  const d = (n: number) => new Date(h.getTime() - n * 86_400_000);
  if (p.startsWith('custom:')) { const [, a, b] = p.split(':'); const fim = new Date(`${b}T00:00:00`); fim.setDate(fim.getDate() + 1); return [new Date(`${a}T00:00:00`), fim]; }
  if (p === 'today') return [h, null];
  if (p === 'last_7d') return [d(7), h];
  if (p === 'last_90d') return [d(90), h];
  if (p === 'this_month') return [new Date(h.getFullYear(), h.getMonth(), 1), null];
  if (p === 'last_month') return [new Date(h.getFullYear(), h.getMonth() - 1, 1), new Date(h.getFullYear(), h.getMonth(), 1)];
  return [d(30), h];
};
export const useFiltros = () => { const c = useContext(FiltrosCtx); if (!c) throw new Error('fora do Meta Ads'); return c; };

const ler = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const gravar = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sem storage */ } };

const FiltrosProvider = ({ children }: { children: ReactNode }) => {
  const [conexao, setC] = useState(() => ler('np.metaads.conexao', ''));
  const [periodo, setP] = useState(() => ler('np.metaads.periodo', 'last_30d'));
  const [campanha, setK] = useState(() => ler('np.metaads.campanha', 'todas'));
  const setConexao = (v: string) => { setC(v); gravar('np.metaads.conexao', v); setCampanha('todas'); };
  const setPeriodo = (v: string) => { setP(v); gravar('np.metaads.periodo', v); };
  const setCampanha = (v: string) => { setK(v); gravar('np.metaads.campanha', v); };
  const cx = useMeta<{ conexoes: Conexao[] }>('conexoes', {});
  const conexoes = cx.dado?.conexoes ?? (cx.erro ? [] : null);
  const usaveis = useMemo(() => (conexoes ?? []).filter((c) => c.ad_account_id && c.tem_token), [conexoes]);
  useEffect(() => {
    if (usaveis.length && !usaveis.some((c) => c.id === conexao)) setC(usaveis[0].id);
  }, [usaveis, conexao]);
  const ok = usaveis.some((c) => c.id === conexao);
  const cp = useMeta<{ campanhas: Campanha[] }>('campanhas', ok ? { conexao_id: conexao, periodo } : null);
  const campanhas = cp.dado?.campanhas ?? [];
  // a campanha escolhida sumiu da lista (trocou de conta) → volta para Todas
  useEffect(() => {
    if (campanha !== 'todas' && cp.dado && !campanhas.some((c) => c.id === campanha)) setCampanha('todas');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cp.dado]);
  const params = ok ? { conexao_id: conexao, periodo, campanha } : null;
  return (
    <FiltrosCtx.Provider value={{
      conexao, setConexao, periodo, setPeriodo, campanha, setCampanha, conexoes, usaveis,
      campanhas, campanhasErro: cp.erro, campanhasCarregando: cp.carregando, recarregarCampanhas: () => void cp.recarregar(), params,
    }}>
      {children}
    </FiltrosCtx.Provider>
  );
};

const BarraFiltros = () => {
  const { conexao, setConexao, periodo, setPeriodo, campanha, setCampanha, usaveis, campanhas } = useFiltros();
  const hoje = new Date().toISOString().slice(0, 10);
  const pers = periodo.startsWith('custom:');
  const [, de = '', ate = ''] = pers ? periodo.split(':') : [];
  // só campanhas que gastaram no período ou estão no ar (as antigas e paradas não poluem a lista)
  const visiveis = campanhas.filter((c) => c.spend > 0 || c.status === 'ACTIVE' || c.id === campanha);
  return (
    <div className="ma-filtros">
      {usaveis.length > 1 && (
        <select className="cx-input" value={conexao} onChange={(e) => setConexao(e.target.value)} aria-label="Conta de anúncios">
          {usaveis.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
      )}
      <select className="cx-input" value={pers ? 'custom' : periodo} aria-label="Período"
        onChange={(e) => setPeriodo(e.target.value === 'custom' ? `custom:${new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10)}:${hoje}` : e.target.value)}>
        {PERIODOS.map((p) => <option key={p.id} value={p.id}>{p.rot}</option>)}
        <option value="custom">Personalizado</option>
      </select>
      {pers && (
        <span className="ma-datas">
          <input className="cx-input" type="date" value={de} max={ate || hoje} onChange={(e) => e.target.value && setPeriodo(`custom:${e.target.value}:${ate || hoje}`)} aria-label="Data inicial" />
          <span>até</span>
          <input className="cx-input" type="date" value={ate} min={de} max={hoje} onChange={(e) => e.target.value && setPeriodo(`custom:${de || e.target.value}:${e.target.value}`)} aria-label="Data final" />
        </span>
      )}
      <select className="cx-input ma-camp" value={campanha} onChange={(e) => setCampanha(e.target.value)} aria-label="Campanha">
        <option value="todas">Todas as campanhas</option>
        {visiveis.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
      </select>
    </div>
  );
};

const AvisoMeta = () => {
  const [aviso, setAviso] = useState<{ t: string; em: number } | null>(null);
  useEffect(() => {
    const f = (t: string) => setAviso({ t, em: Date.now() });
    ouvintesAviso.add(f);
    const id = setInterval(() => setAviso((a) => (a && Date.now() - a.em > 10 * 60_000 ? null : a)), 30_000);
    return () => { ouvintesAviso.delete(f); clearInterval(id); };
  }, []);
  return aviso ? <p className="ma-aviso"><AlertTriangle aria-hidden="true" /> {aviso.t}</p> : null;
};

const ABAS = [
  { to: '/crm/meta-ads', rot: 'Visão geral', fim: true }, { to: '/crm/meta-ads/campanhas', rot: 'Campanhas' },
  { to: '/crm/meta-ads/criativos', rot: 'Criativos' }, { to: '/crm/meta-ads/publicos', rot: 'Públicos' },
  { to: '/crm/meta-ads/analise', rot: 'Análise IA' }, { to: '/crm/meta-ads/leads', rot: 'Leads' }, { to: '/crm/meta-ads/gtm', rot: 'GTM' },
];

export const CrmMetaAdsLayout = () => (
  <FiltrosProvider>
    <div className="ma">
      <CrmCabecalho titulo="Meta Ads" enfase="" sub="Campanhas do Facebook e do Instagram: quanto custam, o que trazem e o que os leads viraram no CRM." />
      <div className="ma-topo">
        <nav className="cx-abas" aria-label="Seções do Meta Ads">
          {ABAS.map((a) => <NavLink key={a.to} to={a.to} end={a.fim} className={({ isActive }) => (isActive ? 'ativo' : '')}>{a.rot}</NavLink>)}
        </nav>
        <BarraFiltros />
      </div>
      <AvisoMeta />
      <Outlet />
    </div>
  </FiltrosProvider>
);

/** Estado comum: sem conta conectada / carregando / erro. Devolve null quando dá para mostrar a aba. */
export const useSemConta = () => {
  const { conexoes, usaveis } = useFiltros();
  const { ehAdmin } = useNpAuth();
  if (conexoes === null) return <Carregando texto="Carregando…" />;
  if (!usaveis.length) {
    return (
      <article className="cx-card ma-vazio">
        <Megaphone aria-hidden="true" />
        <h3>Nenhuma conta de anúncios conectada</h3>
        <p>A administração conecta em <Link to="/crm/config/integracoes">Configurações › Integrações</Link> › Conexões Meta, informando a conta de anúncios (act_…) e um token com a permissão <code>ads_read</code>.</p>
        {ehAdmin && <button type="button" className="cx-btn vazado" onClick={() => trocarDemo(true)}>Ver com dados de exemplo</button>}
      </article>
    );
  }
  return null;
};
export const Carregando = ({ texto = 'Buscando dados na Meta…' }: { texto?: string }) => <p className="ma-carregando"><Loader2 className="ma-gira" aria-hidden="true" /> {texto}</p>;
export const Erro = ({ texto }: { texto: string }) => <p className="cx-erro" role="alert">{texto}</p>;

// ------------------------------------------------------------------ peças visuais
export const Kpi = ({ icone: I, rot, valor, sub, dica }: { icone: typeof DollarSign; rot: string; valor: string; sub?: string; dica?: string }) => (
  <div className="ma-kpi" title={dica}>
    <span className="ma-kpi-rot"><I aria-hidden="true" /> {rot}</span>
    <b>{valor}</b>
    {sub && <small>{sub}</small>}
  </div>
);

/** Barras + linha em SVG (sem biblioteca). */
export const Grafico = ({ pontos, barra, linha, fmtBarra = int, fmtLinha = int, destaque }: {
  pontos: { rot: string; barra: number; linha?: number; titulo?: string }[];
  barra: string; linha?: string; fmtBarra?: (v: number) => string; fmtLinha?: (v: number) => string; destaque?: number | null;
}) => {
  const [foco, setFoco] = useState<number | null>(null);
  if (!pontos.length) return <p className="ma-sem">Sem dados no período.</p>;
  const W = 640, H = 220, base = 2, topo = 10;
  const maxB = Math.max(1, ...pontos.map((p) => p.barra));
  const maxL = Math.max(1, ...pontos.map((p) => p.linha ?? 0));
  const passo = W / pontos.length;
  const larg = Math.max(3, Math.min(26, passo * 0.62));
  const y = (v: number, m: number) => H - base - (v / m) * (H - base - topo);
  const caminho = linha ? pontos.map((p, i) => `${i ? 'L' : 'M'}${(i + 0.5) * passo},${y(p.linha ?? 0, maxL)}`).join(' ') : '';
  const cada = Math.ceil(pontos.length / 12);
  const f = foco != null ? pontos[foco] : null;
  return (
    <div className="ma-graf">
      <div className="ma-graf-leg">
        <span><i className="b" /> {barra}</span>{linha && <span><i className="l" /> {linha}</span>}
        {f && <span className="ma-graf-foco"><b>{f.titulo ?? f.rot}</b> · {barra}: {fmtBarra(f.barra)}{linha ? ` · ${linha}: ${fmtLinha(f.linha ?? 0)}` : ''}</span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${barra}${linha ? ` e ${linha}` : ''} no período`} onMouseLeave={() => setFoco(null)}>
        {[0.25, 0.5, 0.75, 1].map((t) => <line key={t} x1="0" x2={W} y1={y(maxB * t, maxB)} y2={y(maxB * t, maxB)} className="ma-graf-grade" />)}
        {pontos.map((p, i) => (
          <g key={i} onMouseEnter={() => setFoco(i)}>
            <rect x={i * passo} y={topo} width={passo} height={H - base - topo} fill="transparent" />
            <rect x={(i + 0.5) * passo - larg / 2} y={y(p.barra, maxB)} width={larg} height={Math.max(0, H - base - y(p.barra, maxB))} rx="2"
              className={`ma-graf-barra${destaque === i ? ' top' : ''}${foco === i ? ' foco' : ''}`} />
          </g>
        ))}
        {linha && <path d={caminho} className="ma-graf-linha" />}
        {linha && pontos.map((p, i) => <circle key={i} cx={(i + 0.5) * passo} cy={y(p.linha ?? 0, maxL)} r={foco === i ? 4 : 2.5} className="ma-graf-ponto" />)}
      </svg>
      <div className="ma-graf-eixos" aria-hidden="true">
        {pontos.map((p, i) => (i % cada === 0 ? <span key={i} style={{ left: `${((i + 0.5) / pontos.length) * 100}%` }}>{p.rot}</span> : null))}
      </div>
    </div>
  );
};

/** Markdown simples (títulos ###, listas, **negrito**) da análise da IA. */
export const TextoIa = ({ texto }: { texto: string }) => {
  const negrito = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith('**') && p.endsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p));
  const blocos: ReactNode[] = []; let lista: string[] = [];
  const fechar = () => { if (lista.length) { blocos.push(<ul key={blocos.length}>{lista.map((l, i) => <li key={i}>{negrito(l)}</li>)}</ul>); lista = []; } };
  for (const linhaBruta of texto.split('\n')) {
    const l = linhaBruta.trim();
    if (!l) { fechar(); continue; }
    const t = /^#{1,4}\s+(.*)$/.exec(l);
    if (t) { fechar(); blocos.push(<h4 key={blocos.length}>{negrito(t[1])}</h4>); continue; }
    const li = /^([-*•]|\d+[.)])\s+(.*)$/.exec(l);
    if (li) { lista.push(li[2]); continue; }
    fechar(); blocos.push(<p key={blocos.length}>{negrito(l)}</p>);
  }
  fechar();
  return <div className="ma-ia">{blocos}</div>;
};

// ------------------------------------------------------------------ Visão geral
type Visao = {
  totais: { spend: number; impressions: number; clicks: number; leads: number; cpl: number | null; ctr: number; cpc: number | null };
  serie: { data: string; spend: number; leads: number }[];
  funil: {
    atencao: { impressions: number; reach: number; frequency: number; cpm: number };
    interesse: { linkClicks: number; ctr: number; cpc: number; engagement: number };
    acao: { lpv: number; conversas: number }; negocio: { leads: number; cpl: number | null };
    diagnostico: { nivel: 'ok' | 'atencao' | 'ruim'; titulo: string; texto: string }[];
  };
  resultado: {
    leads: number; consultas: number; spend: number; custo_consulta: number | null; taxa: number;
    campanhas: LinhaResultado[]; anuncios: LinhaResultado[];
  };
};
type LinhaResultado = { id: string; nome: string; leads: number; consultas: number; spend: number; custo_consulta: number | null; taxa: number };

const Grupo = ({ icone: I, titulo, tom, itens }: { icone: typeof Eye; titulo: string; tom: string; itens: [string, string][] }) => (
  <div className="ma-grupo">
    <span className={`ma-grupo-tit ${tom}`}><I aria-hidden="true" /> {titulo}</span>
    {itens.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}
  </div>
);

const TabelaResultado = ({ titulo, linhas }: { titulo: string; linhas: LinhaResultado[] }) => (
  <article className="cx-card">
    <h3 className="ma-h3">{titulo}</h3>
    {linhas.length === 0 ? <p className="ma-sem">Sem leads no período.</p> : (
      <div className="ma-rolagem">
        <table className="cx-tabela ma-tabela fixa">
          <thead><tr><th>Nome</th><th className="n">Leads</th><th className="n">Consultas</th><th className="n">Custo/consulta</th><th className="n">Taxa</th></tr></thead>
          <tbody>{linhas.slice(0, 8).map((r) => (
            <tr key={r.id}><td className="nome" title={r.nome}>{r.nome}</td><td className="n">{int(r.leads)}</td><td className="n forte">{int(r.consultas)}</td><td className="n">{brl(r.custo_consulta)}</td><td className="n sutil">{r.taxa.toFixed(1).replace('.', ',')}%</td></tr>
          ))}</tbody>
        </table>
      </div>
    )}
  </article>
);

export const MetaVisao = () => {
  const sem = useSemConta();
  const { params } = useFiltros();
  const { dado: d, erro, carregando } = useMeta<Visao>('visao', params);
  if (sem) return sem;
  if (carregando) return <Carregando />;
  if (erro && !d) return <Erro texto={erro} />;
  if (!d) return null;
  const t = d.totais, f = d.funil, r = d.resultado;
  const etapas = [
    { rot: 'Impressões', v: f.atencao.impressions, c: 'e1' }, { rot: 'Cliques no link', v: f.interesse.linkClicks, c: 'e2' },
    ...(f.acao.lpv > 0 ? [{ rot: 'Visitas à página', v: f.acao.lpv, c: 'e3' }] : []),
    { rot: 'Leads', v: f.negocio.leads, c: 'e4' },
  ];
  const impr = f.atencao.impressions || 1;
  return (
    <div className="ma-pilha">
      <div className="ma-kpis">
        <Kpi icone={DollarSign} rot="Gasto" valor={brl(t.spend)} dica="Quanto foi investido no período." />
        <Kpi icone={Users2} rot="Leads" valor={int(t.leads)} dica="Leads contados pela Meta (formulário e conversas)." />
        <Kpi icone={TrendingUp} rot="Custo por lead" valor={brl(t.cpl)} dica="Gasto dividido pelos leads." />
        <Kpi icone={MousePointerClick} rot="CTR" valor={pct(t.ctr)} sub={`${int(t.clicks)} cliques · ${int(t.impressions)} impressões`} dica="De cada 100 pessoas que viram, quantas clicaram." />
      </div>

      <div className="ma-duas larga">
        <article className="cx-card">
          <h3 className="ma-h3"><Activity aria-hidden="true" /> Funil da conta</h3>
          <p className="ma-sub">Do impacto ao lead: a porcentagem é a passagem da etapa anterior.</p>
          <div className="ma-funil">
            {etapas.map((e, i) => {
              const conv = i > 0 && etapas[i - 1].v > 0 ? (e.v / etapas[i - 1].v) * 100 : null;
              return (
                <div key={e.rot}>
                  <div className="ma-funil-rot"><span>{e.rot}</span><b>{int(e.v)}{conv != null && <small> ({conv.toFixed(conv < 10 ? 1 : 0).replace('.', ',')}%)</small>}</b></div>
                  <div className="ma-trilho"><i className={e.c} style={{ width: `${Math.max(3, (e.v / impr) * 100)}%` }} /></div>
                </div>
              );
            })}
          </div>
        </article>
        <article className="cx-card">
          <h3 className="ma-h3"><Zap aria-hidden="true" /> Diagnóstico</h3>
          <p className="ma-sub">Onde está o gargalo.</p>
          {f.diagnostico.map((x, i) => (
            <div key={i} className={`ma-diag ${x.nivel}`}>
              <b>{x.nivel === 'ok' ? <CheckCircle2 aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />} {x.titulo}</b>
              <p>{x.texto}</p>
            </div>
          ))}
        </article>
      </div>

      <div className="ma-grupos">
        <Grupo icone={Eye} titulo="Atenção" tom="t1" itens={[['Impressões', int(f.atencao.impressions)], ['Alcance', int(f.atencao.reach)], ['Frequência', f.atencao.frequency.toFixed(2).replace('.', ',')], ['CPM', brl(f.atencao.cpm)]]} />
        <Grupo icone={MousePointerClick} titulo="Interesse" tom="t2" itens={[['Cliques no link', int(f.interesse.linkClicks)], ['CTR', pct(f.interesse.ctr)], ['CPC', brl(f.interesse.cpc)], ['Engajamento', int(f.interesse.engagement)]]} />
        <Grupo icone={Target} titulo="Ação" tom="t3" itens={[['Visitas à página', f.acao.lpv > 0 ? int(f.acao.lpv) : '—'], ['Conversas no WhatsApp', f.acao.conversas > 0 ? int(f.acao.conversas) : '—']]} />
        <Grupo icone={Trophy} titulo="Negócio" tom="t4" itens={[['Leads', int(f.negocio.leads)], ['CPL', brl(f.negocio.cpl)]]} />
      </div>

      <article className="cx-card">
        <h3 className="ma-h3">Tendência por dia</h3>
        <p className="ma-sub">Gasto (barras) e leads (linha) ao longo do período.</p>
        <Grafico barra="Gasto" linha="Leads" fmtBarra={brl}
          pontos={d.serie.map((s) => ({ rot: s.data.slice(8, 10) + '/' + s.data.slice(5, 7), barra: s.spend, linha: s.leads }))} />
      </article>

      <section className="ma-pilha">
        <div className="ma-sec-tit">
          <h2><CalendarCheck aria-hidden="true" /> Resultado real: lead → consulta</h2>
          <span className="ma-selo">via CRM</span>
        </div>
        <p className="ma-sub">O que os leads dos anúncios viraram no CRM: quantos marcaram consulta e o custo real de cada consulta. A Meta não sabe disso; o CRM sabe.</p>
        <div className="ma-kpis">
          <Kpi icone={CalendarCheck} rot="Consultas marcadas" valor={int(r.consultas)} sub={`${int(r.leads)} leads no CRM no período`} />
          <Kpi icone={DollarSign} rot="Custo por consulta" valor={brl(r.custo_consulta)} />
          <Kpi icone={Percent} rot="Taxa lead → consulta" valor={`${r.taxa.toFixed(1).replace('.', ',')}%`} />
          <Kpi icone={DollarSign} rot="Investido" valor={brl(r.spend)} />
        </div>
        <div className="ma-duas">
          <TabelaResultado titulo="Campanhas por consultas geradas" linhas={r.campanhas} />
          <TabelaResultado titulo="Criativos por consultas geradas" linhas={r.anuncios} />
        </div>
      </section>
    </div>
  );
};

// ------------------------------------------------------------------ Campanhas
const SITUACAO: Record<string, [string, string]> = {
  ACTIVE: ['Ativa', 'boa'], PAUSED: ['Pausada', 'info'], CAMPAIGN_PAUSED: ['Pausada', 'info'], ARCHIVED: ['Arquivada', 'info'],
  DELETED: ['Apagada', 'info'], IN_PROCESS: ['Em análise', 'info'], WITH_ISSUES: ['Com problema', 'atencao'], PENDING_REVIEW: ['Em revisão', 'info'],
};
export const MetaCampanhas = () => {
  const sem = useSemConta();
  const { ehAdmin } = useNpAuth();
  const { campanhas, campanhasErro, campanhasCarregando, recarregarCampanhas, conexao, periodo, setCampanha } = useFiltros();
  const [verPausadas, setVerPausadas] = useState(false);
  const [mudando, setMudando] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [ia, setIa] = useState<{ texto: string } | null>(null);
  const [analisando, setAnalisando] = useState(false);
  const [local, setLocal] = useState<Record<string, string>>({});
  if (sem) return sem;
  if (campanhasCarregando) return <Carregando />;
  if (campanhasErro && !campanhas.length) return <Erro texto={campanhasErro} />;
  const st = (c: Campanha) => local[c.id] ?? c.status;
  const comResultado = campanhas.filter((c) => c.spend > 0 || st(c) === 'ACTIVE');
  const lista = verPausadas ? campanhas : comResultado;
  const ocultas = campanhas.length - comResultado.length;
  const tot = lista.reduce((s, c) => ({ spend: s.spend + c.spend, imp: s.imp + c.impressions, cli: s.cli + c.clicks, leads: s.leads + c.leads, crm: s.crm + c.leads_crm, cons: s.cons + c.consultas }), { spend: 0, imp: 0, cli: 0, leads: 0, crm: 0, cons: 0 });
  const alternar = async (c: Campanha) => {
    const novo = st(c) === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    if (!await confirmar(`${novo === 'PAUSED' ? 'Pausar' : 'Ativar'} a campanha "${c.nome}" na Meta?`)) return;
    setMudando(c.id); setMsg('');
    setLocal((l) => ({ ...l, [c.id]: novo })); // mostra na hora
    const r = await chamarFuncao('meta-ads', { action: 'status_campanha', conexao_id: conexao, campanha_id: c.id, status: novo });
    setMudando(null);
    if (r.error) { setLocal((l) => { const n = { ...l }; delete n[c.id]; return n; }); setMsg(r.error); return; }
    memoria.clear(); recarregarCampanhas();
  };
  const analisar = async () => {
    setAnalisando(true); setIa(null);
    const r = await chamarFuncao<{ texto: string }>('meta-ads', { action: 'analise', conexao_id: conexao, periodo, campanha: 'todas' });
    setAnalisando(false);
    setIa({ texto: r.error ? r.error : r.data?.texto || 'Sem retorno da IA.' });
  };
  return (
    <div className="ma-pilha">
      <div className="ma-kpis cinco">
        <Kpi icone={DollarSign} rot="Gasto" valor={brl(tot.spend)} />
        <Kpi icone={Eye} rot="Impressões" valor={int(tot.imp)} />
        <Kpi icone={MousePointerClick} rot="Cliques" valor={int(tot.cli)} />
        <Kpi icone={Users2} rot="Leads (Meta)" valor={int(tot.leads)} sub={`${brl(tot.leads ? tot.spend / tot.leads : null)} cada`} />
        <Kpi icone={CalendarCheck} rot="No CRM" valor={int(tot.crm)} sub={`${int(tot.cons)} marcaram consulta`} />
      </div>
      <div className="ma-duas">
        <article className="cx-card">
          <h3 className="ma-h3">Custo por lead real (CRM)</h3>
          <b className="ma-grande">{brl(tot.crm ? tot.spend / tot.crm : null)}</b>
          <p className="ma-sub">= {brl(tot.spend)} ÷ {int(tot.crm)} leads que entraram no CRM pelos anúncios.</p>
        </article>
        <article className="cx-card">
          <div className="ma-linha-tit">
            <h3 className="ma-h3"><Sparkles aria-hidden="true" /> Insights de IA</h3>
            <button type="button" className="cx-btn" onClick={() => void analisar()} disabled={analisando || !lista.length}>
              {analisando ? <Loader2 className="ma-gira" aria-hidden="true" /> : <Sparkles aria-hidden="true" />} Analisar
            </button>
          </div>
          {analisando ? <Carregando texto="A IA está analisando…" /> : ia ? <TextoIa texto={ia.texto} /> : <p className="ma-sub">Clique em Analisar para receber um diagnóstico das campanhas do período. As análises ficam na aba Análise IA.</p>}
        </article>
      </div>
      {msg && <Erro texto={msg} />}
      <article className="cx-card">
        <div className="ma-linha-tit">
          <h3 className="ma-h3">Campanhas {!verPausadas && ocultas > 0 && <small className="ma-sutil">({ocultas} sem gasto no período escondidas)</small>}</h3>
          <div className="ma-acoes">
            {ocultas > 0 && <button type="button" className="cx-btn" onClick={() => setVerPausadas((v) => !v)}>{verPausadas ? 'Esconder sem gasto' : 'Mostrar todas'}</button>}
            <button type="button" className="cx-btn" onClick={() => { memoria.clear(); recarregarCampanhas(); }} title="Buscar de novo na Meta"><RefreshCw aria-hidden="true" /> Atualizar</button>
          </div>
        </div>
        {lista.length === 0 ? <p className="ma-sem">Nenhuma campanha com resultado no período.</p> : (
          <div className="ma-rolagem">
            <table className="cx-tabela ma-tabela">
              <thead><tr><th>Campanha</th><th>Situação</th><th className="n">Gasto</th><th className="n">Impr.</th><th className="n">Cliques</th><th className="n">CTR</th><th className="n">CPC</th><th className="n">CPM</th><th className="n">Leads</th><th className="n">CPL</th><th className="n">No CRM</th><th className="n">Consultas</th>{ehAdmin && <th className="c">Ativa</th>}</tr></thead>
              <tbody>{lista.map((c) => {
                const [rot, tom] = SITUACAO[st(c)] ?? [st(c) || '—', 'info'];
                return (
                  <tr key={c.id}>
                    <td className="nome"><button type="button" className="ma-link" title="Ver só esta campanha na Visão geral e nas outras abas" onClick={() => setCampanha(c.id)}>{c.nome}</button></td>
                    <td><span className={`cx-tag ${tom}`}>{rot}</span></td>
                    <td className="n">{brl(c.spend)}</td><td className="n">{int(c.impressions)}</td><td className="n">{int(c.clicks)}</td>
                    <td className="n">{pct(c.ctr)}</td><td className="n">{brl(c.cpc)}</td><td className="n">{brl(c.cpm)}</td>
                    <td className="n forte">{int(c.leads)}</td><td className="n">{brl(c.cpl)}</td><td className="n">{int(c.leads_crm)}</td><td className="n">{int(c.consultas)}</td>
                    {ehAdmin && (
                      <td className="c">
                        <button type="button" role="switch" aria-checked={st(c) === 'ACTIVE'} className={`ma-chave${st(c) === 'ACTIVE' ? ' ligada' : ''}`} disabled={mudando === c.id}
                          aria-label={`${st(c) === 'ACTIVE' ? 'Pausar' : 'Ativar'} ${c.nome}`} onClick={() => void alternar(c)}><i /></button>
                      </td>
                    )}
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
      </article>
    </div>
  );
};

// ------------------------------------------------------------------ Públicos
type Publicos = {
  idade_genero: { idade: string; genero: string; leads: number; spend: number; reach: number }[];
  plataforma: { plataforma: string; leads: number; spend: number; reach: number; cpl: number | null }[];
  regiao: { regiao: string; leads: number; spend: number; reach: number; cpl: number | null }[];
};
type Horarios = { porHora: { hora: number; impressions: number; clicks: number; leads: number; ctr: number }[]; porDia: { dia: number; impressions: number; clicks: number; leads: number; ctr: number }[] };
const IDADES = ['13-17', '18-24', '25-34', '35-44', '45-54', '55-64', '65+'];
const PLATAFORMA: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', audience_network: 'Audience Network', messenger: 'Messenger', threads: 'Threads', unknown: 'Outros' };
const DIA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const DIA_LONGO = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
type Metrica = 'impressions' | 'clicks' | 'leads' | 'ctr';
const ROT_METRICA: Record<Metrica, string> = { impressions: 'Impressões', clicks: 'Cliques', leads: 'Leads', ctr: 'CTR' };

const BarrasDuplas = ({ linhas, a, b, fmt }: { linhas: { rot: string; a: number; b: number }[]; a: string; b: string; fmt: (v: number) => string }) => {
  const max = Math.max(1, ...linhas.flatMap((l) => [l.a, l.b]));
  if (!linhas.length) return <p className="ma-sem">Sem dados.</p>;
  return (
    <div className="ma-duplas">
      <div className="ma-graf-leg"><span><i className="b" /> {a}</span><span><i className="l2" /> {b}</span></div>
      {linhas.map((l) => (
        <div key={l.rot} className="ma-dupla">
          <span>{l.rot}</span>
          <div>
            <div className="ma-trilho fino"><i className="e1" style={{ width: `${(l.a / max) * 100}%` }} /></div>
            <div className="ma-trilho fino"><i className="e4" style={{ width: `${(l.b / max) * 100}%` }} /></div>
          </div>
          <small>{fmt(l.a)} · {fmt(l.b)}</small>
        </div>
      ))}
    </div>
  );
};

export const MetaPublicos = () => {
  const sem = useSemConta();
  const { params } = useFiltros();
  const [metrica, setMetrica] = useState<'leads' | 'spend'>('leads');
  const [mh, setMh] = useState<Metrica>('impressions');
  const p = useMeta<Publicos>('publicos', params);
  const h = useMeta<Horarios>('horarios', params);
  const idades = useMemo(() => {
    const m: Record<string, { rot: string; a: number; b: number }> = {};
    for (const r of p.dado?.idade_genero ?? []) {
      const x = (m[r.idade] ??= { rot: r.idade, a: 0, b: 0 });
      const v = metrica === 'spend' ? r.spend : r.leads;
      if (r.genero === 'Mulheres') x.b += v; else x.a += v;
    }
    return Object.values(m).sort((x, y) => IDADES.indexOf(x.rot) - IDADES.indexOf(y.rot));
  }, [p.dado, metrica]);
  if (sem) return sem;
  const fmt = metrica === 'spend' ? brl : int;
  const horas = h.dado?.porHora ?? [], dias = h.dado?.porDia ?? [];
  const melhorH = horas.length ? [...horas].sort((x, y) => y[mh] - x[mh])[0] : null;
  const topH = [...horas].filter((x) => x[mh] > 0).sort((x, y) => y[mh] - x[mh]).slice(0, 3).map((x) => x.hora).sort((x, y) => x - y);
  const topD = [...dias].filter((x) => x[mh] > 0).sort((x, y) => y[mh] - x[mh]).slice(0, 2).map((x) => DIA_LONGO[x.dia]);
  const fmtH = mh === 'ctr' ? pct : int;
  return (
    <div className="ma-pilha">
      <div className="ma-linha-tit">
        <h2 className="ma-h2"><Users2 aria-hidden="true" /> Públicos</h2>
        <select className="cx-input ma-curto" value={metrica} onChange={(e) => setMetrica(e.target.value as 'leads' | 'spend')} aria-label="Medida">
          <option value="leads">Leads</option><option value="spend">Gasto</option>
        </select>
      </div>
      {p.carregando ? <Carregando /> : p.erro && !p.dado ? <Erro texto={p.erro} /> : (
        <>
          <div className="ma-duas">
            <article className="cx-card">
              <h3 className="ma-h3">Idade e gênero</h3>
              <p className="ma-sub">{metrica === 'spend' ? 'Gasto' : 'Leads'} por faixa de idade.</p>
              <BarrasDuplas linhas={idades} a="Homens" b="Mulheres" fmt={fmt} />
            </article>
            <article className="cx-card">
              <h3 className="ma-h3">Plataforma</h3>
              <p className="ma-sub">Onde o anúncio apareceu: alcance, leads e custo por lead.</p>
              {(p.dado?.plataforma ?? []).length === 0 ? <p className="ma-sem">Sem dados.</p> : (
                <div className="ma-rolagem"><table className="cx-tabela ma-tabela">
                  <thead><tr><th>Plataforma</th><th className="n">Alcance</th><th className="n">Leads</th><th className="n">Gasto</th><th className="n">CPL</th></tr></thead>
                  <tbody>{p.dado!.plataforma.map((x) => <tr key={x.plataforma}><td>{PLATAFORMA[x.plataforma] ?? x.plataforma}</td><td className="n">{int(x.reach)}</td><td className="n forte">{int(x.leads)}</td><td className="n">{brl(x.spend)}</td><td className="n">{brl(x.cpl)}</td></tr>)}</tbody>
                </table></div>
              )}
            </article>
          </div>
          {(p.dado?.regiao ?? []).length > 0 && (
            <article className="cx-card">
              <h3 className="ma-h3">Região</h3>
              <p className="ma-sub">Estados de onde vêm os leads (dado da Meta).</p>
              <table className="cx-tabela ma-tabela">
                <thead><tr><th>Região</th><th className="n">Alcance</th><th className="n">Leads</th><th className="n">Gasto</th><th className="n">CPL</th></tr></thead>
                <tbody>{p.dado!.regiao.map((x) => <tr key={x.regiao}><td>{x.regiao}</td><td className="n">{int(x.reach)}</td><td className="n forte">{int(x.leads)}</td><td className="n">{brl(x.spend)}</td><td className="n">{brl(x.cpl)}</td></tr>)}</tbody>
              </table>
            </article>
          )}
        </>
      )}
      <div className="ma-linha-tit">
        <h2 className="ma-h2"><Clock aria-hidden="true" /> Melhores horários</h2>
        <select className="cx-input ma-curto" value={mh} onChange={(e) => setMh(e.target.value as Metrica)} aria-label="Medida dos horários">
          {(Object.keys(ROT_METRICA) as Metrica[]).map((k) => <option key={k} value={k}>{ROT_METRICA[k]}</option>)}
        </select>
      </div>
      {h.carregando ? <Carregando texto="Buscando horários na Meta…" /> : h.erro && !h.dado ? <Erro texto={h.erro} /> : (
        <>
          {topH.length > 0 && <p className="ma-destaque">Maior movimento ({ROT_METRICA[mh].toLowerCase()}): {topD.join(' e ') || '—'}, por volta das {topH.map((x) => `${x}h`).join(', ')}.</p>}
          <div className="ma-duas">
            <article className="cx-card">
              <h3 className="ma-h3">Por hora do dia</h3>
              <p className="ma-sub">{ROT_METRICA[mh]} por hora, no fuso do público.</p>
              <Grafico barra={ROT_METRICA[mh]} fmtBarra={fmtH} destaque={melhorH && melhorH[mh] > 0 ? melhorH.hora : null}
                pontos={horas.map((x) => ({ rot: `${x.hora}h`, titulo: `${String(x.hora).padStart(2, '0')}h às ${String((x.hora + 1) % 24).padStart(2, '0')}h`, barra: x[mh] }))} />
            </article>
            <article className="cx-card">
              <h3 className="ma-h3">Por dia da semana</h3>
              <p className="ma-sub">{ROT_METRICA[mh]} somados por dia da semana no período.</p>
              <Grafico barra={ROT_METRICA[mh]} fmtBarra={fmtH}
                destaque={dias.length && Math.max(...dias.map((x) => x[mh])) > 0 ? [...dias].sort((x, y) => y[mh] - x[mh])[0].dia : null}
                pontos={dias.map((x) => ({ rot: DIA[x.dia], titulo: DIA_LONGO[x.dia], barra: x[mh] }))} />
            </article>
          </div>
        </>
      )}
    </div>
  );
};

// ------------------------------------------------------------------ Análise IA
type Analise = { id: string; texto: string; autor: string | null; periodo: string | null; campanha_nome: string | null; created_at: string; criado_por: string | null };
export const MetaAnalise = () => {
  const sem = useSemConta();
  const { params, campanhas, campanha } = useFiltros();
  const { user, ehAdmin } = useNpAuth();
  const [texto, setTexto] = useState<string | null>(null);
  const [analisando, setAnalisando] = useState(false);
  const [hist, setHist] = useState<Analise[]>([]);
  const [aberta, setAberta] = useState<string | null>(null);
  const carregar = useCallback(async () => {
    const { data } = await crm.from('meta_analises').select('*').order('created_at', { ascending: false }).limit(30);
    setHist((data ?? []) as Analise[]);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  if (sem) return sem;
  const analisar = async () => {
    if (!params) return;
    setAnalisando(true); setTexto(null);
    const r = await chamarFuncao<{ texto: string; analise: Analise }>('meta-ads', { action: 'analise', ...params });
    setAnalisando(false);
    if (r.error) { setTexto(r.error); return; }
    setTexto(r.data?.texto || 'Sem retorno da IA.');
    if (r.data?.analise) setHist((h) => [r.data!.analise, ...h]);
  };
  const apagar = async (id: string) => {
    if (!await confirmar('Apagar esta análise do histórico?')) return;
    setHist((h) => h.filter((x) => x.id !== id));
    await crm.from('meta_analises').delete().eq('id', id);
  };
  const nomeCamp = campanha !== 'todas' ? campanhas.find((c) => c.id === campanha)?.nome : null;
  return (
    <div className="ma-pilha">
      <div className="ma-linha-tit">
        <h2 className="ma-h2"><Sparkles aria-hidden="true" /> Análise IA</h2>
        <button type="button" className="cx-btn cheio" onClick={() => void analisar()} disabled={analisando}>
          {analisando ? <Loader2 className="ma-gira" aria-hidden="true" /> : <Sparkles aria-hidden="true" />} Analisar
        </button>
      </div>
      <p className="ma-sub">A IA lê campanhas, criativos, públicos e o que os leads viraram no CRM{nomeCamp ? ` (só da campanha "${nomeCamp}")` : ''}, e devolve o que escalar, o que pausar e onde converte melhor. Usa a IA escolhida em Configurações › Integrações.</p>
      {analisando ? <article className="cx-card"><Carregando texto="A IA está analisando…" /></article> : texto ? <article className="cx-card"><TextoIa texto={texto} /></article> : null}
      {hist.length > 0 && (
        <section className="ma-pilha estreita">
          <h3 className="ma-h3 sutil"><Clock aria-hidden="true" /> Análises anteriores</h3>
          {hist.map((x) => (
            <article key={x.id} className="cx-card ma-hist">
              <div className="ma-linha-tit">
                <button type="button" className="ma-hist-cab" aria-expanded={aberta === x.id} onClick={() => setAberta(aberta === x.id ? null : x.id)}>
                  <b>{new Date(x.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</b>
                  <span> · {rotuloPeriodo(x.periodo)}{x.campanha_nome ? ` · ${x.campanha_nome}` : ''}{x.autor ? ` · ${x.autor}` : ''}</span>
                </button>
                {(ehAdmin || x.criado_por === user?.id) && <button type="button" className="ma-ico" onClick={() => void apagar(x.id)} aria-label="Apagar análise" title="Apagar"><Trash2 /></button>}
              </div>
              {aberta === x.id && <TextoIa texto={x.texto} />}
            </article>
          ))}
        </section>
      )}
    </div>
  );
};

// ------------------------------------------------------------------ GTM (Google Analytics 4 do site)
type Ga4 = {
  configurado: boolean; propriedade?: string; error?: string;
  relatorio?: {
    kpis: { usuarios: number; sessoes: number; visualizacoes: number; conversoes: number; engajamento: number; duracao_media: number };
    serie: { data: string; usuarios: number; sessoes: number }[];
    canais: { rotulo: string; sessoes: number; conversoes: number }[];
    campanhas: { rotulo: string; sessoes: number; conversoes: number }[];
    paginas: { caminho: string; visualizacoes: number }[];
  };
};
const duracao = (s: number) => { const m = Math.floor(s / 60), r = Math.round(s % 60); return m ? `${m}min ${r}s` : `${r}s`; };
const Lista = ({ titulo, linhas, vazio }: { titulo: string; linhas: { rot: string; v: number; conv?: number }[]; vazio?: string }) => (
  <article className="cx-card">
    <h3 className="ma-h3">{titulo}</h3>
    {linhas.length === 0 ? <p className="ma-sem">{vazio ?? 'Sem dados no período.'}</p> : (
      <ul className="ma-lista">{linhas.map((l) => <li key={l.rot}><span title={l.rot}>{l.rot}</span><b>{int(l.v)}{l.conv ? <small> · {int(l.conv)} conv.</small> : null}</b></li>)}</ul>
    )}
  </article>
);

const Ga4Config = ({ aoSalvar, propriedade }: { aoSalvar: () => void; propriedade?: string }) => {
  const [prop, setProp] = useState(propriedade ?? '');
  const [js, setJs] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const salvar = async () => {
    setOcupado(true); setMsg(null);
    const r = await chamarFuncao<{ ok: boolean; msg: string }>('meta-ads', { action: 'ga4_salvar', property_id: prop, json: js });
    setOcupado(false);
    if (r.error) { setMsg({ ok: false, t: r.error }); return; }
    setMsg({ ok: !!r.data?.ok, t: r.data?.msg ?? '' }); setJs('');
    memoria.clear(); aoSalvar();
  };
  return (
    <article className="cx-card ma-ga4-cfg">
      <h3 className="ma-h3">Conectar o Google Analytics 4</h3>
      <ol className="ma-passos">
        <li>No Google Cloud, crie uma <b>conta de serviço</b>, ative a <b>Google Analytics Data API</b> e baixe a chave em JSON.</li>
        <li>No GA4 do site, em Administrador › Acesso à propriedade, adicione o e-mail da conta de serviço como <b>Leitor</b>.</li>
        <li>Cole aqui o ID da propriedade (só números, em Administrador › Detalhes da propriedade) e o JSON.</li>
      </ol>
      <label className="cx-campo"><span>ID da propriedade do GA4</span><input className="cx-input" value={prop} onChange={(e) => setProp(e.target.value)} inputMode="numeric" placeholder="Ex.: 412345678" /></label>
      <label className="cx-campo"><span>JSON da conta de serviço{propriedade ? ' (deixe vazio para manter o atual)' : ''}</span>
        <textarea className="cx-input" rows={4} value={js} onChange={(e) => setJs(e.target.value)} placeholder='{"type": "service_account", ...}' spellCheck={false} autoComplete="off" />
      </label>
      <div className="ma-acoes">
        <button type="button" className="cx-btn cheio" disabled={ocupado || !prop.trim() || (!js.trim() && !propriedade)} onClick={() => void salvar()}>{ocupado ? 'Conferindo…' : 'Salvar e testar'}</button>
        {propriedade && <button type="button" className="cx-btn" disabled={ocupado} onClick={async () => { if (!await confirmar('Desconectar o GA4?')) return; await chamarFuncao('meta-ads', { action: 'ga4_apagar' }); memoria.clear(); aoSalvar(); }}>Desconectar</button>}
      </div>
      {msg && <p className={msg.ok ? 'ma-ok' : 'cx-erro'} role="status">{msg.t}</p>}
    </article>
  );
};

export const MetaGtm = () => {
  const { ehAdmin } = useNpAuth();
  const [dias, setDias] = useState(30);
  const [n, setN] = useState(0);
  const g = useMeta<Ga4>('ga4', { dias, n });
  const [config, setConfig] = useState(false);
  const r = g.dado?.relatorio;
  const k = r?.kpis;
  return (
    <div className="ma-pilha">
      <div className="ma-linha-tit">
        <div>
          <h2 className="ma-h2"><BarChart3 aria-hidden="true" /> Site · Google Analytics 4</h2>
          <p className="ma-sub">Visitas e conversões do site da Sabrine, medidas pelo GA4 (instalado pelo Google Tag Manager).</p>
        </div>
        <div className="ma-acoes">
          <select className="cx-input ma-curto" value={dias} onChange={(e) => setDias(Number(e.target.value))} aria-label="Período do GA4">
            {[7, 14, 30, 90].map((d) => <option key={d} value={d}>Últimos {d} dias</option>)}
          </select>
          {ehAdmin && g.dado?.configurado && <button type="button" className="cx-btn" onClick={() => setConfig((v) => !v)}>Conexão</button>}
        </div>
      </div>
      {g.carregando ? <Carregando texto="Buscando dados no Google…" /> : g.erro && !g.dado ? <Erro texto={g.erro} /> : !g.dado?.configurado ? (
        ehAdmin ? <Ga4Config aoSalvar={() => setN((x) => x + 1)} /> : (
          <article className="cx-card ma-vazio"><BarChart3 aria-hidden="true" /><h3>GA4 ainda não conectado</h3><p>A administração conecta o Google Analytics 4 do site nesta aba.</p></article>
        )
      ) : (
        <>
          {config && ehAdmin && <Ga4Config propriedade={g.dado.propriedade} aoSalvar={() => { setConfig(false); setN((x) => x + 1); }} />}
          {g.dado.error && <Erro texto={g.dado.error} />}
          {k && (
            <>
              <div className="ma-kpis seis">
                <Kpi icone={Users2} rot="Usuários" valor={int(k.usuarios)} />
                <Kpi icone={Activity} rot="Sessões" valor={int(k.sessoes)} />
                <Kpi icone={Eye} rot="Visualizações" valor={int(k.visualizacoes)} />
                <Kpi icone={Target} rot="Conversões" valor={int(k.conversoes)} />
                <Kpi icone={Percent} rot="Engajamento" valor={`${(k.engajamento * 100).toFixed(1).replace('.', ',')}%`} />
                <Kpi icone={Clock} rot="Tempo por sessão" valor={duracao(k.duracao_media)} />
              </div>
              <article className="cx-card">
                <h3 className="ma-h3">Sessões e usuários por dia</h3>
                <Grafico barra="Sessões" linha="Usuários" pontos={r!.serie.map((s) => ({ rot: `${s.data.slice(8, 10)}/${s.data.slice(5, 7)}`, barra: s.sessoes, linha: s.usuarios }))} />
              </article>
              <div className="ma-tres">
                <Lista titulo="Origem do tráfego" linhas={r!.canais.map((c) => ({ rot: c.rotulo, v: c.sessoes, conv: c.conversoes }))} />
                <Lista titulo="Campanhas (UTM)" vazio="Sem campanhas marcadas com UTM." linhas={r!.campanhas.map((c) => ({ rot: c.rotulo, v: c.sessoes, conv: c.conversoes }))} />
                <Lista titulo="Páginas mais vistas" linhas={r!.paginas.map((p) => ({ rot: p.caminho, v: p.visualizacoes }))} />
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
};
