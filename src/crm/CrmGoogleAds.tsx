// CRM · Google Ads no modelo do CRM Solvenza. Tudo vem do que a função google-ads sincronizou
// (tabelas gads_*, de hora em hora), nunca da API ao vivo. Campanha oculta sai de todas as abas.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Eye, EyeOff, Info as InfoIco, Loader2, Monitor, Pin, RefreshCw, Search, Settings, Smartphone, XCircle,
} from 'lucide-react';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { CrmCabecalho } from './CrmUi';
import { chamarFuncao, crm } from './crmClient';
import { Carregando, Grafico } from './CrmMetaAds';
import { trocarDemo } from './demo/estado';
import './meta-ads.css';
import './google-ads.css';

// ------------------------------------------------------------------ tipos e contas
type M = { cost: number; impressions: number; clicks: number; conversions: number };
type Camp = { campaign_id: string; name: string | null; status: string | null; channel: string | null; hidden: boolean };
type Diario = M & { campaign_id: string; date: string };
type Grupo = { ad_group_id: string; campaign_id: string; name: string | null; status: string | null; cpc_bid: number | null };
type Texto = { text: string; pinned: string | null };
type Anuncio = {
  ad_group_id: string; ad_id: string; campaign_id: string; final_urls: string[]; headlines: Texto[]; descriptions: Texto[]; path1: string | null; path2: string | null;
  status: string | null; ad_strength: string | null; approval_status: string | null; policy_topics: { topic: string | null }[]; primary_status: string | null; primary_reasons: string[];
};
type AnuncioDia = M & { ad_group_id: string; ad_id: string };
type Palavra = { ad_group_id: string; criterion_id: string; campaign_id: string; text: string | null; match_type: string | null; negative: boolean; approval_status: string | null; quality_score: number | null; first_page_cpc: number | null; primary_status: string | null; primary_reasons: string[] };
type PalavraDia = M & { ad_group_id: string; criterion_id: string };
type Termo = M & { campaign_id: string; ad_group_id: string; search_term: string; status: string | null };
type Dispositivo = M & { campaign_id: string; device: string };
type Conversao = { conversion_action_id: string; name: string | null; status: string | null; primary_for_goal: boolean | null };
type Recurso = { level: string; owner_id: string; type: string; text: string | null; desc1: string | null; status: string | null };
type Dados = { camps: Camp[]; diario: Diario[]; grupos: Grupo[]; anuncios: Anuncio[]; anunciosDia: AnuncioDia[]; palavras: Palavra[]; palavrasDia: PalavraDia[]; termos: Termo[]; dispositivos: Dispositivo[]; conversoes: Conversao[]; recursos: Recurso[] };
type Estado = { conectado: boolean; ultimoSync: string | null; erroSync: string | null; dadosDesde: string | null; desconectadoEm: string | null };

