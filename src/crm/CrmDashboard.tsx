// CRM · Dashboard — mesmo desenho do Dashboard do CRM Solvenza, adaptado à clínica:
//  • Funil comercial (esquerda): leads → agendadas → consultas → fechados, investido (Meta + custos fixos),
//    custo por lead/consulta/contrato, receita, ticket, em proposta, ROI e gráfico de leads; abas por origem.
//  • Consultas por profissional (direita, no lugar de "Reuniões por SDR"): a consulta é com a Sabrine
//    (ou outra nutricionista da equipe); realizadas, futuras, sem status, faltou, canceladas, fechados e valor.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAbrirFicha, useContatoMudou } from './fichaLink';
import { JanelaLarga, JanelaLeads, type LeadDaJanela } from './CrmLeadsFunil';
import { Link, useLocation } from 'react-router-dom';
import { AlertTriangle, CalendarDays, ChevronDown, Eye, EyeOff, Handshake, Info, RefreshCw } from 'lucide-react';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { CrmJanela, CrmPopover, Dica } from './CrmUi';
import {
  carregarConfig, carregarPessoas, chamarFuncao, crm, origemDe, origemPaga, STATUS_CONSULTA,
  type CrmConsulta, type CrmContato, type CrmCusto, type CrmEtapa, type CrmFunil, type CrmOrigem, type CrmPessoa, type MetaConexao,
} from './crmClient';
import { confirmar } from '@/lib/dialogo';

// ------------------------------------------------------------------ período (Diário / Semana / Mês / Personalizado)
type Faixa = { tipo: 'dia' | 'semana' | 'mes' | 'custom'; mes: string; de: string; ate: string };
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const ym = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const nomeMes = (m: string) => MESES[Number(m.split('-')[1]) - 1];
function limites(f: Faixa): { inicio: Date; fim: Date } {
  const h = new Date();
  if (f.tipo === 'dia') return { inicio: new Date(h.getFullYear(), h.getMonth(), h.getDate()), fim: new Date(h.getFullYear(), h.getMonth(), h.getDate(), 23, 59, 59, 999) };
  if (f.tipo === 'semana') {
    const dow = (h.getDay() + 6) % 7; // segunda = 0
    const ini = new Date(h.getFullYear(), h.getMonth(), h.getDate() - dow);
    return { inicio: ini, fim: new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + 6, 23, 59, 59, 999) };
  }
  if (f.tipo === 'custom' && f.de && f.ate) return { inicio: new Date(`${f.de}T00:00:00`), fim: new Date(`${f.ate}T23:59:59.999`) };
  const [y, m] = (f.mes || ym(h)).split('-').map(Number);
  return { inicio: new Date(y, m - 1, 1), fim: new Date(y, m, 0, 23, 59, 59, 999) };
}
const dentro = (s: string | null | undefined, l: { inicio: Date; fim: Date }) => {
  if (!s) return false;
  const t = new Date(s).getTime();
  return t >= l.inicio.getTime() && t <= l.fim.getTime();
};

const SeletorPeriodo = ({ valor, onChange }: { valor: Faixa; onChange: (f: Faixa) => void }) => {
  const h = new Date();
  const meses = Array.from({ length: 12 }, (_, i) => ym(new Date(h.getFullYear(), h.getMonth() - i, 1)));
  return (
    <div className="cx-periodo">
      <button type="button" className={valor.tipo === 'dia' ? 'ativo' : ''} onClick={() => onChange({ ...valor, tipo: 'dia' })}>Diário</button>
      <button type="button" className={valor.tipo === 'semana' ? 'ativo' : ''} onClick={() => onChange({ ...valor, tipo: 'semana' })}>Semana</button>
      <CrmPopover rotulo="Escolher o mês" largura={180} gatilho={
        <span className={`cx-periodo-mes ${valor.tipo === 'mes' ? 'ativo' : ''}`}>{nomeMes(valor.mes || ym(h))}<ChevronDown className="cx-ico" /></span>
      }>
        <span className="cx-periodo-lista">
          {meses.map((m) => (
            <button key={m} type="button" className={valor.tipo === 'mes' && valor.mes === m ? 'ativo' : ''} onClick={() => onChange({ ...valor, tipo: 'mes', mes: m })}>
              {nomeMes(m)} {m.slice(0, 4) !== String(h.getFullYear()) ? m.slice(0, 4) : ''}
            </button>
          ))}
        </span>
      </CrmPopover>
      <CrmPopover rotulo="Período personalizado" largura={240} gatilho={<span className={valor.tipo === 'custom' ? 'ativo' : ''}>Personalizado</span>}>
        <span className="cx-periodo-custom">
          <label>De <input type="date" className="cx-input" value={valor.de} onChange={(e) => onChange({ ...valor, de: e.target.value, tipo: e.target.value && valor.ate ? 'custom' : valor.tipo })} /></label>
          <label>Até <input type="date" className="cx-input" value={valor.ate} onChange={(e) => onChange({ ...valor, ate: e.target.value, tipo: valor.de && e.target.value ? 'custom' : valor.tipo })} /></label>
        </span>
      </CrmPopover>
    </div>
  );
};

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: v >= 1000 ? 0 : 2 });
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

// janelas abertas ao clicar num número: guardam só o recorte, para acompanhar o que mudar na ficha
type Recorte = 'leads' | 'agendadas' | 'realizadas' | 'fechados' | 'receita' | 'proposta' | 'trafego' | 'fechados_consulta';
type JanelaAberta = { recorte: Recorte; titulo: string; de?: number; ate?: number } | null;
type Lista = { titulo: string; ids: string[] } | null;

const CrmDashboard = () => {
  const { user, ehAdmin } = useNpAuth();
  const abrirFicha = useAbrirFicha();
  const [atualizado, setAtualizado] = useState(new Date());
  const [carregando, setCarregando] = useState(true);
  const [contatos, setContatos] = useState<CrmContato[]>([]);
  const [etapas, setEtapas] = useState<CrmEtapa[]>([]);
  const [funis, setFunis] = useState<CrmFunil[]>([]);
  const [origens, setOrigens] = useState<CrmOrigem[]>([]);
  const [pessoas, setPessoas] = useState<CrmPessoa[]>([]);
  const [consultas, setConsultas] = useState<CrmConsulta[]>([]);
  const [custos, setCustos] = useState<CrmCusto[]>([]);
  const [conexao, setConexao] = useState<MetaConexao | null>(null);
  const [metaGasto, setMetaGasto] = useState<number | null>(null);
  const hoje = new Date();
  const [faixaFunil, setFaixaFunil] = useState<Faixa>({ tipo: 'mes', mes: ym(hoje), de: '', ate: '' });
  const [faixaCons, setFaixaCons] = useState<Faixa>({ tipo: 'mes', mes: ym(hoje), de: '', ate: '' });
  const [aba, setAba] = useState<string>('tudo');
  const [lista, setLista] = useState<Lista>(null);
  const [janela, setJanela] = useState<JanelaAberta>(null);
  const [editarCustos, setEditarCustos] = useState(false);

  // olhinho: esconde os valores em R$ (salvo por pessoa)
  const [ocultar, setOcultar] = useState(() => localStorage.getItem('crm-ocultar-valores') === '1');
  useEffect(() => {
    if (!user) return;
    void crm.from('crm_preferencias').select('ocultar_valores').eq('user_id', user.id).maybeSingle()
      .then(({ data }: { data: { ocultar_valores: boolean } | null }) => { if (data) setOcultar(!!data.ocultar_valores); });
  }, [user]);
  const alternarValores = () => {
    const novo = !ocultar;
    setOcultar(novo);
    localStorage.setItem('crm-ocultar-valores', novo ? '1' : '0');
    if (user) void crm.from('crm_preferencias').upsert({ user_id: user.id, ocultar_valores: novo }, { onConflict: 'user_id' });
  };
  const fmt = (v: number) => (ocultar ? 'R$ ••••' : brl(v));

  const carregar = useCallback(async () => {
    setCarregando(true);
    const [cfg, p, c, k, cu, mc] = await Promise.all([
      carregarConfig(), carregarPessoas(),
      crm.from('crm_contatos').select('*').limit(5000),
      crm.from('crm_consultas').select('*').order('inicio').limit(5000),
      crm.from('crm_custos').select('*'),
      crm.from('meta_conexoes').select('*').not('ad_account_id', 'is', null).limit(1),
    ]);
    setFunis(cfg.funis); setEtapas(cfg.etapas); setOrigens(cfg.origens); setPessoas(p);
    setContatos((c.data ?? []) as CrmContato[]);
    setConsultas((k.data ?? []) as CrmConsulta[]);
    setCustos((cu.data ?? []) as CrmCusto[]);
    setConexao(((mc.data ?? []) as MetaConexao[])[0] ?? null);
    setAtualizado(new Date());
    setCarregando(false);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  // mexeu na ficha: a etapa e a origem mudam aqui na hora; ao fechar, os números são refeitos (consultas marcadas, valores…)
  useContatoMudou(useCallback((m) => {
    setContatos((l) => (m.contato ? (l.some((c) => c.id === m.id) ? l.map((c) => (c.id === m.id ? { ...c, ...m.contato } as CrmContato : c)) : [...l, m.contato]) : l.filter((c) => c.id !== m.id)));
  }, []));
  const fichaAberta = new URLSearchParams(useLocation().search).get('ficha');
  const fichaAntes = useRef(fichaAberta);
  useEffect(() => {
    if (fichaAntes.current && !fichaAberta) void carregar();
    fichaAntes.current = fichaAberta;
  }, [fichaAberta, carregar]);

  // gasto real da Meta no período do funil (só se houver conta de anúncios conectada)
  const lf = limites(faixaFunil);
  useEffect(() => {
    if (!conexao) { setMetaGasto(null); return; }
    setMetaGasto(null);
    void chamarFuncao<{ campanhas: { gasto: number }[] }>('meta-leads', { action: 'ads_resumo', conexao_id: conexao.id, desde: iso(lf.inicio), ate: iso(lf.fim) })
      .then((r) => setMetaGasto(r.error ? null : (r.data?.campanhas ?? []).reduce((s, x) => s + x.gasto, 0)));
  }, [conexao, lf.inicio.getTime(), lf.fim.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps

  // gasto do Google Ads no mesmo período (sem as campanhas ocultas, como na tela Google Ads); sem dados, fica fora da conta
  const [googleGasto, setGoogleGasto] = useState<number | null>(null);
  useEffect(() => {
    let vivo = true;
    setGoogleGasto(null);
    void (async () => {
      const { data: ocultas } = await crm.from('gads_campanhas').select('campaign_id').eq('hidden', true);
      const fora = new Set(((ocultas ?? []) as { campaign_id: string }[]).map((c) => c.campaign_id));
      const linhas: { campaign_id: string; cost: number }[] = [];
      for (let i = 0; ; i += 1000) {
        const { data, error } = await crm.from('gads_diario').select('campaign_id, cost').gte('date', iso(lf.inicio)).lte('date', iso(lf.fim)).order('date').order('campaign_id').range(i, i + 999);
        if (error) return;
        linhas.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      if (vivo) setGoogleGasto(linhas.length ? linhas.reduce((s, x) => s + (fora.has(x.campaign_id) ? 0 : Number(x.cost)), 0) : null);
    })();
    return () => { vivo = false; };
  }, [lf.inicio.getTime(), lf.fim.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps

  const tipoEtapa = useMemo(() => Object.fromEntries(etapas.map((e) => [e.id, e.tipo])), [etapas]);
  const nomeOrigem = useMemo(() => Object.fromEntries(origens.map((o) => [o.id, o.nome])), [origens]);
  const contatoPor = useMemo(() => Object.fromEntries(contatos.map((c) => [c.id, c])), [contatos]);
  const nomePessoa = useMemo(() => Object.fromEntries(pessoas.map((p) => [p.user_id, p.nome])), [pessoas]);
  const ehPago = (c: CrmContato) => origemPaga(origemDe(c, origens).nome);
  const daAba = (c: CrmContato) => aba === 'tudo' || origemDe(c, origens).id === aba;

  // ---------------------------------------------------------------- Funil comercial
  const funil = useMemo(() => {
    const coorte = contatos.filter((c) => c.etapa_id && dentro(c.created_at, lf) && daAba(c)) /* lead = quem está na pipeline; só conversa não conta */;
    const comConsulta = new Set(consultas.filter((k) => k.status !== 'cancelada').map((k) => k.contato_id));
    const agendadas = coorte.filter((c) => comConsulta.has(c.id));
    const realizadasNoPeriodo = consultas.filter((k) => k.status === 'realizada' && dentro(k.inicio, lf));
    const comConsultaRealizada = [...new Set(realizadasNoPeriodo.map((k) => k.contato_id))].map((id) => contatoPor[id]).filter((c) => c && daAba(c)) as CrmContato[];
    const fechados = contatos.filter((c) => tipoEtapa[c.etapa_id ?? ''] === 'ganho' && dentro(c.fechado_em, lf) && daAba(c));
    const pagos = (l: CrmContato[]) => l.filter(ehPago);
    const valor = (c: CrmContato) => Number(c.valor_fechado ?? c.valor_previsto ?? 0);
    const receita = fechados.reduce((s, c) => s + valor(c), 0);
    const receitaTrafego = pagos(fechados).reduce((s, c) => s + valor(c), 0);
    const emPropostaLista = coorte.filter((c) => tipoEtapa[c.etapa_id ?? ''] === 'aberta' && Number(c.valor_previsto ?? 0) > 0);
    // custos fixos: valor do mês em que o período cai (como o Solvenza); vários meses = soma
    const mesesNoPeriodo: string[] = [];
    for (let d = new Date(lf.inicio.getFullYear(), lf.inicio.getMonth(), 1); d <= lf.fim; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) mesesNoPeriodo.push(ym(d));
    const fixos = custos.map((cu) => ({
      nome: cu.nome,
      valor: mesesNoPeriodo.filter((m) => cu.inicio.slice(0, 7) <= m && (!cu.fim || cu.fim.slice(0, 7) >= m)).length * Number(cu.valor_mensal),
    })).filter((x) => x.valor > 0);
    const abaTemMidia = aba === 'tudo' || (aba !== 'off' && origemPaga(nomeOrigem[aba]));
    const meta = abaTemMidia ? metaGasto : null;
    const google = abaTemMidia ? googleGasto : null;
    const invest = (meta ?? 0) + (google ?? 0) + fixos.reduce((s, x) => s + x.valor, 0);
    const temInvest = meta != null || google != null || fixos.length > 0;
    const pLeads = pagos(coorte).length, pCons = pagos(comConsultaRealizada).length, pFech = pagos(fechados).length;
    // gráfico: leads por dia (por mês se o período passar de 62 dias)
    const dias = Math.round((lf.fim.getTime() - lf.inicio.getTime()) / 86_400_000) + 1;
    const serie: { rotulo: string; n: number; de: number; ate: number }[] = [];
    if (dias <= 62) {
      for (let i = 0; i < dias; i++) {
        const d = new Date(lf.inicio.getFullYear(), lf.inicio.getMonth(), lf.inicio.getDate() + i);
        const de = d.getTime(), ate = de + 86_400_000 - 1;
        serie.push({ rotulo: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`, n: coorte.filter((c) => { const t = new Date(c.created_at).getTime(); return t >= de && t <= ate; }).length, de, ate });
      }
    } else {
      for (const m of mesesNoPeriodo) {
        const [y, mm] = m.split('-').map(Number);
        const de = new Date(y, mm - 1, 1).getTime(), ate = new Date(y, mm, 0, 23, 59, 59).getTime();
        serie.push({ rotulo: MESES[mm - 1].slice(0, 3), n: coorte.filter((c) => { const t = new Date(c.created_at).getTime(); return t >= de && t <= ate; }).length, de, ate });
      }
    }
    return {
      coorte, agendadas, comConsultaRealizada, fechados, receita, receitaTrafego, emPropostaLista,
      emProposta: emPropostaLista.reduce((s, c) => s + Number(c.valor_previsto ?? 0), 0),
      ticket: fechados.length ? receita / fechados.length : null,
      pagosFech: pFech, fixos, meta, google, invest: temInvest ? invest : null,
      cpl: temInvest && pLeads ? invest / pLeads : null, cpc: temInvest && pCons ? invest / pCons : null, cpf: temInvest && pFech ? invest / pFech : null,
      roi: temInvest && invest > 0 ? (receitaTrafego - invest) / invest : null, roas: temInvest && invest > 0 ? receitaTrafego / invest : null,
      pLeads, serie,
    };
  }, [contatos, consultas, custos, etapas, aba, lf.inicio.getTime(), lf.fim.getTime(), metaGasto, googleGasto, nomeOrigem]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------- Consultas por profissional
  const lc = limites(faixaCons);
  const cons = useMemo(() => {
    const agora = Date.now();
    const doPeriodo = consultas.filter((k) => dentro(k.inicio, lc));
    const situacao = (k: CrmConsulta) => (k.status === 'agendada' ? (new Date(k.inicio).getTime() > agora ? 'futuras' : 'sem_status') : k.status);
    const fechadoDe = (ks: CrmConsulta[]) => {
      const ids = [...new Set(ks.map((k) => k.contato_id))];
      const f = ids.map((id) => contatoPor[id]).filter((c) => c && tipoEtapa[c.etapa_id ?? ''] === 'ganho') as CrmContato[];
      return { n: f.length, valor: f.reduce((s, c) => s + Number(c.valor_fechado ?? c.valor_previsto ?? 0), 0), lista: f };
    };
    const grupos = new Map<string, CrmConsulta[]>();
    for (const k of doPeriodo) grupos.set(k.profissional_id ?? '', [...(grupos.get(k.profissional_id ?? '') ?? []), k]);
    const linha = (ks: CrmConsulta[]) => {
      const n = (s: string) => ks.filter((k) => situacao(k) === s).length;
      const f = fechadoDe(ks.filter((k) => k.status === 'realizada'));
      return { realizada: n('realizada'), futuras: n('futuras'), sem_status: n('sem_status'), faltou: n('faltou'), cancelada: n('cancelada'), fech: f.n, valor: f.valor, total: ks.length };
    };
    const linhas = [...grupos.entries()].map(([pid, ks]) => ({ pid, nome: pid ? nomePessoa[pid] ?? 'Profissional' : 'Sem profissional', ks, ...linha(ks) }))
      .sort((a, b) => b.total - a.total);
    const total = linha(doPeriodo);
    const pendentes = consultas.filter((k) => situacao(k) === 'sem_status').sort((a, b) => b.inicio.localeCompare(a.inicio)).slice(0, 30);
    const proximas = consultas.filter((k) => situacao(k) === 'futuras').slice(0, 30);
    return { doPeriodo, linhas, total, pendentes, proximas, situacao, fechados: fechadoDe(doPeriodo.filter((k) => k.status === 'realizada')).lista };
  }, [consultas, contatos, lc.inicio.getTime(), lc.fim.getTime(), nomePessoa]); // eslint-disable-line react-hooks/exhaustive-deps

  const abrirConsultas = (titulo: string, ks: CrmConsulta[]) => setLista({ titulo, ids: ks.map((k) => k.id) });
  const consultasDaLista = lista ? lista.ids.map((id) => consultas.find((k) => k.id === id)).filter((k): k is CrmConsulta => !!k) : [];

  const leadsDaJanela = useMemo((): LeadDaJanela[] => {
    if (!janela) return [];
    const valor = (c: CrmContato) => Number(c.valor_fechado ?? c.valor_previsto ?? 0);
    const ultima = (c: CrmContato, serve: (k: CrmConsulta) => boolean) => consultas.filter((k) => k.contato_id === c.id && serve(k)).map((k) => k.inicio).sort().pop() ?? c.created_at;
    const fechado = (c: CrmContato) => ({ contato: c, data: c.fechado_em ?? null, valor: ehAdmin ? valor(c) : undefined });
    switch (janela.recorte) {
      case 'leads': return funil.coorte
        .filter((c) => { const t = new Date(c.created_at).getTime(); return (janela.de == null || t >= janela.de) && (janela.ate == null || t <= janela.ate); })
        .map((c) => ({ contato: c, data: c.created_at }));
      case 'agendadas': return funil.agendadas.map((c) => ({ contato: c, data: ultima(c, (k) => k.status !== 'cancelada') }));
      case 'realizadas': return funil.comConsultaRealizada.map((c) => ({ contato: c, data: ultima(c, (k) => k.status === 'realizada' && dentro(k.inicio, lf)) }));
      case 'fechados': case 'receita': return funil.fechados.map(fechado);
      case 'trafego': return funil.fechados.filter(ehPago).map(fechado);
      case 'proposta': return funil.emPropostaLista.map((c) => ({ contato: c, data: c.created_at, valor: Number(c.valor_previsto ?? 0) }));
      case 'fechados_consulta': return cons.fechados.map(fechado);
    }
  }, [janela, funil, cons, consultas, ehAdmin]); // eslint-disable-line react-hooks/exhaustive-deps
  const filtro = (s: string) => cons.doPeriodo.filter((k) => cons.situacao(k) === s);

  const maxSerie = Math.max(1, ...funil.serie.map((s) => s.n));
  const abas = [...origens.filter((o) => o.ativo).map((o) => ({ id: o.id, rot: o.nome.toUpperCase() })), { id: 'off', rot: 'OFF-TRÁFEGO' }, { id: 'tudo', rot: 'Tudo' }];

  return (
    <div className="cx-dash">
      <div className="cx-dash-topo">
        <div>
          <h1 className="cx-dash-h1">Dashboard</h1>
          <p className="cx-dica-esq">Atualizado {atualizado.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>
        </div>
        <button type="button" className="cx-btn cx-btn-icone" onClick={() => void carregar()} disabled={carregando} aria-label="Atualizar" title="Atualizar">
          <RefreshCw className={`cx-ico ${carregando ? 'cx-girando' : ''}`} />
        </button>
      </div>

      <div className="cx-dash-grade">
        {/* ============================================================ Funil comercial */}
        <section className="cx-card cx-dash-card">
          <div className="cx-dash-card-cab">
            <h2 className="cx-dash-titulo">
              <Handshake className="cx-ico" /> Funil comercial
              <CrmPopover rotulo="Como o funil é calculado" gatilho={<Info className="cx-ico cx-dica-ico" />} largura={330}>
                <b className="cx-pop-titulo">Quanto foi investido e quanto voltou</b>
                <span className="cx-pop-texto">Resultado no período escolhido. Use as abas para ver cada origem dos contatos.</span>
                <ul className="cx-pop-lista">
                  <li><b>Investido</b> = anúncios da Meta e do Google (gasto real no período, quando a conta está conectada) + custos fixos do mês (gestor de tráfego, social media…).</li>
                  <li><b>Leads</b> = contatos que entraram no período. <b>Agendadas</b> = desses, os que têm consulta marcada. <b>Consultas</b> = contatos com consulta realizada no período (mesmo que tenham entrado antes).</li>
                  <li><b>Fechados</b> e <b>Receita fechada</b> = acompanhamentos fechados no período (pela data do fechamento).</li>
                  <li><b>Custo por lead / consulta / contrato</b> = investido ÷ quantidade. Só contam contatos de anúncio; off-tráfego não tem custo.</li>
                  <li><b>Ticket médio</b> = receita ÷ nº de fechados. <b>Em proposta</b> = valor previsto dos leads do período ainda em andamento.</li>
                </ul>
              </CrmPopover>
              <button type="button" className="cx-icone-btn cx-olho" onClick={alternarValores} title={ocultar ? 'Mostrar valores (R$)' : 'Esconder valores (R$)'} aria-label={ocultar ? 'Mostrar valores' : 'Esconder valores'}>
                {ocultar ? <EyeOff className="cx-ico" /> : <Eye className="cx-ico" />}
              </button>
            </h2>
            <SeletorPeriodo valor={faixaFunil} onChange={setFaixaFunil} />
          </div>
          <div className="cx-abas-pilula" role="tablist">
            {abas.map((a) => <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} className={aba === a.id ? 'ativo' : ''} onClick={() => setAba(a.id)}>{a.rot}</button>)}
          </div>

          <div className="cx-kpis quatro">
            <button type="button" className="cx-kpi" onClick={() => setJanela({ recorte: 'leads', titulo: 'Todos do período' })}>
              <span className="cx-kpi-rot">Leads</span><b>{funil.coorte.length}</b><small>entraram no período</small>
            </button>
            <button type="button" className="cx-kpi" onClick={() => setJanela({ recorte: 'agendadas', titulo: 'Consultas agendadas' })}>
              <span className="cx-kpi-rot">Agendadas</span><b>{funil.agendadas.length}</b><small>{pct(funil.agendadas.length, funil.coorte.length)}% dos leads</small>
            </button>
            <button type="button" className="cx-kpi" onClick={() => setJanela({ recorte: 'realizadas', titulo: 'Consultas realizadas' })}>
              <span className="cx-kpi-rot">Consultas</span><b>{funil.comConsultaRealizada.length}</b><small>realizadas · {pct(funil.comConsultaRealizada.length, funil.coorte.length)}% dos leads</small>
            </button>
            <button type="button" className="cx-kpi" onClick={() => setJanela({ recorte: 'fechados', titulo: 'Fechados' })}>
              <span className="cx-kpi-rot">Fechados</span><b className="cx-verde">{funil.fechados.length}</b>
              <span className="cx-kpi-duo"><span>TRÁFEGO<b>{funil.pagosFech}</b></span><span>OFF-TRÁFEGO<b>{funil.fechados.length - funil.pagosFech}</b></span></span>
            </button>
          </div>

          {ehAdmin && (
            <>
              <div className="cx-kpis cinco">
                <div className="cx-kpi cx-investido">
                  <div>
                    <span className="cx-kpi-rot">Investido</span>
                    <b className="cx-kpi-medio">{funil.invest != null ? fmt(funil.invest) : '—'}</b>
                    <small>{funil.invest != null ? 'no período' : 'sem mídia rastreada'}</small>
                    <button type="button" className="crm-link cx-mini" onClick={() => setEditarCustos(true)}>custos fixos</button>
                  </div>
                  {(funil.meta != null || funil.google != null || funil.fixos.length > 0) && (
                    <div className="cx-investido-itens">
                      {funil.meta != null && <p><span>Meta</span><b>{fmt(funil.meta)}</b></p>}
                      {funil.google != null && <p><span>Google</span><b>{fmt(funil.google)}</b></p>}
                      {funil.fixos.map((x) => <p key={x.nome}><span>{x.nome}</span><b>{fmt(x.valor)}</b></p>)}
                    </div>
                  )}
                </div>
                {([['Custo por lead', funil.cpl, `investido ÷ ${funil.pLeads} lead(s) de anúncio`], ['Custo por consulta', funil.cpc, 'investido ÷ consultas realizadas com leads de anúncio'], ['Custo por contrato', funil.cpf, `investido ÷ ${funil.pagosFech} contrato(s) de tráfego`]] as [string, number | null, string][]).map(([l, v, conta]) => (
                  <div key={l} className="cx-kpi cx-kpi-cinza">
                    <span className="cx-kpi-rot">{l} {funil.invest != null && <Dica titulo={l} texto={`${conta} = ${v != null ? fmt(v) : '—'}`} />}</span>
                    <b className="cx-kpi-medio">{v != null ? fmt(v) : '—'}</b>
                  </div>
                ))}
              </div>
              <div className="cx-kpis tres">
                <button type="button" className="cx-kpi" disabled={!funil.fechados.length} onClick={() => setJanela({ recorte: 'receita', titulo: 'Receita fechada' })}>
                  <span className="cx-kpi-rot">Receita fechada</span><b className="cx-kpi-medio cx-verde">{funil.receita ? fmt(funil.receita) : '—'}</b>
                  {funil.fechados.length > 0 && <small>{funil.fechados.length} contrato(s) · ver lista</small>}
                </button>
                <div className="cx-kpi"><span className="cx-kpi-rot">Ticket médio</span><b className="cx-kpi-medio">{funil.ticket ? fmt(funil.ticket) : '—'}</b></div>
                <button type="button" className="cx-kpi" disabled={!funil.emPropostaLista.length} onClick={() => setJanela({ recorte: 'proposta', titulo: 'Em proposta' })}>
                  <span className="cx-kpi-rot">Em proposta</span><b className="cx-kpi-medio">{funil.emProposta ? fmt(funil.emProposta) : '—'}</b>
                  {funil.emPropostaLista.length > 0 && <small>{funil.emPropostaLista.length} lead(s) · ver lista</small>}
                </button>
              </div>
            </>
          )}

          <div className={ehAdmin ? 'cx-grafico-roi' : ''}>
            <div className="cx-grafico" role="img" aria-label="Leads por dia">
              <div className="cx-grafico-barras">
                {funil.serie.map((s) => (
                  <button key={s.de} type="button" className="cx-barra" title={`${s.rotulo}: ${s.n} lead(s)`} disabled={!s.n}
                    onClick={() => setJanela({ recorte: 'leads', titulo: `Entraram em ${s.rotulo}`, de: s.de, ate: s.ate })}>
                    <i style={{ height: `${(s.n / maxSerie) * 100}%` }} />
                  </button>
                ))}
              </div>
              <div className="cx-grafico-eixo">
                {funil.serie.map((s, i) => <span key={s.de}>{i % Math.max(1, Math.ceil(funil.serie.length / 8)) === 0 ? s.rotulo : ''}</span>)}
              </div>
            </div>
            {ehAdmin && (
              <div className="cx-kpi cx-roi">
                <span className="cx-kpi-rot">ROI <Dica titulo="ROI — retorno sobre o investimento" texto={funil.roi != null ? `(receita de tráfego − investido) ÷ investido. Cada R$ 1 investido voltou ${fmt(funil.roas ?? 0)}.` : 'Sem investimento rastreado neste período/aba.'} /></span>
                <b className={`cx-kpi-grande ${funil.roi == null ? '' : funil.roi >= 0 ? 'cx-verde' : 'cx-vermelho'}`}>{funil.roi != null ? `${funil.roi > 0 ? '+' : ''}${Math.round(funil.roi * 100)}%` : '—'}</b>
                <small>{funil.roas != null ? <>Cada R$ 1 investido voltou <b>{fmt(funil.roas)}</b></> : 'sem investimento rastreado'}</small>
                <div className="cx-roi-pe">
                  <p><button type="button" className="cx-roi-link" disabled={!funil.pagosFech} title={funil.pagosFech ? 'Ver de quem veio' : undefined} onClick={() => setJanela({ recorte: 'trafego', titulo: 'Receita de tráfego (ROI)' })}>Receita de tráfego</button><b>{fmt(funil.receitaTrafego)}</b></p>
                  <p><span>Investido</span><b>{funil.invest != null ? fmt(funil.invest) : '—'}</b></p>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* ============================================================ Consultas por profissional */}
        <section className="cx-card cx-dash-card">
          <div className="cx-dash-card-cab">
            <h2 className="cx-dash-titulo">
              <CalendarDays className="cx-ico" /> Consultas por profissional
              {cons.total.sem_status > 0 && (
                <CrmPopover rotulo="Aviso: consultas sem status" largura={300} gatilho={<span className="cx-aviso-sem"><AlertTriangle className="cx-ico" />{cons.total.sem_status}</span>}>
                  <b className="cx-pop-titulo">{cons.total.sem_status} consulta(s) sem status</b>
                  <span className="cx-pop-texto">A data já passou, mas continuam como "Agendada": ninguém marcou se foi realizada, se a família faltou ou se foi cancelada. Enquanto não atualizar, não entram como realizadas.</span>
                  <button type="button" className="cx-btn cx-btn-largo" onClick={() => abrirConsultas('Consultas sem status', filtro('sem_status'))}>Ver quais são</button>
                </CrmPopover>
              )}
            </h2>
            <SeletorPeriodo valor={faixaCons} onChange={setFaixaCons} />
          </div>

          <div className={`cx-kpis ${ehAdmin ? 'tres' : 'duas'}`}>
            <div className="cx-kpi">
              <span className="cx-kpi-rot">Consultas <Dica titulo="Agendadas | Realizadas" texto="Agendadas: todas as consultas marcadas no período (menos as canceladas). Realizadas: as que aconteceram." /></span>
              <span className="cx-kpi-duo grande">
                <button type="button" onClick={() => abrirConsultas('Consultas agendadas', cons.doPeriodo.filter((k) => k.status !== 'cancelada'))}><b>{cons.total.total - cons.total.cancelada}</b><small>agendadas</small></button>
                <button type="button" onClick={() => abrirConsultas('Consultas realizadas', filtro('realizada'))}><b className="cx-verde">{cons.total.realizada}</b><small>realizadas</small></button>
              </span>
            </div>
            <button type="button" className="cx-kpi" onClick={() => setJanela({ recorte: 'fechados_consulta', titulo: 'Fecharam acompanhamento' })}>
              <span className="cx-kpi-rot">Fechados <Dica titulo="Fechados" texto="Famílias com consulta realizada no período que fecharam o acompanhamento." /></span>
              <b className="cx-verde">{cons.total.fech}</b><small>acompanhamentos fechados</small>
            </button>
            {ehAdmin && (
              <div className="cx-kpi">
                <span className="cx-kpi-rot">Fechado (R$) <Dica titulo="Valor fechado" texto="Soma dos acompanhamentos fechados (valor fechado, ou o previsto se não houver) das famílias dessas consultas." /></span>
                <b>{fmt(cons.total.valor)}</b><small>{cons.total.fech ? `ticket ${fmt(cons.total.valor / cons.total.fech)}` : '—'}</small>
              </div>
            )}
          </div>

          {cons.linhas.length === 0 ? <p className="cx-vazio cx-centro">Nenhuma consulta no período.</p> : (
            <div className="crm-tabela-wrap">
              <table className="cx-tabela cx-tabela-compacta">
                <thead>
                  <tr>
                    <th>Profissional</th>
                    {([['realizada', 'Realiz.', 'Consultas realizadas.'], ['futuras', 'Futuras', 'Agendadas para depois de agora.'], ['sem_status', 'Sem status', 'Já passou e ninguém marcou o que aconteceu.'], ['faltou', 'Faltou', 'A família não compareceu.'], ['cancelada', 'Cancel.', 'Canceladas.'], ['fech', 'Fech.', 'Fecharam acompanhamento depois da consulta.']] as [string, string, string][])
                      .map(([k, l, d]) => <th key={k}><span className="cx-th-dica">{l}<Dica titulo={l} texto={d} /></span></th>)}
                    {ehAdmin && <th className="cx-dir">Fechado</th>}
                    {ehAdmin && <th className="cx-dir">Ticket</th>}
                  </tr>
                </thead>
                <tbody>
                  {cons.linhas.map((r) => (
                    <tr key={r.pid}>
                      <td className="nome">{r.nome}</td>
                      <td><button type="button" className="cx-num cx-verde" onClick={() => abrirConsultas(`Realizadas · ${r.nome}`, r.ks.filter((k) => k.status === 'realizada'))}>{r.realizada}</button></td>
                      <td><button type="button" className="cx-num" onClick={() => abrirConsultas(`Futuras · ${r.nome}`, r.ks.filter((k) => cons.situacao(k) === 'futuras'))}>{r.futuras}</button></td>
                      <td><button type="button" className={`cx-num ${r.sem_status ? 'cx-laranja' : ''}`} onClick={() => abrirConsultas(`Sem status · ${r.nome}`, r.ks.filter((k) => cons.situacao(k) === 'sem_status'))}>{r.sem_status}</button></td>
                      <td><button type="button" className="cx-num" onClick={() => abrirConsultas(`Faltou · ${r.nome}`, r.ks.filter((k) => k.status === 'faltou'))}>{r.faltou}</button></td>
                      <td><button type="button" className="cx-num cx-vermelho" onClick={() => abrirConsultas(`Canceladas · ${r.nome}`, r.ks.filter((k) => k.status === 'cancelada'))}>{r.cancelada}</button></td>
                      <td><span className="cx-num cx-verde">{r.fech}</span></td>
                      {ehAdmin && <td className="cx-dir">{r.valor ? fmt(r.valor) : '—'}</td>}
                      {ehAdmin && <td className="cx-dir cx-suave">{r.fech ? fmt(r.valor / r.fech) : '—'}</td>}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>Total</td><td>{cons.total.realizada}</td><td>{cons.total.futuras}</td><td>{cons.total.sem_status}</td><td>{cons.total.faltou}</td><td>{cons.total.cancelada}</td><td>{cons.total.fech}</td>
                    {ehAdmin && <td className="cx-dir">{fmt(cons.total.valor)}</td>}{ehAdmin && <td />}
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          <AgendaConsultas pendentes={cons.pendentes} proximas={cons.proximas} contatoPor={contatoPor} nomePessoa={nomePessoa}
            onAbrir={abrirFicha}
            onVerPendentes={() => abrirConsultas('Consultas sem status', cons.pendentes)}
            onVerProximas={() => abrirConsultas('Próximas consultas', cons.proximas)} />
        </section>
      </div>

      {janela && (
        <JanelaLeads titulo={janela.titulo} leads={leadsDaJanela} etapas={etapas} funis={funis} origens={origens} fmt={fmt}
          comTotal={ehAdmin && ['receita', 'proposta', 'trafego'].includes(janela.recorte)} aoFechar={() => setJanela(null)} />
      )}
      {lista && (
        <JanelaLarga titulo={lista.titulo} aoFechar={() => setLista(null)} cabecalho={<h2>{lista.titulo}<span>{consultasDaLista.length} {consultasDaLista.length === 1 ? 'consulta' : 'consultas'}</span></h2>}>
          {consultasDaLista.length === 0 ? <p className="lj-vazio">Nenhuma consulta neste recorte.</p> : (
            <ul className="lj-lista">
              {consultasDaLista.map((k) => {
                const sem = cons.situacao(k) === 'sem_status';
                const c = contatoPor[k.contato_id];
                return (
                  <li key={k.id} className={fichaAberta === k.contato_id ? 'sel' : ''}>
                    <div>
                      <b>{c?.nome ?? 'Contato'}</b>
                      <small>{[new Date(k.inicio).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }), c?.crianca_nome, k.profissional_id ? nomePessoa[k.profissional_id] : ''].filter(Boolean).join(' · ')}</small>
                      <span className="lj-selos">
                        <span className={`cx-tag ${sem || k.status === 'faltou' || k.status === 'cancelada' ? 'atencao' : k.status === 'realizada' ? 'boa' : 'info'}`}>{sem ? 'Sem status (já passou)' : STATUS_CONSULTA[k.status]}</span>
                        {ehAdmin && Number(k.valor ?? 0) > 0 && <em>{fmt(Number(k.valor))}</em>}
                      </span>
                    </div>
                    <button type="button" className="cx-btn" onClick={() => abrirFicha(k.contato_id)}>Ver ficha</button>
                  </li>
                );
              })}
            </ul>
          )}
        </JanelaLarga>
      )}
      {editarCustos && <CustosFixos custos={custos} aoFechar={() => { setEditarCustos(false); void carregar(); }} />}
    </div>
  );
};

// ------------------------------------------------------------------ agenda (o que precisa de ação e o que vem por aí)
const quando = (s: string) => {
  const d = new Date(s);
  const hoje = new Date().toDateString() === d.toDateString();
  return { dia: hoje ? 'Hoje' : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }), hora: d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), hoje };
};
const AgendaConsultas = ({ pendentes, proximas, contatoPor, nomePessoa, onAbrir, onVerPendentes, onVerProximas }: {
  pendentes: CrmConsulta[]; proximas: CrmConsulta[]; contatoPor: Record<string, CrmContato>; nomePessoa: Record<string, string>;
  onAbrir: (id: string) => void; onVerPendentes: () => void; onVerProximas: () => void;
}) => {
  const Linha = ({ k, pendente }: { k: CrmConsulta; pendente?: boolean }) => {
    const q = quando(k.inicio);
    const c = contatoPor[k.contato_id];
    return (
      <button type="button" className="cx-agenda-linha" onClick={() => onAbrir(k.contato_id)}>
        <span className={`cx-agenda-data ${pendente ? 'pendente' : q.hoje ? 'hoje' : ''}`}><small>{q.dia}</small><b>{q.hora}</b></span>
        <span className="cx-agenda-txt"><b>{c?.nome ?? 'Contato'}</b><small>{[c?.crianca_nome, k.profissional_id ? nomePessoa[k.profissional_id] : null].filter(Boolean).join(' → ') || '—'}</small></span>
      </button>
    );
  };
  if (!pendentes.length && !proximas.length) return null;
  return (
    <div className="cx-agenda">
      {pendentes.length > 0 && (
        <div>
          <p className="cx-agenda-cab laranja"><span><AlertTriangle className="cx-ico" /> AGUARDANDO STATUS · {pendentes.length}</span><button type="button" className="crm-link" onClick={onVerPendentes}>Ver todas</button></p>
          {pendentes.slice(0, 6).map((k) => <Linha key={k.id} k={k} pendente />)}
        </div>
      )}
      {proximas.length > 0 && (
        <div>
          <p className="cx-agenda-cab"><span><CalendarDays className="cx-ico" /> PRÓXIMAS · {proximas.length}</span><button type="button" className="crm-link" onClick={onVerProximas}>Ver todas</button></p>
          {proximas.slice(0, 6).map((k) => <Linha key={k.id} k={k} />)}
        </div>
      )}
    </div>
  );
};

// ------------------------------------------------------------------ custos fixos do "Investido"
const CustosFixos = ({ custos, aoFechar }: { custos: CrmCusto[]; aoFechar: () => void }) => {
  const [lista, setLista] = useState(custos);
  const [novo, setNovo] = useState({ nome: '', valor: '', inicio: iso(new Date()).slice(0, 7) });
  const [erro, setErro] = useState('');
  const salvarNovo = async () => {
    const valor = Number(novo.valor.replace(/\./g, '').replace(',', '.'));
    if (!novo.nome.trim() || !Number.isFinite(valor)) { setErro('Informe o nome e o valor por mês.'); return; }
    const { data, error } = await crm.from('crm_custos').insert({ nome: novo.nome.trim(), valor_mensal: valor, inicio: `${novo.inicio}-01` }).select('*').single();
    if (error || !data) { setErro('Não foi possível salvar.'); return; }
    setLista((l) => [...l, data as CrmCusto]); setNovo({ nome: '', valor: '', inicio: novo.inicio }); setErro('');
  };
  const encerrar = async (c: CrmCusto) => {
    const fim = `${iso(new Date()).slice(0, 7)}-01`;
    const { error } = await crm.from('crm_custos').update({ fim }).eq('id', c.id);
    if (!error) setLista((l) => l.map((x) => (x.id === c.id ? { ...x, fim } : x)));
  };
  const apagar = async (c: CrmCusto) => {
    if (!await confirmar(`Apagar "${c.nome}"? Some de todos os meses.`)) return;
    const { error } = await crm.from('crm_custos').delete().eq('id', c.id);
    if (!error) setLista((l) => l.filter((x) => x.id !== c.id));
  };
  return (
    <CrmJanela titulo="Custos fixos do Investido" aoFechar={aoFechar}>
      <p className="cx-dica-esq">Entram no Investido com o valor do mês (gestor de tráfego, social media, ferramentas…). Os anúncios da Meta e do Google entram sozinhos quando a conta está conectada.</p>
      <ul className="cx-lista-det">
        {lista.map((c) => (
          <li key={c.id} className="cx-custo">
            <span><b>{c.nome}</b><small>{brl(Number(c.valor_mensal))}/mês · desde {c.inicio.slice(5, 7)}/{c.inicio.slice(0, 4)}{c.fim ? ` até ${c.fim.slice(5, 7)}/${c.fim.slice(0, 4)}` : ''}</small></span>
            {!c.fim && <button type="button" className="crm-link" onClick={() => void encerrar(c)}>Encerrar</button>}
            <button type="button" className="crm-link" onClick={() => void apagar(c)}>Apagar</button>
          </li>
        ))}
        {lista.length === 0 && <li className="cx-vazio">Nenhum custo fixo.</li>}
      </ul>
      <div className="cx-form-grade">
        <label className="cx-campo"><span>Nome</span><input className="cx-input" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} placeholder="Ex.: Gestor de tráfego" maxLength={60} /></label>
        <label className="cx-campo"><span>Valor por mês (R$)</span><input className="cx-input" value={novo.valor} onChange={(e) => setNovo({ ...novo, valor: e.target.value })} inputMode="decimal" /></label>
        <label className="cx-campo"><span>A partir de</span><input className="cx-input" type="month" value={novo.inicio} onChange={(e) => setNovo({ ...novo, inicio: e.target.value })} /></label>
      </div>
      {erro && <p className="cx-erro">{erro}</p>}
      <div className="crm-form-acoes"><button type="button" className="cx-btn cheio" onClick={() => void salvarNovo()}>Adicionar custo</button></div>
    </CrmJanela>
  );
};

export default CrmDashboard;