const ZERO: M = { cost: 0, impressions: 0, clicks: 0, conversions: 0 };
const VAZIO: Dados = { camps: [], diario: [], grupos: [], anuncios: [], anunciosDia: [], palavras: [], palavrasDia: [], termos: [], dispositivos: [], conversoes: [], recursos: [] };
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const int = (v: number) => Math.round(v).toLocaleString('pt-BR');
const pct = (v: number) => `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
const dec = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const ctr = (m: M) => (m.impressions ? m.clicks / m.impressions : 0);
const cpc = (m: M) => (m.clicks ? m.cost / m.clicks : 0);
const soma = (l: M[]): M => l.reduce((a, r) => ({ cost: a.cost + r.cost, impressions: a.impressions + r.impressions, clicks: a.clicks + r.clicks, conversions: a.conversions + r.conversions }), { ...ZERO });
function agrupar<T extends M>(l: T[], k: (r: T) => string) {
  const m = new Map<string, M>();
  for (const r of l) { const a = m.get(k(r)) ?? { ...ZERO }; a.cost += r.cost; a.impressions += r.impressions; a.clicks += r.clicks; a.conversions += r.conversions; m.set(k(r), a); }
  return m;
}
const ymd = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d);
const hoje = () => ymd(new Date());
const dataBR = (s: string) => s.split('-').reverse().join('/');
type Periodo = '7d' | 'mes' | 'mes_passado' | '30d' | '90d' | 'custom';
type Faixa = { de: string; ate: string };
function faixaDe(p: Exclude<Periodo, 'custom'>): Faixa {
  const [y, m] = hoje().split('-').map(Number);
  if (p === 'mes') return { de: `${y}-${String(m).padStart(2, '0')}-01`, ate: hoje() };
  if (p === 'mes_passado') return { de: new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10), ate: new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10) };
  const dias = p === '7d' ? 7 : p === '30d' ? 30 : 90;
  return { de: ymd(new Date(Date.now() - (dias - 1) * 86_400_000)), ate: hoje() };
}

// ------------------------------------------------------------------ rótulos (códigos do Google → português)
const humano = (c: string | null | undefined) => (!c ? '—' : c.toLowerCase().replace(/_/g, ' ').replace(/^\w/, (x) => x.toUpperCase()));
const pick = (m: Record<string, string>, c: string | null | undefined) => (c && m[c]) || humano(c);
const statusRot = (c: string | null) => pick({ ENABLED: 'Ativo', PAUSED: 'Pausado', REMOVED: 'Removido' }, c);
const canalRot = (c: string | null) => pick({ SEARCH: 'Pesquisa', DISPLAY: 'Display', PERFORMANCE_MAX: 'Performance Max', VIDEO: 'Vídeo', DEMAND_GEN: 'Demand Gen', SHOPPING: 'Shopping', MULTI_CHANNEL: 'Multicanal' }, c);
const forcaRot = (c: string | null) => pick({ POOR: 'Ruim', AVERAGE: 'Média', GOOD: 'Boa', EXCELLENT: 'Excelente', PENDING: 'Pendente', NO_ADS: '—', UNSPECIFIED: '—', UNKNOWN: '—' }, c);
const forcaTom = (c: string | null) => (c === 'POOR' ? 'ruim' : c === 'AVERAGE' ? 'atencao' : c === 'GOOD' || c === 'EXCELLENT' ? 'boa' : 'neutro');
const aprovRot = (c: string | null) => pick({ APPROVED: 'Aprovado', APPROVED_LIMITED: 'Aprovado (limitado)', DISAPPROVED: 'Reprovado', AREA_OF_INTEREST_ONLY: 'Aprovado (só área de interesse)', UNKNOWN: '—', UNSPECIFIED: '—' }, c);
const aprovTom = (c: string | null) => (c === 'DISAPPROVED' ? 'ruim' : c === 'APPROVED_LIMITED' || c === 'AREA_OF_INTEREST_ONLY' ? 'atencao' : c === 'APPROVED' ? 'boa' : 'neutro');
const veicRot = (c: string | null) => pick({ ELIGIBLE: 'Qualificado', LIMITED: 'Qualificado (limitado)', NOT_ELIGIBLE: 'Não qualificado', PAUSED: 'Pausado', PENDING: 'Em análise', REMOVED: 'Removido', UNKNOWN: '—', UNSPECIFIED: '—' }, c);
const veicTom = (c: string | null) => (c === 'NOT_ELIGIBLE' ? 'ruim' : c === 'LIMITED' ? 'atencao' : c === 'ELIGIBLE' ? 'boa' : 'neutro');
const MOTIVOS: Record<string, string> = {
  CAMPAIGN_PAUSED: 'Campanha pausada', CAMPAIGN_REMOVED: 'Campanha removida', CAMPAIGN_ENDED: 'Campanha encerrada', CAMPAIGN_PENDING: 'Campanha ainda não começou',
  AD_GROUP_PAUSED: 'Grupo pausado', AD_GROUP_REMOVED: 'Grupo removido', AD_GROUP_AD_PAUSED: 'Anúncio pausado', AD_GROUP_AD_REMOVED: 'Anúncio removido',
  AD_GROUP_AD_DISAPPROVED: 'Reprovado pela política', AD_GROUP_AD_UNDER_REVIEW: 'Em análise pelo Google', AD_GROUP_AD_POOR_QUALITY: 'Baixa qualidade', AD_GROUP_AD_NO_ADS: 'Sem anúncios',
  AD_GROUP_AD_APPROVED_LABELED: 'Aprovado com restrição de política', AD_GROUP_AD_AREA_OF_INTEREST_ONLY: 'Só aparece na área de interesse', AD_GROUP_AD_UNDER_APPEAL: 'Em recurso',
  AD_GROUP_CRITERION_BELOW_FIRST_PAGE_BID: 'Abaixo do lance de 1ª página', AD_GROUP_CRITERION_RARELY_SERVED: 'Raramente veiculada (pouca busca)', AD_GROUP_CRITERION_LOW_QUALITY: 'Índice de qualidade baixo',
  AD_GROUP_CRITERION_PAUSED: 'Palavra-chave pausada', AD_GROUP_CRITERION_DISAPPROVED: 'Reprovada pela política', AD_GROUP_CRITERION_UNDER_REVIEW: 'Em análise pelo Google',
  AD_GROUP_CRITERION_PENDING_REVIEW: 'Aguardando análise', AD_GROUP_CRITERION_APPROVED_LABELED: 'Aprovada com restrição', HAS_ADS_LIMITED_BY_POLICY: 'Anúncios limitados pela política', HAS_ADS_DISAPPROVED: 'Anúncios reprovados',
};
const motivoRot = (c: string) => MOTIVOS[c] ?? humano(c.replace(/^AD_GROUP_(AD|CRITERION)_/, ''));
const POLITICAS: Record<string, string> = {
  MISLEADING_CONTENT: 'Conteúdo enganoso (afirmações não confiáveis)', UNRELIABLE_CLAIMS: 'Afirmações não confiáveis', DESTINATION_NOT_WORKING: 'Página de destino não funciona',
  DESTINATION_MISMATCH: 'Link não bate com o domínio do anúncio', TRADEMARKS_IN_AD_TEXT: 'Marca registrada no texto', PUNCTUATION: 'Pontuação ou símbolos fora do padrão',
  CAPITALIZATION: 'Maiúsculas fora do padrão', HEALTH_IN_PERSONALIZED_ADS: 'Saúde em anúncios personalizados (restrito)', MEDICAL_CLAIMS: 'Afirmações médicas',
};
const politicaRot = (c: string | null) => (c && POLITICAS[c]) || humano(c);
const correspRot = (c: string | null) => pick({ EXACT: 'Exata', PHRASE: 'Frase', BROAD: 'Ampla' }, c);
const palavraFmt = (t: string | null, m: string | null) => (!t ? '—' : m === 'EXACT' ? `[${t}]` : m === 'PHRASE' ? `"${t}"` : t);
const dispRot = (c: string) => pick({ MOBILE: 'Celular', DESKTOP: 'Computador', TABLET: 'Tablet', CONNECTED_TV: 'TV', OTHER: 'Outros' }, c);
const termoRot = (c: string | null) => pick({ ADDED: 'Virou palavra-chave', EXCLUDED: 'Negativado', ADDED_EXCLUDED: 'Adicionado e negativado', NONE: '—', UNKNOWN: '—', UNSPECIFIED: '—' }, c);

// ------------------------------------------------------------------ "i": o que é, o que fazer, de onde vem
type Exp = { t: string; o: string; r?: string; a?: string; f: string };
const G: Record<string, Exp> = {
  investimento: { t: 'Investimento', o: 'Quanto o Google cobrou no período. No Google Ads só se paga quando alguém clica no anúncio; aparecer não custa nada.', f: 'Do Google: coluna "Custo" do painel, somada dia a dia.' },
  impressoes: { t: 'Impressões', o: 'Quantas vezes o anúncio apareceu para alguém que pesquisou no Google.', f: 'Do Google: coluna "Impr." do painel.' },
  cliques: { t: 'Cliques', o: 'Quantas vezes clicaram no anúncio e foram para o site ou o WhatsApp. Cada clique é cobrado.', f: 'Do Google: coluna "Cliques" do painel.' },
  ctr: { t: 'CTR (taxa de cliques)', o: 'De cada 100 vezes que o anúncio apareceu, quantas pessoas clicaram.', r: 'Na rede de pesquisa: até 2% é fraco, de 3% a 6% é bom, acima de 6% é ótimo.', f: 'Calculado pelo CRM: cliques ÷ impressões.' },
  cpc: { t: 'CPC (custo por clique)', o: 'Quanto custou, em média, cada clique. O preço sai de um leilão entre quem anuncia na mesma busca.', r: 'Não existe valor certo: o que importa é o custo por conversão comparado ao valor de uma consulta.', f: 'Calculado pelo CRM: investimento ÷ cliques.' },
  conversoes: { t: 'Conversões', o: 'Quantas vezes, depois do clique, a pessoa fez o que importa: mandar mensagem, ligar ou enviar o formulário. É com esse número que o Google aprende quem atingir.', a: 'Se estiver zerado, veja a aba Problemas.', f: 'Do Google: coluna "Conversões", pelas ações de conversão configuradas na conta.' },
  custo_conversao: { t: 'Custo por conversão', o: 'Quanto custou cada conversão. É o custo por contato na visão do Google.', r: 'Compare com o custo por lead do Meta Ads para saber se o Google está caro ou barato.', f: 'Calculado pelo CRM: investimento ÷ conversões.' },
  dispositivo: { t: 'Dispositivo', o: 'Em qual aparelho a pessoa estava quando viu o anúncio.', f: 'Do Google: Segmentar › Dispositivo.' },
  grupo: { t: 'Grupo de anúncios', o: 'Dentro de cada campanha, anúncios e palavras-chave ficam em grupos, cada um com seu lance máximo por clique.', f: 'Do Google: estrutura da conta.' },
  veiculacao: { t: 'Situação de veiculação', o: 'Se o anúncio ou a palavra está aparecendo. "Limitado" aparece menos do que poderia; "Não qualificado" não aparece.', f: 'Do Google: coluna "Status" do painel.' },
  forca: { t: 'Força do anúncio', o: 'Nota que o Google dá para a variedade e a relevância dos títulos e descrições.', a: 'Use até 15 títulos e 4 descrições diferentes, com as palavras-chave do grupo.', f: 'Do Google: "Força do anúncio".' },
  aprovacao: { t: 'Aprovação', o: 'Se o anúncio passou nas políticas do Google. Saúde é um tema com regras próprias: afirmações de resultado podem limitar o anúncio.', f: 'Do Google: resumo de políticas do anúncio.' },
  previa: { t: 'Prévia', o: 'Como o anúncio aparece na busca. O Google alterna os títulos e descrições; aqui estão 3 combinações possíveis.', f: 'Montada pelo CRM com os textos do anúncio.' },
  correspondencia: { t: 'Correspondência', o: '[exata] aparece só para a busca igual ou muito próxima; "frase" quando a busca contém a ideia; ampla para buscas relacionadas.', f: 'Do Google: tipo de correspondência da palavra.' },
  negativas: { t: 'Palavras negativas', o: 'Buscas para as quais o anúncio NÃO deve aparecer (ex.: "receita", "grátis").', f: 'Do Google: palavras negativas do grupo.' },
  qualidade: { t: 'Índice de qualidade', o: 'Nota de 1 a 10 para o quanto anúncio, palavra e página combinam com a busca. Nota alta = clique mais barato.', f: 'Do Google: "Índice de qualidade".' },
  lance_1a_pagina: { t: 'Lance de 1ª página', o: 'Quanto o Google estima que a palavra precisa por clique para aparecer na primeira página.', f: 'Do Google: estimativa de lance.' },
  termos: { t: 'Termos de pesquisa', o: 'O que as pessoas digitaram quando o anúncio apareceu. Termo que gasta e não tem a ver com a clínica deve virar palavra negativa.', f: 'Do Google: relatório de termos de pesquisa.' },
  conversao_config: { t: 'Conversão configurada', o: 'Sem conversão configurada, o Google não sabe o que é um bom resultado e otimiza só por clique.', a: 'Configure no Google Ads uma conversão para o clique no WhatsApp e o envio do formulário do site.', f: 'Do Google: ações de conversão da conta.' },
};
const Info = ({ k }: { k: string }) => {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const f = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAberto(false); };
    document.addEventListener('mousedown', f); return () => document.removeEventListener('mousedown', f);
  }, [aberto]);
  const x = G[k]; if (!x) return null;
  return (
    <span className="ga-info" ref={ref}>
      <button type="button" aria-label={`O que é: ${x.t}`} aria-expanded={aberto} onClick={(e) => { e.stopPropagation(); setAberto((v) => !v); }}><InfoIco /></button>
      {aberto && (
        <span className="ga-info-caixa" role="dialog" onClick={(e) => e.stopPropagation()}>
          <b>{x.t}</b><span>{x.o}</span>
          {x.r && <span className="ga-info-ref"><b>Referência:</b> {x.r}</span>}
          {x.a && <span><b>O que fazer:</b> {x.a}</span>}
          <small><b>De onde vem:</b> {x.f}</small>
        </span>
      )}
    </span>
  );
};
const Pilula = ({ tom = 'neutro', children, title }: { tom?: string; children: ReactNode; title?: string }) => <span className={`ga-pil ${tom}`} title={title}>{children}</span>;
const Th = ({ children, k, n }: { children: ReactNode; k?: string; n?: boolean }) => <th className={n ? 'n' : undefined}><span className="ga-th">{children}{k && <Info k={k} />}</span></th>;
const CabMetricas = () => <><Th n k="impressoes">Impr.</Th><Th n k="cliques">Cliques</Th><Th n k="ctr">CTR</Th><Th n k="cpc">CPC</Th><Th n k="investimento">Investimento</Th><Th n k="conversoes">Conv.</Th></>;
const CelMetricas = ({ m }: { m: M }) => <><td className="n">{int(m.impressions)}</td><td className="n">{int(m.clicks)}</td><td className="n">{m.impressions ? pct(ctr(m)) : '—'}</td><td className="n">{m.clicks ? brl(cpc(m)) : '—'}</td><td className="n forte">{brl(m.cost)}</td><td className="n">{dec(m.conversions)}</td></>;
const Vazio = ({ children }: { children: ReactNode }) => <p className="ma-sem">{children}</p>;

// ------------------------------------------------------------------ dados
const num = <T extends M>(r: T): T => ({ ...r, cost: Number(r.cost), impressions: Number(r.impressions), clicks: Number(r.clicks), conversions: Number(r.conversions) });
async function todas<T>(tabela: string, cols: string, faixa?: Faixa): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < 50; i++) {
    let q = crm.from(tabela).select(cols);
    if (faixa) q = q.gte('date', faixa.de).lte('date', faixa.ate);
    const { data, error } = await q.range(i * 1000, i * 1000 + 999);
    if (error) throw new Error(`${tabela}: ${error.message}`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}
const memoria = new Map<string, Dados>();
function useDados(faixa: Faixa, ativo: boolean) {
  const chave = `${faixa.de}|${faixa.ate}`;
  const [dados, setDados] = useState<Dados>(() => memoria.get(chave) ?? VAZIO);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const carregar = useCallback(async () => {
    if (!ativo) return;
    if (memoria.has(chave)) setDados(memoria.get(chave)!); else setCarregando(true);
    try {
      const Mc = 'cost, impressions, clicks, conversions';
      const [camps, diario, grupos, anuncios, anunciosDia, palavras, palavrasDia, termos, dispositivos, conversoes, recursos] = await Promise.all([
        todas<Camp>('gads_campanhas', 'campaign_id, name, status, channel, hidden'),
        todas<Diario>('gads_diario', `campaign_id, date, ${Mc}`, faixa),
        todas<Grupo>('gads_grupos', 'ad_group_id, campaign_id, name, status, cpc_bid'),
        todas<Anuncio>('gads_anuncios', 'ad_group_id, ad_id, campaign_id, final_urls, headlines, descriptions, path1, path2, status, ad_strength, approval_status, policy_topics, primary_status, primary_reasons'),
        todas<AnuncioDia>('gads_anuncios_dia', `ad_group_id, ad_id, ${Mc}`, faixa),
        todas<Palavra>('gads_palavras', 'ad_group_id, criterion_id, campaign_id, text, match_type, negative, approval_status, quality_score, first_page_cpc, primary_status, primary_reasons'),
        todas<PalavraDia>('gads_palavras_dia', `ad_group_id, criterion_id, ${Mc}`, faixa),
        todas<Termo>('gads_termos', `campaign_id, ad_group_id, search_term, status, ${Mc}`, faixa),
        todas<Dispositivo>('gads_dispositivos', `campaign_id, device, ${Mc}`, faixa),
        todas<Conversao>('gads_conversoes', 'conversion_action_id, name, status, primary_for_goal'),
        todas<Recurso>('gads_recursos', 'level, owner_id, type, text, desc1, status'),
      ]);
      const n = (v: unknown) => (v == null ? null : Number(v));
      const d: Dados = {
        camps, anuncios, conversoes, recursos,
        grupos: grupos.map((g) => ({ ...g, cpc_bid: n(g.cpc_bid) })), palavras: palavras.map((k) => ({ ...k, first_page_cpc: n(k.first_page_cpc) })),
        diario: diario.map(num), anunciosDia: anunciosDia.map(num), palavrasDia: palavrasDia.map(num), termos: termos.map(num), dispositivos: dispositivos.map(num),
      };
      memoria.set(chave, d); setDados(d); setErro(null);
    } catch (e) { setErro(e instanceof Error ? e.message : 'Falha ao carregar.'); }
    setCarregando(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, ativo]);
  useEffect(() => { void carregar(); }, [carregar]);
  return { dados, setDados, carregando, erro, recarregar: carregar };
}

// ------------------------------------------------------------------ abas
const Kpis = ({ m, carregando }: { m: M; carregando: boolean }) => {
  const itens: [string, string, string][] = [
    ['Investimento', brl(m.cost), 'investimento'], ['Impressões', int(m.impressions), 'impressoes'], ['Cliques', int(m.clicks), 'cliques'],
    ['CTR', pct(ctr(m)), 'ctr'], ['CPC médio', m.clicks ? brl(cpc(m)) : '—', 'cpc'], ['Conversões', dec(m.conversions), 'conversoes'],
    ['Custo por conversão', m.conversions ? brl(m.cost / m.conversions) : '—', 'custo_conversao'],
  ];
  return (
    <div className="ga-kpis">
      {itens.map(([l, v, k], i) => <div key={l} className={`ma-kpi${i === 0 ? ' ga-destaque' : ''}`}><span className="ma-kpi-rot">{l} <Info k={k} /></span><b>{carregando ? '…' : v}</b></div>)}
    </div>
  );
};

const AbaVisao = ({ d, visivel, faixa, carregando }: { d: Dados; visivel: (id: string) => boolean; faixa: Faixa; carregando: boolean }) => {
  const diario = useMemo(() => d.diario.filter((x) => visivel(x.campaign_id)), [d.diario, visivel]);
  const tot = useMemo(() => soma(diario), [diario]);
  const porDia = useMemo(() => {
    const m = agrupar(diario, (x) => x.date); const out: { rot: string; barra: number; linha: number }[] = [];
    for (let t = new Date(`${faixa.de}T12:00:00Z`); t <= new Date(`${faixa.ate}T12:00:00Z`); t = new Date(t.getTime() + 86_400_000)) {
      const k = t.toISOString().slice(0, 10); const x = m.get(k);
      out.push({ rot: `${k.slice(8, 10)}/${k.slice(5, 7)}`, barra: Math.round((x?.cost ?? 0) * 100) / 100, linha: x?.clicks ?? 0 });
    }
    return out;
  }, [diario, faixa]);
  const disp = useMemo(() => [...agrupar(d.dispositivos.filter((x) => visivel(x.campaign_id)), (x) => x.device)].map(([device, m]) => ({ device, ...m })).sort((a, b) => b.cost - a.cost), [d.dispositivos, visivel]);
  return (
    <div className="ma-pilha">
      <Kpis m={tot} carregando={carregando} />
      <article className="cx-card">
        <h3 className="ma-h3">Investimento por dia <Info k="investimento" /></h3>
        <Grafico barra="Investimento" linha="Cliques" fmtBarra={brl} pontos={porDia} />
      </article>
      <article className="cx-card">
        <h3 className="ma-h3">Por dispositivo <Info k="dispositivo" /></h3>
        <p className="ma-sub">Onde as pessoas viram e clicaram no anúncio.</p>
        {disp.length === 0 ? <Vazio>{carregando ? 'Carregando…' : 'Nenhum dado no período.'}</Vazio> : (
          <div className="ma-rolagem"><table className="cx-tabela ma-tabela">
            <thead><tr><th>Dispositivo</th><Th n>Impr.</Th><Th n>Cliques</Th><Th n>CTR</Th><Th n>Investimento</Th><Th n>% do investimento</Th></tr></thead>
            <tbody>{disp.map((x) => <tr key={x.device}><td>{dispRot(x.device)}</td><td className="n">{int(x.impressions)}</td><td className="n">{int(x.clicks)}</td><td className="n">{x.impressions ? pct(ctr(x)) : '—'}</td><td className="n forte">{brl(x.cost)}</td><td className="n">{tot.cost ? pct(x.cost / tot.cost) : '—'}</td></tr>)}</tbody>
          </table></div>
        )}
      </article>
    </div>
  );
};

const AbaCampanhas = ({ d, carregando, podeEditar, aoOcultar }: { d: Dados; carregando: boolean; podeEditar: boolean; aoOcultar: (id: string, oculta: boolean) => void }) => {
  const [abertas, setAbertas] = useState<Set<string>>(new Set());
  const [verOcultas, setVerOcultas] = useState(false);
  const porCamp = useMemo(() => agrupar(d.diario, (x) => x.campaign_id), [d.diario]);
  const porGrupo = useMemo(() => agrupar(d.anunciosDia, (x) => x.ad_group_id), [d.anunciosDia]);
  const contar = (l: { ad_group_id: string }[]) => { const m = new Map<string, number>(); for (const x of l) m.set(x.ad_group_id, (m.get(x.ad_group_id) ?? 0) + 1); return m; };
  const qtdAn = useMemo(() => contar(d.anuncios), [d.anuncios]);
  const qtdPal = useMemo(() => contar(d.palavras.filter((k) => !k.negative)), [d.palavras]);
  const linhas = d.camps.filter((c) => !c.hidden && (porCamp.has(c.campaign_id) || c.status === 'ENABLED')).map((c) => ({ c, m: porCamp.get(c.campaign_id) ?? ZERO })).sort((a, b) => b.m.cost - a.m.cost);
  const ocultas = d.camps.filter((c) => c.hidden);
  const alternar = (id: string) => setAbertas((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <div className="ma-pilha">
      <article className="cx-card">
        <h3 className="ma-h3">Campanhas</h3>
        <p className="ma-sub">Clique numa campanha para ver os grupos de anúncios.{podeEditar ? ' Campanha que não interessa pode ser ocultada: ela sai de todos os números.' : ''}</p>
        {linhas.length === 0 ? <Vazio>{carregando ? 'Carregando…' : 'Nenhuma campanha no período.'}</Vazio> : (
          <div className="ma-rolagem"><table className="cx-tabela ma-tabela ga-tabela">
            <thead><tr><Th k="grupo">Campanha / grupo</Th><CabMetricas />{podeEditar && <th />}</tr></thead>
            <tbody>{linhas.map(({ c, m }) => {
              const grupos = d.grupos.filter((g) => g.campaign_id === c.campaign_id); const aberta = abertas.has(c.campaign_id);
              return (
                <Fragment key={c.campaign_id}>
                  <tr className="ga-clicavel" onClick={() => alternar(c.campaign_id)}>
                    <td><span className="ga-camp">{aberta ? <ChevronDown /> : <ChevronRight />}<span><b>{c.name || c.campaign_id}</b><small>{[canalRot(c.channel), statusRot(c.status), `${grupos.length} ${grupos.length === 1 ? 'grupo' : 'grupos'}`].join(' · ')}</small></span></span></td>
                    <CelMetricas m={m} />
                    {podeEditar && <td className="c"><button type="button" className="ma-ico" title="Ocultar esta campanha (sai dos números)" aria-label={`Ocultar ${c.name ?? ''}`} onClick={(e) => { e.stopPropagation(); aoOcultar(c.campaign_id, true); }}><EyeOff /></button></td>}
                  </tr>
                  {aberta && grupos.map((g) => (
                    <tr key={g.ad_group_id} className="ga-sub">
                      <td><span className="ga-grupo"><b>{g.name || g.ad_group_id}</b><small>{[statusRot(g.status), `${qtdAn.get(g.ad_group_id) ?? 0} anúncio(s)`, `${qtdPal.get(g.ad_group_id) ?? 0} palavra(s)-chave`].join(' · ')}</small></span></td>
                      <CelMetricas m={porGrupo.get(g.ad_group_id) ?? ZERO} />{podeEditar && <td />}
                    </tr>
                  ))}
                  {aberta && grupos.length === 0 && <tr className="ga-sub"><td colSpan={podeEditar ? 8 : 7}><small className="ma-sutil">Nenhum grupo ativo.</small></td></tr>}
                </Fragment>
              );
            })}</tbody>
          </table></div>
        )}
      </article>
      {ocultas.length > 0 && (
        <div className="ga-ocultas">
          <button type="button" className="ma-link" onClick={() => setVerOcultas((v) => !v)}><EyeOff aria-hidden="true" /> Campanhas ocultas ({ocultas.length}), fora dos números</button>
          {verOcultas && <ul>{ocultas.map((c) => <li key={c.campaign_id}><span>{c.name || c.campaign_id}</span>{podeEditar && <button type="button" className="cx-btn" onClick={() => aoOcultar(c.campaign_id, false)}><Eye aria-hidden="true" /> Mostrar de volta</button>}</li>)}</ul>}
        </div>
      )}
    </div>
  );
};

// combinações de títulos e descrições como o Google alterna (fixados ficam no lugar)
function combinar(l: Texto[], prefixo: 'HEADLINE' | 'DESCRIPTION', n: number, k: number) {
  const fixos: Texto[][] = Array.from({ length: n }, () => []); const livres: Texto[] = [];
  for (const t of l) { const m = t.pinned && new RegExp(`^${prefixo}_(\\d)$`).exec(t.pinned); const p = m ? Number(m[1]) - 1 : -1; if (p >= 0 && p < n) fixos[p].push(t); else livres.push(t); }
  const usados = new Set<string>(); const out: string[] = []; let cur = k * n;
  for (let p = 0; p < n; p++) {
    let txt: string | undefined;
    if (fixos[p].length) txt = fixos[p][k % fixos[p].length].text;
    else for (let i = 0; i < livres.length; i++) { const c = livres[(cur++) % livres.length].text; if (!usados.has(c)) { txt = c; break; } }
    if (txt) { usados.add(txt); out.push(txt); }
  }
  return out;
}
const recursosDo = (r: Recurso[], a: Anuncio, tipo: string) => {
  const at = r.filter((x) => x.type === tipo && x.status !== 'PAUSED');
  const g = at.filter((x) => x.level === 'ad_group' && x.owner_id === a.ad_group_id); if (g.length) return g;
  const c = at.filter((x) => x.level === 'campaign' && x.owner_id === a.campaign_id); if (c.length) return c;
  return at.filter((x) => x.level === 'account');
};
const host = (u?: string) => { try { return u ? new URL(u).host : ''; } catch { return u ?? ''; } };

const Previa = ({ modo, dominio, caminho, titulos, descricoes, frases, links }: { modo: 'celular' | 'computador'; dominio: string; caminho: string; titulos: string[]; descricoes: string[]; frases: string[]; links: string[] }) => (
  <div className={`ga-previa ${modo}`}>
    <div className="ga-previa-busca"><span className="ga-logo">Google</span><span className="ga-campo-busca"><Search aria-hidden="true" /></span></div>
    <p className="ga-patroc">Patrocinado</p>
    <div className="ga-site"><span className="ga-fav">{dominio.replace(/^www\./, '').charAt(0).toUpperCase() || 'G'}</span><span><b>{dominio || '—'}</b><small>{caminho}</small></span></div>
    <p className="ga-titulo-anuncio">{titulos.join(' - ') || '—'}</p>
    <p className="ga-desc">{[descricoes.join(' '), frases.slice(0, modo === 'celular' ? 2 : 4).join('. ')].filter(Boolean).join(' ')}</p>
    {links.length > 0 && <div className="ga-links">{links.slice(0, 4).map((l) => <span key={l}>{l}</span>)}</div>}
    <div className="ga-esq"><i /><i /><i /></div>
  </div>
);

const CartaoAnuncio = ({ a, m, modo, links, frases, onde }: { a: Anuncio; m: M; modo: 'celular' | 'computador'; links: string[]; frases: string[]; onde: string }) => {
  const [aberto, setAberto] = useState(false);
  const dominio = host(a.final_urls[0]); const caminho = [dominio, a.path1, a.path2].filter(Boolean).join(' › ');
  return (
    <article className="cx-card ga-anuncio">
      <div className="ma-linha-tit">
        <small className="ma-sutil">{onde}</small>
        <div className="ga-pils">
          <Pilula tom={a.status === 'ENABLED' ? 'boa' : 'neutro'}>{statusRot(a.status)}</Pilula>
          <span className="ga-th"><Pilula tom={veicTom(a.primary_status)}>{veicRot(a.primary_status)}</Pilula><Info k="veiculacao" /></span>
          <span className="ga-th"><Pilula tom={forcaTom(a.ad_strength)}>Força: {forcaRot(a.ad_strength)}</Pilula><Info k="forca" /></span>
          <span className="ga-th"><Pilula tom={aprovTom(a.approval_status)}>{aprovRot(a.approval_status)}</Pilula><Info k="aprovacao" /></span>
        </div>
      </div>
      {(a.policy_topics.length > 0 || a.primary_reasons.length > 0) && (
        <ul className="ga-motivos">
          {a.policy_topics.map((p, i) => <li key={`p${i}`} className="ruim">Política: {politicaRot(p.topic)}</li>)}
          {a.primary_reasons.map((r) => <li key={r}>{motivoRot(r)}</li>)}
        </ul>
      )}
      <div className="ga-previas">{[0, 1, 2].map((k) => <Previa key={k} modo={modo} dominio={dominio} caminho={caminho} titulos={combinar(a.headlines, 'HEADLINE', 3, k)} descricoes={combinar(a.descriptions, 'DESCRIPTION', 2, k)} frases={frases} links={links} />)}</div>
      <div className="ga-mini">
        {([['Impr.', int(m.impressions)], ['Cliques', int(m.clicks)], ['CTR', m.impressions ? pct(ctr(m)) : '—'], ['CPC', m.clicks ? brl(cpc(m)) : '—'], ['Invest.', brl(m.cost)], ['Conv.', dec(m.conversions)]] as [string, string][]).map(([l, v]) => <div key={l}><span>{l}</span><b>{v}</b></div>)}
      </div>
      <button type="button" className="ma-link ga-ver" onClick={() => setAberto((v) => !v)}>{aberto ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />} Ver os {a.headlines.length} títulos, {a.descriptions.length} descrições, {links.length} sitelinks e {frases.length} frases de destaque</button>
      {aberto && (
        <div className="ga-textos">
          {([['Títulos', a.headlines], ['Descrições', a.descriptions], ['Sitelinks', links.map((t) => ({ text: t, pinned: null }))], ['Frases de destaque', frases.map((t) => ({ text: t, pinned: null }))]] as [string, Texto[]][]).map(([t, l]) => (
            <div key={t}><b>{t} ({l.length})</b>{l.length === 0 ? <p className="ma-sutil">—</p> : <ol>{l.map((x, i) => <li key={i}>{x.text}{x.pinned && <Pin aria-label={`Fixado: ${x.pinned}`} />}</li>)}</ol>}</div>
          ))}
        </div>
      )}
      {a.final_urls[0] && <a className="ga-destino" href={a.final_urls[0]} target="_blank" rel="noopener noreferrer">Página de destino: {a.final_urls[0]}</a>}
    </article>
  );
};

const AbaAnuncios = ({ d, visivel, carregando }: { d: Dados; visivel: (id: string) => boolean; carregando: boolean }) => {
  const [modo, setModo] = useState<'celular' | 'computador'>('celular');
  const porAn = useMemo(() => agrupar(d.anunciosDia, (x) => `${x.ad_group_id}:${x.ad_id}`), [d.anunciosDia]);
  const campNome = useMemo(() => new Map(d.camps.map((c) => [c.campaign_id, c.name])), [d.camps]);
  const grupoNome = useMemo(() => new Map(d.grupos.map((g) => [g.ad_group_id, g.name])), [d.grupos]);
  const lista = d.anuncios.filter((a) => visivel(a.campaign_id)).map((a) => ({ a, m: porAn.get(`${a.ad_group_id}:${a.ad_id}`) ?? ZERO })).sort((x, y) => y.m.cost - x.m.cost || y.m.impressions - x.m.impressions);
  if (!lista.length) return <article className="cx-card"><Vazio>{carregando ? 'Carregando…' : 'Nenhum anúncio nas campanhas visíveis.'}</Vazio></article>;
  return (
    <div className="ma-pilha">
      <div className="ma-linha-tit">
        <p className="ma-sub ga-th">{lista.length} anúncio(s) · como aparecem no Google <Info k="previa" /></p>
        <div className="cx-abas-pilula" role="group" aria-label="Ver como">
          <button type="button" className={modo === 'celular' ? 'ativo' : ''} onClick={() => setModo('celular')}><Smartphone aria-hidden="true" /> Celular</button>
          <button type="button" className={modo === 'computador' ? 'ativo' : ''} onClick={() => setModo('computador')}><Monitor aria-hidden="true" /> Computador</button>
        </div>
      </div>
      {lista.map(({ a, m }) => (
        <CartaoAnuncio key={`${a.ad_group_id}:${a.ad_id}`} a={a} m={m} modo={modo} onde={`${campNome.get(a.campaign_id) ?? a.campaign_id} › ${grupoNome.get(a.ad_group_id) ?? a.ad_group_id}`}
          links={recursosDo(d.recursos, a, 'SITELINK').map((r) => r.text).filter(Boolean) as string[]} frases={recursosDo(d.recursos, a, 'CALLOUT').map((r) => r.text).filter(Boolean) as string[]} />
      ))}
    </div>
  );
};

const AbaPalavras = ({ d, visivel, carregando }: { d: Dados; visivel: (id: string) => boolean; carregando: boolean }) => {
  const [busca, setBusca] = useState(''); const [negativas, setNegativas] = useState(false);
  const porPal = useMemo(() => agrupar(d.palavrasDia, (x) => `${x.ad_group_id}:${x.criterion_id}`), [d.palavrasDia]);
  const grupoNome = useMemo(() => new Map(d.grupos.map((g) => [g.ad_group_id, g.name])), [d.grupos]);
  const todasP = d.palavras.filter((k) => visivel(k.campaign_id));
  const q = busca.trim().toLowerCase();
  const linhas = todasP.filter((k) => k.negative === negativas && (!q || (k.text ?? '').toLowerCase().includes(q))).map((k) => ({ k, m: porPal.get(`${k.ad_group_id}:${k.criterion_id}`) ?? ZERO })).sort((a, b) => b.m.cost - a.m.cost || b.m.impressions - a.m.impressions);
  return (
    <article className="cx-card">
      <div className="ma-linha-tit">
        <h3 className="ma-h3">{negativas ? 'Palavras-chave negativas' : 'Palavras-chave'} ({linhas.length}) <Info k={negativas ? 'negativas' : 'correspondencia'} /></h3>
        <div className="ma-acoes">
          <input className="cx-input ma-curto" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar palavra…" aria-label="Buscar palavra" />
          <label className="ga-chk"><input type="checkbox" checked={negativas} onChange={(e) => setNegativas(e.target.checked)} /> Negativas ({todasP.filter((k) => k.negative).length})</label>
        </div>
      </div>
      {!negativas && <p className="ma-sub"><b>Índice de qualidade</b> (1 a 10): o Google só calcula depois de volume suficiente; "—" é ainda sem dados. <b>Lance de 1ª página</b>: quanto a palavra precisa para aparecer na primeira página.</p>}
      {linhas.length === 0 ? <Vazio>{carregando ? 'Carregando…' : 'Nenhuma palavra-chave.'}</Vazio> : (
        <div className="ma-rolagem"><table className="cx-tabela ma-tabela ga-tabela">
          <thead><tr><th>Palavra-chave</th><Th k="correspondencia">Correspondência</Th>{!negativas && <><Th k="veiculacao">Situação</Th><Th k="qualidade">Qualidade</Th><Th n k="lance_1a_pagina">Lance 1ª pág.</Th><CabMetricas /></>}</tr></thead>
          <tbody>{linhas.map(({ k, m }) => {
            const abaixo = k.primary_reasons.includes('AD_GROUP_CRITERION_BELOW_FIRST_PAGE_BID');
            const sit = abaixo && (!k.primary_status || k.primary_status === 'UNKNOWN') ? 'LIMITED' : k.primary_status;
            return (
              <tr key={`${k.ad_group_id}:${k.criterion_id}`}>
                <td><span className="ga-grupo"><b>{palavraFmt(k.text, k.match_type)}</b><small>{grupoNome.get(k.ad_group_id) ?? k.ad_group_id}</small></span></td>
                <td>{correspRot(k.match_type)}</td>
                {!negativas && <>
                  <td><Pilula tom={veicTom(sit)}>{veicRot(sit)}</Pilula>{k.primary_reasons.map((r) => <small key={r} className="ga-motivo">{motivoRot(r)}{r === 'AD_GROUP_CRITERION_BELOW_FIRST_PAGE_BID' && k.first_page_cpc ? `: precisa de ${brl(k.first_page_cpc)}` : ''}</small>)}</td>
                  <td className="c">{k.quality_score ? <Pilula tom={k.quality_score >= 7 ? 'boa' : k.quality_score >= 5 ? 'atencao' : 'ruim'}>{k.quality_score}/10</Pilula> : '—'}</td>
                  <td className="n">{k.first_page_cpc ? brl(k.first_page_cpc) : '—'}</td>
                  <CelMetricas m={m} />
                </>}
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
    </article>
  );
};

const AbaTermos = ({ d, visivel, carregando }: { d: Dados; visivel: (id: string) => boolean; carregando: boolean }) => {
  const [busca, setBusca] = useState('');
  const grupoNome = useMemo(() => new Map(d.grupos.map((g) => [g.ad_group_id, g.name])), [d.grupos]);
  const linhas = useMemo(() => {
    const m = new Map<string, { termo: string; grupo: string; status: string | null; m: M }>();
    for (const t of d.termos) {
      if (!visivel(t.campaign_id)) continue;
      const k = `${t.ad_group_id}\u0001${t.search_term}`; const c = m.get(k) ?? { termo: t.search_term, grupo: t.ad_group_id, status: t.status, m: { ...ZERO } };
      c.m.cost += t.cost; c.m.impressions += t.impressions; c.m.clicks += t.clicks; c.m.conversions += t.conversions; if (t.status) c.status = t.status; m.set(k, c);
    }
    const q = busca.trim().toLowerCase();
    return [...m.values()].filter((r) => !q || r.termo.toLowerCase().includes(q)).sort((a, b) => b.m.cost - a.m.cost || b.m.impressions - a.m.impressions);
  }, [d.termos, visivel, busca]);
  return (
    <article className="cx-card">
      <div className="ma-linha-tit">
        <h3 className="ma-h3">Termos de pesquisa ({linhas.length}) <Info k="termos" /></h3>
        <input className="cx-input ma-curto" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar termo…" aria-label="Buscar termo" />
      </div>
      <p className="ma-sub">O que as pessoas <b>digitaram</b> no Google quando o anúncio apareceu. Termo que gasta e não tem relação com a clínica (ex.: "receita de papinha", "curso de nutrição") deve virar <b>palavra-chave negativa</b> no Google Ads: é dinheiro indo embora.</p>
      {linhas.length === 0 ? <Vazio>{carregando ? 'Carregando…' : 'Nenhum termo no período.'}</Vazio> : (
        <div className="ma-rolagem"><table className="cx-tabela ma-tabela ga-tabela">
          <thead><tr><th>Termo pesquisado</th><th>Situação</th><CabMetricas /></tr></thead>
          <tbody>{linhas.map((r) => (
            <tr key={`${r.grupo}:${r.termo}`}>
              <td><span className="ga-grupo"><b>{r.termo}</b><small>{grupoNome.get(r.grupo) ?? r.grupo}</small></span></td>
              <td>{r.status && r.status !== 'NONE' ? <Pilula tom={r.status === 'EXCLUDED' ? 'neutro' : 'boa'}>{termoRot(r.status)}</Pilula> : '—'}</td>
              <CelMetricas m={r.m} />
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </article>
  );
};

type Sev = 'ruim' | 'atencao' | 'info';
type Problema = { sev: Sev; titulo: string; detalhe: ReactNode; info: string; prova?: ReactNode; itens?: ReactNode[] };
const AbaProblemas = ({ d, visivel, faixa, carregando }: { d: Dados; visivel: (id: string) => boolean; faixa: Faixa; carregando: boolean }) => {
  // contatos do CRM marcados com origem "Google" no período: cruzam com as conversões do Google
  const [doGoogle, setDoGoogle] = useState<number | null>(null);
  useEffect(() => {
    let vivo = true;
    void (async () => {
      const { data: o } = await crm.from('crm_origens').select('id').ilike('nome', 'google%');
      const ids = (o ?? []).map((x: { id: string }) => x.id);
      if (!ids.length) { if (vivo) setDoGoogle(0); return; }
      const { count } = await crm.from('crm_contatos').select('id', { count: 'exact', head: true }).in('origem_id', ids).gte('created_at', `${faixa.de}T00:00:00-03:00`).lte('created_at', `${faixa.ate}T23:59:59-03:00`);
      if (vivo) setDoGoogle(count ?? 0);
    })();
    return () => { vivo = false; };
  }, [faixa.de, faixa.ate]);
  const { problemas, ocultos } = useMemo(() => {
    const out: Problema[] = [];
    const campNome = new Map(d.camps.map((c) => [c.campaign_id, c.name ?? c.campaign_id]));
    const grupo = new Map(d.grupos.map((g) => [g.ad_group_id, g]));
    const onde = (c: string, g: string) => `${campNome.get(c) ?? c} › ${grupo.get(g)?.name ?? g}`;
    const per = `${dataBR(faixa.de)} a ${dataBR(faixa.ate)}`;
    const tot = soma(d.diario.filter((x) => visivel(x.campaign_id)));
    const ativas = d.conversoes.filter((c) => c.status === 'ENABLED');
    const nomes = (ativas.some((c) => c.primary_for_goal) ? ativas.filter((c) => c.primary_for_goal) : ativas).map((c) => `${c.name ?? c.conversion_action_id}${c.primary_for_goal ? ' (principal)' : ''}`);
    const prova = (
      <ul>
        <li>Google, {per}: <b>{int(tot.clicks)}</b> cliques · <b>{dec(tot.conversions)}</b> conversões</li>
        <li>CRM, mesmo período: <b>{doGoogle ?? '…'}</b> contato(s) com origem "Google"</li>
        {nomes.length > 0 && <li>Conversão configurada no Google: {nomes.join('; ')}</li>}
      </ul>
    );
    if (ativas.length === 0) out.push({ sev: 'ruim', titulo: 'Nenhuma conversão configurada', info: 'conversao_config', detalhe: 'O Google não sabe o que é um bom resultado para a clínica.', prova });
    else if (tot.clicks > 0 && tot.conversions === 0 && doGoogle !== null) {
      if (doGoogle > 0) out.push({ sev: 'ruim', titulo: `${doGoogle} contato(s) vieram do Google, mas o Google não foi avisado`, info: 'conversao_config', detalhe: 'O Google não sabe que o clique virou contato e não consegue otimizar a campanha.', prova });
      else out.push({ sev: 'atencao', titulo: `${int(tot.clicks)} cliques e nenhum contato no período`, info: 'conversoes', detalhe: 'Nem o Google contou conversão, nem o CRM recebeu contato com origem Google. Um teste no site mostra se o problema é a página ou o botão de contato.', prova });
    }
    let ocultosN = 0;
    for (const a of d.anuncios) {
      const ach: Problema[] = []; const lugar = onde(a.campaign_id, a.ad_group_id); const top = a.policy_topics.map((p) => politicaRot(p.topic));
      if (a.approval_status === 'DISAPPROVED') ach.push({ sev: 'ruim', titulo: 'Anúncio reprovado pela política do Google', info: 'aprovacao', detalhe: lugar, itens: top });
      else if (a.approval_status === 'APPROVED_LIMITED' || top.length) ach.push({ sev: 'atencao', titulo: 'Anúncio limitado pela política do Google', info: 'aprovacao', detalhe: lugar, itens: top });
      const reais = a.primary_reasons.filter((r) => !['CAMPAIGN_PAUSED', 'AD_GROUP_PAUSED', 'AD_GROUP_AD_PAUSED', 'AD_GROUP_AD_APPROVED_LABELED'].includes(r));
      if (a.primary_status === 'NOT_ELIGIBLE' && reais.length) ach.push({ sev: 'ruim', titulo: 'Anúncio não está sendo veiculado', info: 'veiculacao', detalhe: lugar, itens: reais.map(motivoRot) });
      if (a.status === 'ENABLED' && (a.ad_strength === 'POOR' || a.ad_strength === 'AVERAGE')) ach.push({ sev: a.ad_strength === 'POOR' ? 'atencao' : 'info', titulo: `Força do anúncio: ${forcaRot(a.ad_strength)}`, info: 'forca', detalhe: lugar, prova: <>Hoje o anúncio tem <b>{a.headlines.length}</b> títulos (máximo 15) e <b>{a.descriptions.length}</b> descrições (máximo 4).</> });
      if (visivel(a.campaign_id)) out.push(...ach); else ocultosN += ach.length;
    }
    const impr = agrupar(d.palavrasDia, (m) => `${m.ad_group_id}:${m.criterion_id}`);
    const at = d.palavras.filter((k) => !k.negative && visivel(k.campaign_id));
    const ip = (k: Palavra) => impr.get(`${k.ad_group_id}:${k.criterion_id}`)?.impressions ?? 0;
    const topo = [...at].sort((a, b) => ip(b) - ip(a)).filter((k) => ip(k) > 0).slice(0, 3);
    const abaixo: ReactNode[] = [], raras: ReactNode[] = [], baixa: ReactNode[] = [], reprov: ReactNode[] = []; let lance: number | null = null;
    for (const k of at) {
      const nome = palavraFmt(k.text, k.match_type);
      if (k.primary_reasons.includes('AD_GROUP_CRITERION_BELOW_FIRST_PAGE_BID')) { lance = grupo.get(k.ad_group_id)?.cpc_bid ?? lance; abaixo.push(<>{nome}: precisa de <b>{k.first_page_cpc ? brl(k.first_page_cpc) : '?'}</b> · {int(ip(k))} impressões no período</>); }
      if (k.primary_reasons.includes('AD_GROUP_CRITERION_RARELY_SERVED')) raras.push(<>{nome}: <b>{int(ip(k))}</b> impressões no período</>);
      if (k.primary_reasons.includes('AD_GROUP_CRITERION_LOW_QUALITY')) baixa.push(<>{nome}{k.quality_score ? `: nota ${k.quality_score}/10` : ''}</>);
      if (k.approval_status === 'DISAPPROVED' || k.primary_reasons.includes('AD_GROUP_CRITERION_DISAPPROVED')) reprov.push(nome);
    }
    if (reprov.length) out.push({ sev: 'ruim', titulo: `${reprov.length} palavra(s)-chave reprovada(s)`, info: 'veiculacao', detalhe: 'Não aparecem até serem corrigidas no Google Ads.', itens: reprov });
    if (abaixo.length) out.push({ sev: 'atencao', titulo: `${abaixo.length} palavra(s)-chave abaixo do lance de 1ª página`, info: 'lance_1a_pagina', detalhe: 'Com o lance atual elas quase não aparecem na primeira página do Google.', prova: <>Lance máximo por clique do grupo hoje: <b>{lance ? brl(lance) : '—'}</b>.</>, itens: abaixo });
    if (baixa.length) out.push({ sev: 'atencao', titulo: `${baixa.length} palavra(s)-chave com índice de qualidade baixo`, info: 'qualidade', detalhe: 'O anúncio e a página de destino não combinam bem com a busca.', itens: baixa });
    if (raras.length) out.push({ sev: 'info', titulo: `${raras.length} palavra(s)-chave raramente veiculadas`, info: 'termos', detalhe: 'Quase ninguém pesquisa esses termos; é o Google que classifica assim, pelo volume de buscas.', prova: topo.length ? <>As que mais apareceram: {topo.map((k, i) => <span key={i}>{i ? '; ' : ''}{palavraFmt(k.text, k.match_type)} = <b>{int(ip(k))}</b></span>)}.</> : undefined, itens: raras });
    const ordem: Record<Sev, number> = { ruim: 0, atencao: 1, info: 2 };
    return { problemas: out.sort((a, b) => ordem[a.sev] - ordem[b.sev]), ocultos: ocultosN };
  }, [d, visivel, faixa, doGoogle]);
  if (carregando) return <Carregando texto="Carregando…" />;
  const Ico = { ruim: XCircle, atencao: AlertTriangle, info: InfoIco };
  return (
    <div className="ma-pilha">
      {problemas.length === 0 ? <article className="cx-card"><p className="ga-tudo-ok"><CheckCircle2 aria-hidden="true" /> Nenhum problema nas campanhas visíveis.</p></article> : problemas.map((p, i) => {
        const I = Ico[p.sev];
        return (
          <div key={i} className={`ga-problema ${p.sev}`}>
            <I aria-hidden="true" />
            <div>
              <p className="ga-th"><b>{p.titulo}</b> <Info k={p.info} /></p>
              <p className="ma-sub">{p.detalhe}</p>
              {p.prova && <div className="ga-prova">{p.prova}</div>}
              {p.itens && p.itens.length > 0 && <ul className="ga-itens">{p.itens.map((t, j) => <li key={j}>{t}</li>)}</ul>}
            </div>
          </div>
        );
      })}
      {ocultos > 0 && <p className="ma-sutil">+ {ocultos} problema(s) em campanhas ocultas (não listados).</p>}
    </div>
  );
};

// ------------------------------------------------------------------ página
const ABAS = [['visao', 'Visão geral'], ['campanhas', 'Campanhas'], ['anuncios', 'Anúncios'], ['palavras', 'Palavras-chave'], ['termos', 'Termos de pesquisa'], ['problemas', 'Problemas']] as const;
type Aba = typeof ABAS[number][0];
const tempo = (iso: string) => { const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000); if (min < 1) return 'agora'; if (min < 60) return `há ${min} min`; const h = Math.round(min / 60); return h < 24 ? `há ${h} h` : new Date(iso).toLocaleString('pt-BR'); };

const CrmGoogleAds = () => {
  const { ehAdmin } = useNpAuth();
  const [estado, setEstado] = useState<Estado | null>(null);
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [aba, setAbaE] = useState<Aba>(() => { const a = new URLSearchParams(window.location.search).get('aba'); return (ABAS.some(([id]) => id === a) ? a : 'visao') as Aba; });
  const [rascunho, setRascunho] = useState<Faixa>(() => faixaDe('mes'));
  const [custom, setCustom] = useState<Faixa>(() => faixaDe('mes'));
  const [buscando, setBuscando] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const faixa = useMemo(() => (periodo === 'custom' ? custom : faixaDe(periodo)), [periodo, custom]);
  const conectadoOuDados = !!estado && (estado.conectado || !!estado.ultimoSync);
  const { dados, setDados, carregando, erro, recarregar } = useDados(faixa, conectadoOuDados);

  const setAba = (a: Aba) => { setAbaE(a); const p = new URLSearchParams(window.location.search); p.set('aba', a); window.history.replaceState(null, '', `${window.location.pathname}?${p}`); };
  const carregarEstado = useCallback(async () => {
    const r = await chamarFuncao<Estado>('google-ads', { action: 'estado' });
    setEstado(r.data ?? { conectado: false, ultimoSync: null, erroSync: r.error ?? null, dadosDesde: null, desconectadoEm: null });
  }, []);
  useEffect(() => { void carregarEstado(); }, [carregarEstado]);

  const atualizar = async () => {
    setSincronizando(true); setMsg(null);
    const r = await chamarFuncao<{ ok: boolean; de: string; ate: string }>('google-ads', { action: 'sincronizar' });
    setSincronizando(false);
    setMsg(r.error ? { ok: false, t: r.error } : { ok: true, t: `Google Ads atualizado: ${dataBR(r.data!.de)} a ${dataBR(r.data!.ate)}.` });
    memoria.clear(); await Promise.all([carregarEstado(), recarregar()]);
  };
  // período personalizado antes do que o CRM já tem: busca no Google antes de mostrar (nunca mostra período incompleto)
  const aplicar = async () => {
    const { de, ate } = rascunho; const h = hoje();
    if (!de || !ate) { setMsg({ ok: false, t: 'Escolha as duas datas.' }); return; }
    if (de > ate) { setMsg({ ok: false, t: 'A data inicial é depois da final.' }); return; }
    const fim = ate > h ? h : ate; const cob = estado?.dadosDesde ?? null;
    if (!cob || de < cob) {
      setBuscando(true); setMsg(null);
      const r = await chamarFuncao('google-ads', { action: 'sincronizar_periodo', de, ate: cob && fim >= cob ? cob : fim });
      setBuscando(false);
      if (r.error) { setMsg({ ok: false, t: `Não foi possível buscar o período no Google: ${r.error}` }); return; }
      memoria.clear(); await carregarEstado();
    }
    setCustom({ de, ate: fim });
  };
  const ocultar = async (id: string, hidden: boolean) => {
    setDados((d) => ({ ...d, camps: d.camps.map((c) => (c.campaign_id === id ? { ...c, hidden } : c)) })); // na hora
    const { error } = await crm.from('gads_campanhas').update({ hidden }).eq('campaign_id', id);
    if (error) { setMsg({ ok: false, t: `Não foi possível salvar: ${error.message}` }); memoria.clear(); void recarregar(); return; }
    memoria.clear();
    setMsg({ ok: true, t: hidden ? 'Campanha oculta: saiu dos números.' : 'Campanha de volta aos números.' });
  };
  const camp = useMemo(() => new Map(dados.camps.map((c) => [c.campaign_id, c])), [dados.camps]);
  const visivel = useCallback((id: string) => { const c = camp.get(id); return !!c && !c.hidden; }, [camp]);

  return (
    <div className="ma">
      <CrmCabecalho titulo="Google Ads" enfase="" sub={`${dataBR(faixa.de)} a ${dataBR(faixa.ate)} · ${estado?.ultimoSync ? `atualizado ${tempo(estado.ultimoSync)} · sincroniza de hora em hora` : 'ainda não sincronizado'}`}
        acoes={(
          <div className="ma-acoes">
            <select className="cx-input ma-curto" value={periodo} onChange={(e) => setPeriodo(e.target.value as Periodo)} aria-label="Período">
              <option value="7d">Últimos 7 dias</option><option value="mes">Este mês</option><option value="mes_passado">Mês passado</option>
              <option value="30d">Últimos 30 dias</option><option value="90d">Últimos 90 dias</option><option value="custom">Personalizado</option>
            </select>
            {periodo === 'custom' && (
              <span className="ma-datas">
                <input className="cx-input" type="date" value={rascunho.de} max={hoje()} onChange={(e) => setRascunho((r) => ({ ...r, de: e.target.value }))} aria-label="Data inicial" />
                <span>até</span>
                <input className="cx-input" type="date" value={rascunho.ate} max={hoje()} onChange={(e) => setRascunho((r) => ({ ...r, ate: e.target.value }))} aria-label="Data final" />
                <button type="button" className="cx-btn cheio" onClick={() => void aplicar()} disabled={buscando}>{buscando ? 'Buscando no Google…' : 'Aplicar'}</button>
              </span>
            )}
            {estado?.conectado && <button type="button" className="cx-btn" onClick={() => void atualizar()} disabled={sincronizando}>{sincronizando ? <Loader2 className="ma-gira" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />} Atualizar agora</button>}
          </div>
        )} />

      {estado === null ? <Carregando texto="Carregando…" /> : !conectadoOuDados ? (
        <article className="cx-card ma-vazio">
          <Settings aria-hidden="true" />
          <h3>O Google Ads ainda não está conectado ao CRM</h3>
          <p>A conexão é feita com a conta do Google que administra os anúncios da Sabrine. Depois de conectar, o CRM traz os últimos 90 dias e atualiza sozinho de hora em hora.</p>
          {ehAdmin ? <Link className="cx-btn cheio" to="/crm/config/integracoes?aba=google">Conectar em Integrações</Link> : <p>Peça à administração para conectar.</p>}
          {ehAdmin && <button type="button" className="cx-btn vazado" onClick={() => trocarDemo(true)}>Ver com dados de exemplo</button>}
        </article>
      ) : (
        <>
          {estado.desconectadoEm && (
            <div className="ga-problema ruim">
              <AlertTriangle aria-hidden="true" />
              <div>
                <p><b>Google Ads desconectado desde {new Date(estado.desconectadoEm).toLocaleString('pt-BR')}.</b> O Google cortou a autorização do CRM. Os números abaixo continuam salvos, mas pararam de atualizar. Ao reconectar, o CRM busca tudo o que ficou para trás.</p>
                {ehAdmin && <Link className="cx-btn" to="/crm/config/integracoes?aba=google">Reconectar</Link>}
              </div>
            </div>
          )}
          {!estado.desconectadoEm && (estado.erroSync || erro) && <p className="cx-erro" role="alert"><b>{erro ? 'Falha ao carregar:' : 'A última atualização falhou:'}</b> {erro ?? estado.erroSync}</p>}
          {msg && <p className={msg.ok ? 'ma-ok' : 'cx-erro'} role="status">{msg.t}</p>}
          <nav className="cx-abas" aria-label="Seções do Google Ads">
            {ABAS.map(([id, rot]) => <a key={id} href={`?aba=${id}`} className={aba === id ? 'ativo' : ''} onClick={(e) => { e.preventDefault(); setAba(id); }}>{rot}</a>)}
          </nav>
          {aba === 'visao' && <AbaVisao d={dados} visivel={visivel} faixa={faixa} carregando={carregando} />}
          {aba === 'campanhas' && <AbaCampanhas d={dados} carregando={carregando} podeEditar={ehAdmin} aoOcultar={(id, h) => void ocultar(id, h)} />}
          {aba === 'anuncios' && <AbaAnuncios d={dados} visivel={visivel} carregando={carregando} />}
          {aba === 'palavras' && <AbaPalavras d={dados} visivel={visivel} carregando={carregando} />}
          {aba === 'termos' && <AbaTermos d={dados} visivel={visivel} carregando={carregando} />}
          {aba === 'problemas' && <AbaProblemas d={dados} visivel={visivel} faixa={faixa} carregando={carregando} />}
        </>
      )}
    </div>
  );
};

export default CrmGoogleAds;
