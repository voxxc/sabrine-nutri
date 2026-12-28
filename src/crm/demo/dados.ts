// Dados de exemplo: campanhas, anúncios, números por dia, leads e consultas INVENTADOS (nomes comuns, telefones que não existem).
// Tudo nasce de um sorteio com semente fixa: o mesmo dia dá sempre os mesmos números, e as telas batem entre si.
// Mudanças feitas na tela (mover etapa, anotar, pausar campanha) valem até recarregar a página.
import { np } from '@/terapia/npClient';
import { arte, previaFeed } from './criativos';
import type { Op } from './estado';

type Linha = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const DIA = 86_400_000;
const DIAS = 190;
const CONEXAO = 'demo-conexao';
const sorteio = (semente: number) => () => { semente = (semente + 0x6d2b79f5) | 0; let t = Math.imul(semente ^ (semente >>> 15), 1 | semente); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const semente = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h; };
const inteiro = (v: number, r: () => number) => Math.floor(v) + (r() < v % 1 ? 1 : 0);
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const cent = (v: number) => Math.round(v * 100) / 100;
const HOJE0 = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; })();
const diaAtras = (n: number) => new Date(HOJE0.getFullYear(), HOJE0.getMonth(), HOJE0.getDate() - n);
/** Quanto do dia de hoje já passou (hoje aparece pela metade, como nas contas de verdade). */
const parteDeHoje = Math.max(0.05, Math.min(1, (Date.now() - HOJE0.getTime()) / DIA));

// ------------------------------------------------------------------ Meta: campanhas e anúncios
type Ad = { id: string; camp: string; nome: string; parte: number; cpm: number; ctr: number; taxa: number; freq: number; img: string; texto: string; video?: { gancho: number; curva: number[]; media: number }; pendente?: boolean };
const CAMPS: Linha[] = [
  { id: 'demo-m1', nome: 'Seletividade alimentar · Formulário', status: 'ACTIVE', objetivo: 'OUTCOME_LEADS', orcamento_dia: 45, de: 160, ate: 0, form: 'Seletividade alimentar', objetivoLead: 'seletividade' },
  { id: 'demo-m2', nome: 'Introdução alimentar · Formulário', status: 'ACTIVE', objetivo: 'OUTCOME_LEADS', orcamento_dia: 30, de: 95, ate: 0, form: 'Introdução alimentar', objetivoLead: 'introducao' },
  { id: 'demo-m3', nome: 'Lancheira saudável · Formulário', status: 'PAUSED', objetivo: 'OUTCOME_LEADS', orcamento_dia: 25, de: 120, ate: 21, form: 'Lancheira saudável', objetivoLead: 'saudavel' },
];
const ADS: Ad[] = [
  { id: 'demo-a1', camp: 'demo-m1', nome: 'Vídeo · Ele só come arroz e macarrão?', parte: 0.48, cpm: 21, ctr: 2.1, taxa: 0.068, freq: 1.9, video: { gancho: 31, curva: [100, 62, 44, 31, 22, 18], media: 11 },
    img: arte({ fundo: '#7d8a63', tinta: '#fffdf8', figura: 'prato', linhas: ['Ele só come', 'arroz e macarrão?'] }), texto: 'Quando a lista de alimentos vai diminuindo, a hora da comida vira tensão. Conheça a consulta de seletividade alimentar em Cascavel e online.' },
  { id: 'demo-a2', camp: 'demo-m1', nome: 'Imagem · 5 sinais de seletividade', parte: 0.32, cpm: 23, ctr: 1.55, taxa: 0.055, freq: 2.7,
    img: arte({ fundo: '#f3e3cf', tinta: '#5b4632', figura: 'cenoura', linhas: ['5 sinais de', 'seletividade alimentar'] }), texto: 'Recusa por cor, textura ou marca? Veja os sinais que merecem um olhar de nutricionista infantil.' },
  { id: 'demo-a3', camp: 'demo-m1', nome: 'Imagem · Prato colorido', parte: 0.2, cpm: 25, ctr: 0.82, taxa: 0.04, freq: 3.9,
    img: arte({ fundo: '#dfe6d6', tinta: '#46563a', figura: 'frutas', linhas: ['Um prato colorido', 'começa aos poucos'] }), texto: 'Pequenos passos, sem briga na mesa. Agende uma conversa com a nossa equipe.' },
  { id: 'demo-a4', camp: 'demo-m2', nome: 'Vídeo · Primeiros alimentos', parte: 0.6, cpm: 19, ctr: 1.9, taxa: 0.062, freq: 1.7, video: { gancho: 27, curva: [100, 58, 39, 27, 19, 15], media: 9 },
    img: arte({ fundo: '#d98f5c', tinta: '#fffdf8', figura: 'tigela', linhas: ['Bebê com 6 meses:', 'e agora?'] }), texto: 'Por onde começar, o que oferecer e em qual quantidade. Consulta de introdução alimentar com plano para a sua família.' },
  { id: 'demo-a5', camp: 'demo-m2', nome: 'Imagem · Papinha ou em pedaços?', parte: 0.4, cpm: 22, ctr: 1.3, taxa: 0.05, freq: 2.2,
    img: arte({ fundo: '#f5ead7', tinta: '#6b4a2f', figura: 'cenoura', linhas: ['Papinha ou', 'em pedaços?'] }), texto: 'As duas formas podem funcionar. A gente ajuda a escolher a que combina com o seu bebê.' },
  { id: 'demo-a6', camp: 'demo-m3', nome: 'Imagem · 7 lanches da semana', parte: 1, cpm: 18, ctr: 1.45, taxa: 0.045, freq: 3.1,
    img: arte({ fundo: '#8fa3a8', tinta: '#fffdf8', figura: 'lancheira', linhas: ['7 lanches para', 'a semana inteira'] }), texto: 'Ideias simples, que cabem na rotina e voltam vazias da escola.' },
  { id: 'demo-a7', camp: 'demo-m2', nome: 'Vídeo · Dúvidas das famílias', parte: 0, cpm: 0, ctr: 0, taxa: 0, freq: 0, pendente: true, video: { gancho: 0, curva: [], media: 0 },
    img: arte({ fundo: '#c9b483', tinta: '#4b3b22', figura: 'tigela', linhas: ['As dúvidas que', 'mais recebemos'] }), texto: 'Respostas rápidas para as perguntas de toda semana.' },
];
const adDe = Object.fromEntries(ADS.map((a) => [a.id, a]));
const campDe = Object.fromEntries(CAMPS.map((c) => [c.id, c]));

// ------------------------------------------------------------------ Google: estrutura
const texto = (l: string[]) => l.map((t) => ({ text: t, pinned: null }));
const GCAMPS: Linha[] = [
  { campaign_id: 'demo-g1', name: 'Pesquisa · Nutricionista infantil', status: 'ENABLED', channel: 'SEARCH', hidden: false, de: 170, ate: 0 },
  { campaign_id: 'demo-g2', name: 'Pesquisa · Seletividade e introdução', status: 'ENABLED', channel: 'SEARCH', hidden: false, de: 110, ate: 0 },
  { campaign_id: 'demo-g3', name: 'Pesquisa · Teste Toledo', status: 'PAUSED', channel: 'SEARCH', hidden: false, de: 75, ate: 24 },
];
const GGRUPOS: Linha[] = [
  { ad_group_id: 'demo-gr1', campaign_id: 'demo-g1', name: 'Nutricionista infantil', status: 'ENABLED', cpc_bid: 3.5 },
  { ad_group_id: 'demo-gr2', campaign_id: 'demo-g1', name: 'Consulta em Cascavel', status: 'ENABLED', cpc_bid: 4 },
  { ad_group_id: 'demo-gr3', campaign_id: 'demo-g2', name: 'Seletividade alimentar', status: 'ENABLED', cpc_bid: 3 },
  { ad_group_id: 'demo-gr4', campaign_id: 'demo-g2', name: 'Introdução alimentar', status: 'ENABLED', cpc_bid: 2.2 },
  { ad_group_id: 'demo-gr5', campaign_id: 'demo-g3', name: 'Nutricionista infantil Toledo', status: 'ENABLED', cpc_bid: 3 },
];
const anuncio = (id: string, grupo: string, titulos: string[], descricoes: string[], extra: Linha = {}) => ({
  ad_group_id: grupo, ad_id: id, campaign_id: GGRUPOS.find((g) => g.ad_group_id === grupo)!.campaign_id, final_urls: ['https://nutrisabrine.com.br/'],
  headlines: texto(titulos), descriptions: texto(descricoes), path1: 'nutri', path2: 'infantil', status: 'ENABLED', ad_strength: 'GOOD', approval_status: 'APPROVED',
  policy_topics: [], primary_status: 'ELIGIBLE', primary_reasons: [], ...extra,
});
const D1 = 'Atendimento acolhedor para crianças que comem pouco ou só alguns alimentos.', D2 = 'Consulta presencial em Cascavel ou online. Fale com a equipe pelo WhatsApp.';
const GANUNCIOS: Linha[] = [
  anuncio('demo-ga1', 'demo-gr1', ['Nutricionista Infantil', 'Sabrine Zambiazi Nutri', 'Consulta para Crianças', 'Presencial ou Online', 'Agende pelo WhatsApp', 'Plano para a sua Família', 'Seletividade Alimentar', 'Introdução Alimentar'], [D1, D2, 'Do primeiro alimento ao lanche da escola, com um plano que cabe na rotina.'], { ad_strength: 'EXCELLENT' }),
  anuncio('demo-ga2', 'demo-gr2', ['Nutri Infantil em Cascavel', 'Consulta de 90 Minutos', 'Sabrine Zambiazi Nutri', 'Agende pelo WhatsApp', 'Atendimento Acolhedor'], [D2, D1]),
  anuncio('demo-ga3', 'demo-gr3', ['Seletividade Alimentar', 'Seu Filho Come Pouco?', 'Nutricionista Infantil', 'Sem Briga na Mesa', 'Consulta Online ou Presencial', 'Fale com a Equipe'], [D1, D2], { approval_status: 'APPROVED_LIMITED', policy_topics: [{ topic: 'HEALTH_IN_PERSONALIZED_ADS' }], primary_status: 'LIMITED', primary_reasons: ['AD_GROUP_AD_APPROVED_LABELED'] }),
  anuncio('demo-ga4', 'demo-gr4', ['Introdução Alimentar', 'Bebê com 6 Meses?', 'Nutricionista Infantil'], ['Por onde começar e o que oferecer, com orientação de nutricionista.', D2], { ad_strength: 'AVERAGE' }),
  anuncio('demo-ga5', 'demo-gr5', ['Nutri Infantil Toledo', 'Consulta Online', 'Sabrine Zambiazi Nutri', 'Agende pelo WhatsApp'], [D2, D1], { primary_status: 'PAUSED', primary_reasons: ['CAMPAIGN_PAUSED'] }),
];
type Pal = { id: string; grupo: string; texto: string; tipo: string; impr: number; ctr: number; cpc: number; conv: number; nota: number; pag: number; motivos?: string[]; termos: [string, number, string?][] };
const PALS: Pal[] = [
  { id: 'demo-k1', grupo: 'demo-gr1', texto: 'nutricionista infantil', tipo: 'PHRASE', impr: 58, ctr: 0.074, cpc: 2.6, conv: 0.085, nota: 8, pag: 2.1, termos: [['nutricionista infantil', 0.45, 'ADDED'], ['nutricionista infantil perto de mim', 0.35], ['nutricionista infantil convênio', 0.2]] },
  { id: 'demo-k2', grupo: 'demo-gr1', texto: 'nutricionista para criança', tipo: 'PHRASE', impr: 29, ctr: 0.062, cpc: 2.35, conv: 0.075, nota: 7, pag: 2, termos: [['nutricionista para criança', 0.6, 'ADDED'], ['nutricionista para criança que não come', 0.4]] },
  { id: 'demo-k3', grupo: 'demo-gr2', texto: 'nutricionista infantil cascavel', tipo: 'EXACT', impr: 17, ctr: 0.128, cpc: 2.9, conv: 0.14, nota: 9, pag: 2.4, termos: [['nutricionista infantil cascavel', 0.8, 'ADDED'], ['nutricionista infantil cascavel pr', 0.2]] },
  { id: 'demo-k4', grupo: 'demo-gr2', texto: 'consulta nutricionista cascavel', tipo: 'PHRASE', impr: 24, ctr: 0.05, cpc: 3.1, conv: 0.05, nota: 6, pag: 4.8, motivos: ['AD_GROUP_CRITERION_BELOW_FIRST_PAGE_BID'], termos: [['consulta nutricionista cascavel', 0.7, 'ADDED'], ['nutricionista cascavel preço', 0.3]] },
  { id: 'demo-k5', grupo: 'demo-gr3', texto: 'seletividade alimentar', tipo: 'PHRASE', impr: 74, ctr: 0.048, cpc: 1.95, conv: 0.052, nota: 7, pag: 1.7, termos: [['seletividade alimentar infantil', 0.5, 'ADDED'], ['seletividade alimentar tratamento', 0.3], ['o que é seletividade alimentar', 0.2]] },
  { id: 'demo-k6', grupo: 'demo-gr3', texto: 'criança que não quer comer', tipo: 'BROAD', impr: 61, ctr: 0.037, cpc: 1.7, conv: 0.03, nota: 4, pag: 1.9, motivos: ['AD_GROUP_CRITERION_LOW_QUALITY'], termos: [['meu filho não quer comer', 0.6], ['receita para criança que não come', 0.4]] },
  { id: 'demo-k7', grupo: 'demo-gr4', texto: 'introdução alimentar', tipo: 'PHRASE', impr: 82, ctr: 0.041, cpc: 1.45, conv: 0.034, nota: 6, pag: 1.6, termos: [['introdução alimentar 6 meses', 0.5, 'ADDED'], ['receita de papinha', 0.3], ['introdução alimentar cardápio', 0.2]] },
  { id: 'demo-k8', grupo: 'demo-gr4', texto: 'consultoria introdução alimentar', tipo: 'EXACT', impr: 2, ctr: 0.1, cpc: 1.8, conv: 0.1, nota: 7, pag: 1.6, motivos: ['AD_GROUP_CRITERION_RARELY_SERVED'], termos: [['consultoria introdução alimentar', 1, 'ADDED']] },
  { id: 'demo-k9', grupo: 'demo-gr5', texto: 'nutricionista infantil toledo', tipo: 'PHRASE', impr: 15, ctr: 0.055, cpc: 2.8, conv: 0.03, nota: 6, pag: 2.2, termos: [['nutricionista infantil toledo', 1, 'ADDED']] },
];

// ------------------------------------------------------------------ nomes e respostas
const MAES = ['Ana', 'Juliana', 'Camila', 'Patrícia', 'Fernanda', 'Larissa', 'Bruna', 'Aline', 'Vanessa', 'Mariana', 'Carla', 'Renata', 'Tatiane', 'Débora', 'Priscila', 'Rafael', 'Marcos', 'Letícia', 'Simone', 'Daiane'];
const SOBRE = ['Souza', 'Lima', 'Ferreira', 'Rocha', 'Martins', 'Barbosa', 'Alves', 'Ribeiro', 'Cardoso', 'Teixeira', 'Moreira', 'Nunes', 'Freitas', 'Pinto', 'Ramos', 'Batista'];
const CRIANCAS = ['Miguel', 'Helena', 'Theo', 'Alice', 'Davi', 'Laura', 'Heitor', 'Cecília', 'Bernardo', 'Lívia', 'Arthur', 'Isis', 'Gael', 'Antonella', 'Noah', 'Valentina', 'Benício', 'Clara'];
const CIDADES = ['Cascavel', 'Cascavel', 'Cascavel', 'Cascavel', 'Toledo', 'Foz do Iguaçu', 'Corbélia', 'Marechal Cândido Rondon', 'Curitiba', 'Medianeira'];
const QUEIXA: Record<string, string[]> = {
  seletividade: ['Só come arroz, macarrão e pão', 'Recusa qualquer verdura ou fruta', 'Come sempre os mesmos cinco alimentos', 'Chora na hora do almoço'],
  introducao: ['Vai fazer 6 meses e não sei por onde começar', 'Começou a introdução e recusa a colher', 'Dúvida entre papinha e pedaços'],
  saudavel: ['Quero melhorar a lancheira da escola', 'Come muito doce e pouca comida', 'Quero organizar as refeições da família'],
};
const MOTIVOS = ['Achou o valor alto', 'Não respondeu mais', 'Preferiu esperar', 'Fez com convênio'];

// ------------------------------------------------------------------ montagem
type Base = { t: Record<string, Linha[]>; metaDia: Linha[]; statusCamp: Record<string, string> };
let base: Promise<Base> | null = null;
const montar = async (): Promise<Base> => {
  const [f, e, o, p] = await Promise.all([
    np.from('crm_funis').select('*').order('ordem'), np.from('crm_etapas').select('*').order('ordem'), np.from('crm_origens').select('*'),
    np.from('np_perfis').select('user_id, nome, papel').in('papel', ['admin', 'profissional', 'atendente']).eq('status', 'ativo').order('nome'),
  ]);
  const funil = (f.data ?? []).find((x: Linha) => x.padrao) ?? (f.data ?? [])[0] ?? { id: 'demo-funil' };
  const etapas = (e.data ?? []).filter((x: Linha) => x.funil_id === funil.id) as Linha[];
  const abertas = etapas.filter((x) => x.tipo === 'aberta');
  const achar = (re: RegExp, i: number) => etapas.find((x) => re.test(x.nome)) ?? abertas[Math.min(i, abertas.length - 1)] ?? etapas[0] ?? { id: 'demo-etapa' };
  const ET = {
    entrada: abertas[0] ?? achar(/./, 0), conversa: achar(/conversa/i, 1), agendada: achar(/agendada/i, 2), realizada: achar(/realizada/i, 3),
    ganho: etapas.find((x) => x.tipo === 'ganho') ?? achar(/./, 4), perdido: etapas.find((x) => x.tipo === 'perdido') ?? achar(/./, 5),
  };
  const origem = (re: RegExp) => ((o.data ?? []) as Linha[]).find((x) => re.test(x.nome))?.id ?? null;
  const pessoas = (p.data ?? []) as Linha[];
  const sabrine = (pessoas.find((x) => /sabrine/i.test(x.nome)) ?? pessoas.find((x) => x.papel === 'admin') ?? pessoas[0])?.user_id ?? null;
  const atendente = (pessoas.find((x) => x.papel === 'atendente') ?? pessoas[0])?.user_id ?? null;

  const t: Record<string, Linha[]> = {
    crm_contatos: [], crm_consultas: [], crm_eventos: [], crm_tarefas: [], crm_documentos: [], meta_leads: [], meta_analises: [],
    crm_custos: [{ id: 'demo-custo1', nome: 'Gestor de tráfego', valor_mensal: 800, inicio: ymd(diaAtras(DIAS)).slice(0, 8) + '01', fim: null }],
    meta_conexoes: [{
      id: CONEXAO, nome: 'Sabrine Nutri (exemplo)', app_id: null, page_id: 'demo-pagina', page_nome: 'Sabrine Nutri', verify_token: '', status: 'conectado', ultimo_erro: null,
      verificado_em: new Date().toISOString(), ultima_sincronizacao: new Date().toISOString(), funil_id: funil.id, etapa_id: ET.entrada.id, responsavel_id: atendente, criar_tarefa: true, ad_account_id: 'demo-conta', created_at: diaAtras(DIAS).toISOString(),
    }],
    gads_campanhas: GCAMPS, gads_grupos: GGRUPOS, gads_anuncios: GANUNCIOS,
    gads_palavras: [
      ...PALS.map((k) => ({ ad_group_id: k.grupo, criterion_id: k.id, campaign_id: GGRUPOS.find((g) => g.ad_group_id === k.grupo)!.campaign_id, text: k.texto, match_type: k.tipo, negative: false, approval_status: 'APPROVED', quality_score: k.nota, first_page_cpc: k.pag, primary_status: k.motivos ? 'LIMITED' : 'ELIGIBLE', primary_reasons: k.motivos ?? [] })),
      ...['grátis', 'curso', 'receita', 'vaga de emprego'].map((x, i) => ({ ad_group_id: 'demo-gr1', criterion_id: `demo-n${i}`, campaign_id: 'demo-g1', text: x, match_type: 'PHRASE', negative: true, approval_status: null, quality_score: null, first_page_cpc: null, primary_status: null, primary_reasons: [] })),
    ],
    gads_conversoes: [
      { conversion_action_id: 'demo-cv1', name: 'Clique no WhatsApp', status: 'ENABLED', primary_for_goal: true },
      { conversion_action_id: 'demo-cv2', name: 'Formulário do site', status: 'ENABLED', primary_for_goal: false },
    ],
    gads_recursos: [
      ...['Como funciona a consulta', 'Seletividade alimentar', 'Introdução alimentar', 'Fale no WhatsApp'].map((x) => ({ level: 'account', owner_id: 'demo', type: 'SITELINK', text: x, desc1: null, status: 'ENABLED' })),
      ...['Presencial e online', 'Consulta de 90 minutos', 'Atendimento acolhedor'].map((x) => ({ level: 'account', owner_id: 'demo', type: 'CALLOUT', text: x, desc1: null, status: 'ENABLED' })),
    ],
    gads_diario: [], gads_anuncios_dia: [], gads_palavras_dia: [], gads_termos: [], gads_dispositivos: [],
  };

  let n = 0;
  /** Um contato inventado, com a história dele no funil conforme há quanto tempo chegou. */
  const novoContato = (quando: Date, origemId: string | null, objetivo: string, r: () => number, extra: Linha = {}) => {
    n += 1;
    const um = <T,>(l: T[]) => l[Math.floor(r() * l.length)];
    const id = `demo-c${n}`, nome = `${um(MAES)} ${um(SOBRE)}`, crianca = um(CRIANCAS), cidade = um(CIDADES), idadeDias = objetivo === 'introducao' ? 150 + r() * 120 : 700 + r() * 2600;
    const ha = (Date.now() - quando.getTime()) / DIA, s = r();
    const util = (d: Date) => { const x = new Date(d); while (x.getDay() === 0 || x.getDay() === 6) x.setDate(x.getDate() + 1); x.setHours(8 + Math.floor(r() * 9), r() < 0.5 ? 0 : 30, 0, 0); return x; };
    let caminho: 'entrada' | 'conversa' | 'agendada' | 'realizada' | 'ganho' | 'perdido' =
      ha < 1 ? (s < 0.7 ? 'entrada' : 'conversa') : ha < 4 ? (s < 0.3 ? 'entrada' : s < 0.75 ? 'conversa' : 'agendada')
        : ha < 14 ? (s < 0.08 ? 'entrada' : s < 0.45 ? 'conversa' : s < 0.66 ? 'agendada' : s < 0.76 ? 'realizada' : s < 0.84 ? 'ganho' : 'perdido')
          : (s < 0.13 ? 'conversa' : s < 0.16 ? 'agendada' : s < 0.27 ? 'realizada' : s < 0.46 ? 'ganho' : 'perdido');
    let consulta: Linha | null = null;
    if (caminho === 'agendada') consulta = { inicio: util(new Date(Date.now() + (1 + r() * 11) * DIA)), status: 'agendada' };
    if (caminho === 'realizada' || caminho === 'ganho') {
      const c = util(new Date(quando.getTime() + (3 + r() * 9) * DIA));
      if (c.getTime() > Date.now()) { caminho = 'agendada'; consulta = { inicio: c, status: 'agendada' }; } else consulta = { inicio: c, status: r() < 0.05 && caminho === 'realizada' ? 'agendada' : 'realizada' };
    }
    if (caminho === 'perdido' && ha > 12 && s > 0.88) { const c = util(new Date(quando.getTime() + (3 + r() * 6) * DIA)); if (c.getTime() < Date.now()) consulta = { inicio: c, status: r() < 0.6 ? 'faltou' : 'cancelada' }; }
    const etapa = ET[caminho], criado = quando.toISOString();
    const fechado = caminho === 'ganho' ? new Date(Math.min(Date.now() - 60_000, consulta!.inicio.getTime() + r() * 4 * DIA)).toISOString() : null;
    const pacote = um([1490, 1770, 1770, 2350]);
    const digitos = `55459000${String(10000 + n).slice(-5)}`;
    const c: Linha = {
      id, nome, telefone: digitos, telefone_digitos: digitos, email: null, cidade, crianca_nome: crianca, crianca_nascimento: ymd(new Date(quando.getTime() - idadeDias * DIA)),
      queixa: um(QUEIXA[objetivo]), origem_id: origemId, indicado_por: null, funil_id: funil.id, etapa_id: etapa.id, posicao: n * 1000, etapa_desde: fechado ?? (consulta && consulta.inicio.getTime() < Date.now() ? consulta.inicio.toISOString() : criado),
      responsavel_id: atendente, valor_previsto: caminho === 'agendada' ? 590 : caminho === 'realizada' ? pacote : null, valor_fechado: caminho === 'ganho' ? pacote : null, fechado_em: fechado,
      motivo_perda: caminho === 'perdido' ? um(MOTIVOS) : null, observacoes: null, paciente_id: null, arquivado_em: null, parentesco: /Rafael|Marcos/.test(nome) ? 'Pai' : 'Mãe', objetivo, objetivo_detalhe: null, encaminhado_por: null,
      modalidade: cidade === 'Cascavel' ? 'presencial' : 'online', triagem_resumo: null, triagem_por: null, triagem_em: null, criado_por: null, created_at: criado, updated_at: criado, ...extra,
    };
    t.crm_contatos.push(c);
    const evento = (tipo: string, txt: string, em: string, autor: string | null = null) => t.crm_eventos.push({ id: `demo-e${t.crm_eventos.length + 1}`, contato_id: id, tipo, texto: txt, autor_id: autor, created_at: em });
    evento('criado', 'Contato criado', criado);
    if (caminho !== 'entrada') evento('whatsapp', `Conversei com ${nome.split(' ')[0]} e expliquei como funciona a primeira consulta.`, new Date(Math.min(Date.now() - 30_000, quando.getTime() + 5 * 3_600_000)).toISOString(), atendente);
    if (consulta) {
      const em = new Date(Math.min(Date.now() - 20_000, quando.getTime() + DIA)).toISOString();
      t.crm_consultas.push({ id: `demo-k${n}`, contato_id: id, profissional_id: sabrine, inicio: consulta.inicio.toISOString(), duracao_min: 90, tipo: 'primeira', status: consulta.status, observacao: null, created_at: em, valor: 590, marcada_por: 'equipe', criado_por: atendente, confirmada_em: null, confirmacao_enviada_em: null });
      evento('consulta', `Consulta marcada para ${consulta.inicio.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`, em, atendente);
    }
    if (fechado) evento('etapa', `Etapa: ${ET.ganho.nome}`, fechado, sabrine);
    return c;
  };
  const horaDoDia = (dia: Date, d: number, r: () => number) => {
    const h = [8, 9, 10, 11, 12, 12, 13, 14, 17, 18, 19, 19, 20, 20, 20, 21, 21, 21, 22, 22, 23][Math.floor(r() * 21)];
    const q = new Date(dia); q.setHours(h, Math.floor(r() * 60), Math.floor(r() * 60));
    return d === 0 && q.getTime() > Date.now() ? new Date(HOJE0.getTime() + r() * (Date.now() - HOJE0.getTime())) : q;
  };

  const metaDia: Linha[] = [];
  const oMeta = origem(/meta|an[uú]ncio/i), oGoogle = origem(/google/i);
  for (let d = DIAS; d >= 0; d--) {
    const dia = diaAtras(d), data = ymd(dia), fds = dia.getDay() === 0 || dia.getDay() === 6;
    for (const ad of ADS) {
      const c = campDe[ad.camp];
      if (ad.pendente || d > c.de || d < c.ate) continue;
      const r = sorteio(semente(`${ad.id}|${data}`));
      const spend = cent(c.orcamento_dia * ad.parte * (0.86 + r() * 0.26) * (fds ? 1.06 : 1) * (d === 0 ? parteDeHoje : 1));
      const impressions = Math.round((spend / (ad.cpm * (0.9 + r() * 0.2))) * 1000);
      const clicks = inteiro(impressions * (ad.ctr / 100) * (0.82 + r() * 0.36), r);
      const leads = inteiro(clicks * ad.taxa * (0.8 + r() * 0.4), r);
      metaDia.push({ ad: ad.id, camp: ad.camp, data, spend, impressions, clicks, leads });
      for (let i = 0; i < leads; i++) {
        const em = horaDoDia(dia, d, r), ct = novoContato(em, oMeta, c.objetivoLead, r);
        const meses = Math.max(5, Math.round((em.getTime() - new Date(ct.crianca_nascimento).getTime()) / (30.4 * DIA)));
        t.meta_leads.push({
          id: `demo-l${t.meta_leads.length + 1}`, conexao_id: CONEXAO, leadgen_id: `demo-lg${t.meta_leads.length + 1}`, form_nome: c.form, ad_id: ad.id, ad_nome: ad.nome, campanha_id: c.id, campanha_nome: c.nome,
          respostas: [{ campo: 'Nome', valor: ct.nome }, { campo: 'Telefone', valor: ct.telefone }, { campo: 'Idade da criança', valor: meses < 24 ? `${meses} meses` : `${Math.floor(meses / 12)} anos` }, { campo: 'O que mais preocupa hoje?', valor: ct.queixa }, { campo: 'Cidade', valor: ct.cidade }],
          nome: ct.nome, telefone: ct.telefone, email: null, contato_id: ct.id, contato_novo: true, recebido_por: 'webhook', erro: null, criado_em_meta: em.toISOString(), created_at: em.toISOString(),
        });
        t.crm_eventos.push({ id: `demo-e${t.crm_eventos.length + 1}`, contato_id: ct.id, tipo: 'lead', texto: `Chegou pelo anúncio "${ad.nome}" (${c.nome})`, autor_id: null, created_at: em.toISOString() });
      }
    }
    for (const k of PALS) {
      const g = GGRUPOS.find((x) => x.ad_group_id === k.grupo)!, c = GCAMPS.find((x) => x.campaign_id === g.campaign_id)!;
      if (d > c.de || d < c.ate) continue;
      const r = sorteio(semente(`${k.id}|${data}`));
      const impressions = inteiro(k.impr * (0.7 + r() * 0.6) * (fds ? 0.75 : 1) * (d === 0 ? parteDeHoje : 1), r);
      const clicks = Math.min(impressions, inteiro(impressions * k.ctr * (0.8 + r() * 0.4), r));
      const cost = cent(clicks * k.cpc * (0.85 + r() * 0.3)), conversions = Math.min(clicks, inteiro(clicks * k.conv * 1.1, r));
      if (!impressions) continue;
      const m = { impressions, clicks, cost, conversions }, id = { campaign_id: c.campaign_id, date: data };
      t.gads_palavras_dia.push({ ...m, ...id, ad_group_id: k.grupo, criterion_id: k.id });
      t.gads_anuncios_dia.push({ ...m, ...id, ad_group_id: k.grupo, ad_id: GANUNCIOS.find((a) => a.ad_group_id === k.grupo)!.ad_id });
      const dc = t.gads_diario.find((x) => x.date === data && x.campaign_id === c.campaign_id);
      if (dc) { dc.impressions += impressions; dc.clicks += clicks; dc.cost = cent(dc.cost + cost); dc.conversions += conversions; } else t.gads_diario.push({ ...m, ...id });
      const repartir = (tabela: string, partes: [Linha, number][]) => {
        const resto = { ...m };
        // as conversões do dia ficam com uma das partes (a de maior peso quase sempre; termo sem relação com a clínica nunca converte)
        const podem = partes.map((_, i) => i).filter((i) => !/receita|convênio/.test(String(partes[i][0].search_term ?? '')));
        const dono = r() < 0.7 ? podem[0] : podem[Math.min(1, podem.length - 1)];
        partes.forEach(([campos, x], i) => {
          const fim = i === partes.length - 1, q = (v: number) => (fim ? v : Math.min(v, Math.round(v * x)));
          const l = { impressions: fim ? resto.impressions : Math.min(resto.impressions, Math.round(impressions * x)), clicks: 0, cost: 0, conversions: 0 };
          l.clicks = fim ? resto.clicks : Math.min(resto.clicks, q(clicks)); l.cost = fim ? cent(resto.cost) : cent(clicks ? (cost * l.clicks) / clicks : 0); l.conversions = i === dono ? conversions : 0;
          resto.impressions -= l.impressions; resto.clicks -= l.clicks; resto.cost -= l.cost;
          if (l.impressions || l.clicks) t[tabela].push({ ...id, ...campos, ...l });
        });
      };
      repartir('gads_termos', k.termos.map(([s, x, st]) => [{ ad_group_id: k.grupo, search_term: s, status: st ?? 'NONE' }, x]));
      repartir('gads_dispositivos', [[{ device: 'MOBILE' }, 0.78], [{ device: 'DESKTOP' }, 0.2], [{ device: 'TABLET' }, 0.02]]);
      for (let i = 0; i < conversions; i++) if (r() < 0.85) novoContato(horaDoDia(dia, d, r), oGoogle, /introdu/.test(k.texto) ? 'introducao' : 'seletividade', r);
    }
    // quem chega sem anúncio
    const r = sorteio(semente(`off|${data}`));
    for (const [re, chance, ind] of [[/indica/i, 0.34, true], [/instagram/i, 0.3, false], [/whats/i, 0.16, false]] as [RegExp, number, boolean][]) {
      if (r() < chance) novoContato(horaDoDia(dia, d, r), origem(re), ['seletividade', 'introducao', 'saudavel'][Math.floor(r() * 3)], r, ind ? { indicado_por: `${MAES[Math.floor(r() * MAES.length)]} (paciente)` } : {});
    }
  }
  t.crm_consultas.sort((a, b) => a.inicio.localeCompare(b.inicio));
  // o termo do dispositivo vem por palavra: junta por campanha e dia, como o Google entrega
  const disp = new Map<string, Linha>();
  for (const x of t.gads_dispositivos) { const k = `${x.campaign_id}|${x.date}|${x.device}`; const a = disp.get(k); if (a) { a.impressions += x.impressions; a.clicks += x.clicks; a.cost = cent(a.cost + x.cost); a.conversions += x.conversions; } else disp.set(k, { ...x }); }
  t.gads_dispositivos = [...disp.values()];
  return { t, metaDia, statusCamp: Object.fromEntries(CAMPS.map((c) => [c.id, c.status])) };
};
const dados = () => (base ??= montar());

// ------------------------------------------------------------------ banco em memória (o que as telas usam do supabase-js)
const curinga = (p: string) => new RegExp(`^${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*')}$`, 'i');
const igual = (a: unknown, b: unknown) => (a ?? null) === (b ?? null);
const FILTRO: Record<string, (v: any, x: any) => boolean> = { // eslint-disable-line @typescript-eslint/no-explicit-any
  eq: igual, neq: (v, x) => !igual(v, x), is: igual, gt: (v, x) => v != null && v > x, gte: (v, x) => v != null && v >= x, lt: (v, x) => v != null && v < x, lte: (v, x) => v != null && v <= x,
  in: (v, x) => x.includes(v), ilike: (v, x) => curinga(x).test(String(v ?? '')), like: (v, x) => curinga(x).test(String(v ?? '')),
};
let novos = 0;
export const consultar = async (tabela: string, ops: Op[]) => {
  const { t } = await dados();
  const lista = (t[tabela] ??= []);
  let escrita: Op | null = null, um = false, talvez = false, contar = false, so = false, devolve = false, limite = Infinity, faixa: [number, number] | null = null;
  const filtros: ((l: Linha) => boolean)[] = [], ordens: [string, boolean, boolean][] = [];
  let comContato = false;
  for (const op of ops) {
    const [m, a] = op as [string, any[]]; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (['insert', 'update', 'delete', 'upsert'].includes(m)) escrita = op;
    else if (m === 'select') { devolve = true; comContato = /contato:crm_contatos/.test(String(a[0] ?? '')); if (a[1]?.count) contar = true; if (a[1]?.head) so = true; }
    else if (m === 'single') um = true; else if (m === 'maybeSingle') { um = true; talvez = true; }
    else if (m === 'limit') limite = a[0]; else if (m === 'range') faixa = [a[0], a[1]];
    else if (m === 'order') { const asc = a[1]?.ascending !== false; ordens.push([a[0], asc, a[1]?.nullsFirst ?? !asc]); }
    else if (m === 'not') filtros.push((l) => !(FILTRO[a[1]] ?? igual)(l[a[0]], a[2]));
    else if (FILTRO[m]) filtros.push((l) => FILTRO[m](l[a[0]], a[1]));
  }
  let r = lista.filter((l) => filtros.every((f) => f(l)));
  if (escrita) {
    const [m, a] = escrita as [string, any[]]; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (m === 'delete') t[tabela] = lista.filter((l) => !r.includes(l));
    else if (m === 'update') r = r.map((l) => Object.assign(l, a[0]));
    else {
      r = (Array.isArray(a[0]) ? a[0] : [a[0]]).map((x: Linha) => ({ ...x, id: `demo-x${++novos}`, created_at: new Date().toISOString(), ...(tabela === 'crm_consultas' ? { status: 'agendada' } : {}), ...(tabela === 'crm_tarefas' ? { concluida_em: null } : {}) }));
      t[tabela] = [...lista, ...r];
      if (tabela === 'crm_consultas') for (const k of r) t.crm_eventos.push({ id: `demo-x${++novos}`, contato_id: k.contato_id, tipo: 'consulta', texto: `Consulta marcada para ${new Date(k.inicio).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`, autor_id: null, created_at: k.created_at });
    }
    if (!devolve) return { data: null, error: null };
  }
  for (const [c, asc, nulosAntes] of ordens.reverse()) r = [...r].sort((x, y) => (x[c] == null || y[c] == null ? (x[c] == null ? (y[c] == null ? 0 : nulosAntes ? -1 : 1) : nulosAntes ? 1 : -1) : (x[c] < y[c] ? -1 : x[c] > y[c] ? 1 : 0) * (asc ? 1 : -1)));
  const count = contar ? r.length : null;
  if (so) return { data: null, count, error: null };
  r = (faixa ? r.slice(faixa[0], faixa[1] + 1) : r).slice(0, limite).map((l) => ({ ...l, ...(comContato ? { contato: t.crm_contatos.find((c) => c.id === l.contato_id) ?? null } : {}) }));
  if (um) return r[0] ? { data: r[0], error: null, count } : { data: null, error: talvez ? null : { message: 'Não encontrado.' }, count };
  return { data: r, error: null, count };
};

// ------------------------------------------------------------------ funções do servidor
/** Janela [de, ate] em dias (igual à da função meta-ads: "últimos N dias" não inclui hoje). */
const janela = (p: string): [string, string] => {
  if (p.startsWith('custom:')) { const [, a, b] = p.split(':'); return [a, b]; }
  const y = HOJE0.getFullYear(), m = HOJE0.getMonth();
  if (p === 'today') return [ymd(HOJE0), ymd(HOJE0)];
  if (p === 'this_month') return [ymd(new Date(y, m, 1)), ymd(HOJE0)];
  if (p === 'last_month') return [ymd(new Date(y, m - 1, 1)), ymd(new Date(y, m, 0))];
  return [ymd(diaAtras(p === 'last_7d' ? 7 : p === 'last_90d' ? 90 : 30)), ymd(diaAtras(1))];
};
type Soma = { spend: number; impressions: number; clicks: number; leads: number };
const somar = (l: Linha[]): Soma => l.reduce<Soma>((s, x) => ({ spend: s.spend + x.spend, impressions: s.impressions + x.impressions, clicks: s.clicks + x.clicks, leads: s.leads + x.leads }), { spend: 0, impressions: 0, clicks: 0, leads: 0 });
const taxas = (s: Soma) => ({ ...s, spend: cent(s.spend), ctr: s.impressions ? (s.clicks / s.impressions) * 100 : 0, cpc: s.clicks ? s.spend / s.clicks : 0, cpm: s.impressions ? (s.spend / s.impressions) * 1000 : 0, cpl: s.leads ? s.spend / s.leads : null });
const mediana = (a: number[]) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const br = (v: number, c = 2) => v.toFixed(c).replace('.', ',');
const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const SO_EXEMPLO = 'Com os dados de exemplo ligados nada é gravado nem enviado.';

const PESO_HORA = [2, 1, 1, 1, 1, 2, 4, 5, 5, 5, 5, 6, 8, 7, 5, 5, 5, 6, 8, 10, 12, 12, 9, 5];
const PUBLICO: [string, number, number][] = [['18-24', 0.07, 0.01], ['25-34', 0.42, 0.05], ['35-44', 0.3, 0.06], ['45-54', 0.05, 0.02], ['55-64', 0.015, 0.005]];
/** Reparte um inteiro pelos pesos sem sobrar nem faltar. */
const repartir = (total: number, pesos: number[]) => {
  const s = pesos.reduce((a, b) => a + b, 0) || 1, b = pesos.map((p) => (total * p) / s), q = b.map(Math.floor);
  let falta = Math.round(total) - q.reduce((a, x) => a + x, 0);
  for (const i of b.map((v, k) => [v % 1, k]).sort((x, y) => y[0] - x[0]).map((x) => x[1])) { if (falta <= 0) break; q[i] += 1; falta -= 1; }
  return q;
};

const metaAds = async (body: Linha) => {
  const b = await dados(), { t } = b, a = String(body.action ?? ''), periodo = String(body.periodo ?? 'last_30d'), campanha = String(body.campanha ?? 'todas');
  const [de, ate] = janela(periodo);
  const nDias = Math.max(1, Math.round((new Date(`${ate}T12:00`).getTime() - new Date(`${de}T12:00`).getTime()) / DIA) + 1);
  const dias = b.metaDia.filter((x) => x.data >= de && x.data <= ate), noFiltro = dias.filter((x) => campanha === 'todas' || x.camp === campanha);
  const comConsulta = new Set(t.crm_consultas.filter((k) => k.status !== 'cancelada').map((k) => k.contato_id));
  const contato = new Map(t.crm_contatos.map((c) => [c.id, c]));
  const leads = t.meta_leads.filter((l) => { const d = ymd(new Date(l.created_at)); return d >= de && d <= ate; }), leadsF = leads.filter((l) => campanha === 'todas' || l.campanha_id === campanha);
  const consultasDe = (l: Linha[]) => l.filter((x) => comConsulta.has(x.contato_id)).length;
  const freq = (f: number, dd: number) => 1 + (f - 1) * Math.sqrt(Math.min(dd, 90) / 30);
  const alcance = (l: Linha[]) => { const m = new Map<string, number>(); for (const x of l) m.set(x.ad, (m.get(x.ad) ?? 0) + x.impressions); return [...m].reduce((s, [ad, i]) => s + Math.round(i / freq(adDe[ad].freq, nDias)), 0); };

  if (a === 'conexoes') return { conexoes: t.meta_conexoes.map((c) => ({ id: c.id, nome: c.nome, ad_account_id: c.ad_account_id, status: c.status, ultimo_erro: null, tem_token: true })) };
  if (a === 'campanhas') return { campanhas: CAMPS.map((c) => {
    const l = dias.filter((x) => x.camp === c.id), s = taxas(somar(l)), reach = alcance(l), lc = leads.filter((x) => x.campanha_id === c.id);
    return { id: c.id, nome: c.nome, status: b.statusCamp[c.id], objetivo: c.objetivo, orcamento_dia: c.orcamento_dia, ...s, reach, frequency: reach ? s.impressions / reach : 0, leads_crm: lc.length, consultas: consultasDe(lc) };
  }).sort((x, y) => y.spend - x.spend) };
  if (a === 'status_campanha') { b.statusCamp[body.campanha_id] = body.status; return { ok: true, status: body.status }; }

  if (a === 'visao') {
    const s = taxas(somar(noFiltro)), reach = alcance(noFiltro), frequency = reach ? s.impressions / reach : 0;
    const serie = [...new Set(noFiltro.map((x) => x.data))].map((data) => ({ data, ...somar(noFiltro.filter((x) => x.data === data)) }));
    const linkClicks = Math.round(s.clicks * 0.86), ctr = s.impressions ? (linkClicks / s.impressions) * 100 : 0;
    const diagnostico: Linha[] = [];
    if (ctr && ctr < 0.8) diagnostico.push({ nivel: 'ruim', titulo: 'Criativo pouco chamativo', texto: `CTR de link ${br(ctr)}%: muita gente vê e não clica. Teste novos criativos e novas aberturas de vídeo.` });
    else if (ctr && ctr < 1.5) diagnostico.push({ nivel: 'atencao', titulo: 'CTR mediano', texto: `CTR ${br(ctr)}%. Dá para melhorar o gancho do criativo.` });
    if (frequency >= 3.5) diagnostico.push({ nivel: 'ruim', titulo: 'Público saturado', texto: `Frequência ${br(frequency, 1)}: as mesmas pessoas já viram demais. Amplie o público ou renove o criativo.` });
    else if (frequency >= 2.5) diagnostico.push({ nivel: 'atencao', titulo: 'Frequência subindo', texto: `Frequência ${br(frequency, 1)}: de olho no cansaço do anúncio.` });
    if (!diagnostico.length) diagnostico.push({ nivel: 'ok', titulo: 'Funil saudável', texto: 'Sem gargalo forte no período. Foque em escalar os criativos que mais trazem leads.' });
    const linha = (id: string, nome: string, lc: Linha[], g: number) => { const c = consultasDe(lc); return { id, nome, leads: lc.length, consultas: c, spend: cent(g), custo_consulta: c && g ? g / c : null, taxa: lc.length ? (c / lc.length) * 100 : 0 }; };
    const ordem = (p: Linha, q: Linha) => q.consultas - p.consultas || q.leads - p.leads;
    const consultas = consultasDe(leadsF);
    return {
      totais: { ...s, cpc: s.clicks ? s.cpc : null }, serie,
      funil: { atencao: { impressions: s.impressions, reach, frequency, cpm: s.cpm }, interesse: { linkClicks, ctr, cpc: linkClicks ? s.spend / linkClicks : 0, engagement: Math.round(s.clicks * 2.4) }, acao: { lpv: 0, conversas: Math.round(s.leads * 0.4) }, negocio: { leads: s.leads, cpl: s.cpl }, diagnostico },
      resultado: {
        leads: leadsF.length, consultas, spend: s.spend, custo_consulta: consultas ? s.spend / consultas : null, taxa: leadsF.length ? (consultas / leadsF.length) * 100 : 0,
        campanhas: CAMPS.map((c) => linha(c.id, c.nome, leadsF.filter((l) => l.campanha_id === c.id), somar(noFiltro.filter((x) => x.camp === c.id)).spend)).filter((x) => x.leads).sort(ordem),
        anuncios: ADS.map((x) => linha(x.id, x.nome, leadsF.filter((l) => l.ad_id === x.id), somar(noFiltro.filter((y) => y.ad === x.id)).spend)).filter((x) => x.leads).sort(ordem),
      },
    };
  }

  if (a === 'criativos') {
    const meus = ADS.filter((x) => campanha === 'todas' || x.camp === campanha);
    const brutos = meus.filter((x) => !x.pendente).map((x) => {
      const s = taxas(somar(dias.filter((y) => y.ad === x.id))), frequency = freq(x.freq, nDias);
      return {
        ad_id: x.id, nome: x.nome, status: b.statusCamp[x.camp] === 'ACTIVE' ? 'ACTIVE' : 'CAMPAIGN_PAUSED', campanha_id: x.camp, imagem: x.img, miniatura: x.img, ...s, reach: Math.round(s.impressions / frequency), frequency,
        cansaco: frequency >= 3.5 ? 'alto' : frequency >= 2.5 ? 'medio' : 'baixo',
        video: x.video ? { plays: Math.round((s.impressions * x.video.gancho) / 100), thruplay: Math.round((s.impressions * x.video.gancho * x.video.curva[2]) / 1e4), tempo_medio: x.video.media, gancho: x.video.gancho, retencao_fim: x.video.curva[5], curva: ['Início', '25%', '50%', '75%', '95%', 'Fim'].map((rot, i) => ({ rot, pct: x.video!.curva[i] })) } : null,
      };
    }).filter((x) => x.impressions > 0);
    // mesma conta da nota usada com a conta de verdade (supabase/functions/meta-ads)
    const mCpl = mediana(brutos.filter((x) => x.cpl != null).map((x) => x.cpl!)), mCtr = mediana(brutos.map((x) => x.ctr).filter((v) => v > 0));
    const anuncios: Linha[] = brutos.map((x) => {
      const sCtr = mCtr > 0 ? Math.min(2, x.ctr / mCtr) * 50 : 40, sCpl = x.cpl != null && mCpl > 0 ? Math.min(2, mCpl / x.cpl) * 50 : 45;
      let nota = 0.5 * sCtr + 0.5 * sCpl;
      if (x.video) nota = 0.7 * nota + 0.3 * Math.min(1, x.video.gancho / 25) * 100;
      if (x.frequency >= 3.5) nota *= 0.85; else if (x.frequency >= 2.5) nota *= 0.93;
      nota = Math.max(0, Math.min(100, Math.round(nota)));
      return { ...x, nota, veredito: x.frequency >= 3.5 ? 'renovar' : nota >= 70 ? 'escalar' : nota >= 45 ? 'manter' : 'ajustar' };
    });
    if (periodo !== 'last_month') for (const x of meus.filter((y) => y.pendente)) anuncios.push({ ad_id: x.id, nome: x.nome, status: 'ACTIVE', campanha_id: x.camp, imagem: x.img, miniatura: x.img, reach: 0, impressions: 0, clicks: 0, ctr: 0, frequency: 0, spend: 0, leads: 0, cpl: null, cansaco: 'baixo', video: null, nota: 0, veredito: 'aguardando', pendente: true });
    const { data: es } = await np.from('crm_etapas').select('id, nome, cor, ordem');
    const crm: Record<string, Linha> = {}, usadas = new Set<string>();
    for (const l of leadsF) { const x = (crm[l.ad_id] ??= { leads: 0, consultas: 0, etapas: {} }), et = contato.get(l.contato_id)?.etapa_id; x.leads += 1; if (comConsulta.has(l.contato_id)) x.consultas += 1; if (et) { x.etapas[et] = (x.etapas[et] ?? 0) + 1; usadas.add(et); } }
    return { anuncios, crm, etapas: ((es ?? []) as Linha[]).filter((x) => usadas.has(x.id)).map((x) => ({ id: x.id, nome: x.nome, cor: x.cor, posicao: x.ordem })).sort((x, y) => x.posicao - y.posicao) };
  }
  if (a === 'previa') { const x = adDe[body.ad_id]; return { src: x ? previaFeed(x.img, x.texto, !!x.video) : null }; }
  if (a === 'leads_anuncio') {
    const { data: es } = await np.from('crm_etapas').select('id, nome, cor');
    return { leads: leadsF.filter((l) => l.ad_id === body.ad_id).map((l) => {
      const c = contato.get(l.contato_id), et = ((es ?? []) as Linha[]).find((x) => x.id === c?.etapa_id);
      return { id: l.id, contato_id: c ? c.id : null, nome: c?.nome ?? l.nome, crianca: c?.crianca_nome ?? null, cidade: c?.cidade ?? null, telefone: l.telefone, respostas: l.respostas, etapa: et?.nome ?? 'Sem contato', etapa_cor: et?.cor ?? null, consulta: comConsulta.has(l.contato_id), em: l.created_at };
    }).sort((x, y) => y.em.localeCompare(x.em)) };
  }
  if (a === 'publicos') {
    const s = somar(noFiltro), reach = alcance(noFiltro);
    const dividir = (pesos: number[], pl = pesos) => { const l = repartir(s.leads, pl), r = repartir(reach, pesos); return pesos.map((p, i) => { const spend = cent((s.spend * p) / pesos.reduce((x, y) => x + y, 0)); return { leads: l[i], reach: r[i], spend, cpl: l[i] ? spend / l[i] : null }; }); };
    const ig = dividir(PUBLICO.flatMap(([, m, h]) => [m, h]));
    const pf = dividir([0.66, 0.27, 0.05, 0.02], [0.72, 0.25, 0.02, 0.01]), rg = dividir([0.9, 0.05, 0.03, 0.02], [0.93, 0.04, 0.02, 0.01]);
    return {
      idade_genero: PUBLICO.flatMap(([idade], i) => [{ idade, genero: 'Mulheres', ...ig[i * 2] }, { idade, genero: 'Homens', ...ig[i * 2 + 1] }]),
      plataforma: ['instagram', 'facebook', 'audience_network', 'messenger'].map((plataforma, i) => ({ plataforma, ...pf[i] })),
      regiao: ['Paraná', 'Santa Catarina', 'São Paulo', 'Mato Grosso do Sul'].map((regiao, i) => ({ regiao, ...rg[i] })),
    };
  }
  if (a === 'horarios') {
    const s = somar(noFiltro), I = repartir(s.impressions, PESO_HORA), C = repartir(s.clicks, PESO_HORA.map((p, h) => p * (h >= 19 && h <= 22 ? 1.25 : 1)));
    const ctr = (x: Linha) => ({ ...x, ctr: x.impressions ? (x.clicks / x.impressions) * 100 : 0 });
    return {
      porHora: I.map((impressions, hora) => ctr({ hora, impressions, clicks: C[hora], leads: leadsF.filter((l) => new Date(l.created_at).getHours() === hora).length })),
      porDia: [0, 1, 2, 3, 4, 5, 6].map((dia) => { const x = somar(noFiltro.filter((y) => new Date(`${y.data}T12:00`).getDay() === dia)); return ctr({ dia, impressions: x.impressions, clicks: x.clicks, leads: x.leads }); }),
    };
  }
  if (a === 'analise') {
    await new Promise((ok) => setTimeout(ok, 1200));
    const l = ADS.filter((x) => !x.pendente && (campanha === 'todas' || x.camp === campanha)).map((x) => ({ x, s: taxas(somar(dias.filter((y) => y.ad === x.id))) })).filter((y) => y.s.leads > 0).sort((p, q) => p.s.cpl! - q.s.cpl!);
    const s = taxas(somar(noFiltro)), melhor = l[0], pior = l[l.length - 1];
    const texto = !melhor ? 'Sem leads no período para analisar.' : `### Resumo\nNo período foram investidos **${reais(s.spend)}**, com **${s.leads} leads** a ${reais(s.cpl ?? 0)} cada. ${consultasDe(leadsF)} famílias marcaram consulta.\n### Escalar\n- **${melhor.x.nome}**: custo por lead de ${reais(melhor.s.cpl!)} e CTR de ${br(melhor.s.ctr)}%.\n### Pausar ou ajustar\n- **${pior.x.nome}**: custo por lead de ${reais(pior.s.cpl!)}, o mais caro do período.\n### Público\nMulheres de 25 a 44 anos, no Instagram, concentram a maior parte dos leads.\n### Ações da semana\n- Colocar mais verba no anúncio de melhor custo.\n- Trocar a arte do anúncio mais caro.\n- Responder os leads da noite logo cedo: é quando mais chegam.\n\nTexto de exemplo. Com a conta de verdade, quem escreve é a IA.`;
    const analise = { id: `demo-an${t.meta_analises.length + 1}`, conexao_id: CONEXAO, periodo, campanha_id: null, campanha_nome: campanha !== 'todas' ? campDe[campanha]?.nome ?? null : null, texto, autor: 'Exemplo', criado_por: null, created_at: new Date().toISOString() };
    t.meta_analises = [analise, ...t.meta_analises];
    return { texto, analise };
  }
  if (a === 'ga4') {
    const n = Number(body.dias) || 30;
    const serie = Array.from({ length: n }, (_, i) => { const d = diaAtras(n - 1 - i), r = sorteio(semente(`ga|${ymd(d)}`)); const sessoes = Math.round((34 + r() * 22) * (d.getDay() % 6 ? 1 : 0.8) * (i === n - 1 ? parteDeHoje : 1)); return { data: ymd(d), sessoes, usuarios: Math.round(sessoes * (0.78 + r() * 0.1)) }; });
    const sessoes = serie.reduce((s, x) => s + x.sessoes, 0), conversoes = Math.round(sessoes * 0.052);
    const lista = (nomes: [string, number, number][]) => { const S = repartir(sessoes, nomes.map((x) => x[1])), C = repartir(conversoes, nomes.map((x) => x[2])); return nomes.map(([rotulo], i) => ({ rotulo, sessoes: S[i], conversoes: C[i] })); };
    const vis = Math.round(sessoes * 2.1), pags = repartir(vis, [46, 21, 15, 11, 7]);
    return { configurado: true, propriedade: 'exemplo', relatorio: {
      kpis: { usuarios: serie.reduce((s, x) => s + x.usuarios, 0), sessoes, visualizacoes: vis, conversoes, engajamento: 0.614, duracao_media: 97 }, serie,
      canais: lista([['Paid Social', 38, 34], ['Paid Search', 24, 38], ['Organic Search', 16, 14], ['Organic Social', 12, 6], ['Direct', 10, 8]]),
      campanhas: lista([['seletividade-formulario', 45, 45], ['introducao-alimentar', 33, 35], ['google-pesquisa', 22, 20]]),
      paginas: ['/', '/seletividade-alimentar', '/introducao-alimentar', '/sobre', '/contato'].map((caminho, i) => ({ caminho, visualizacoes: pags[i] })),
    } };
  }
  return null;
};

export const funcao = async (nome: string, body: Linha): Promise<{ data?: unknown; error?: string }> => {
  const b = await dados();
  if (nome === 'meta-ads') { const data = await metaAds(body); return data ? { data } : { error: SO_EXEMPLO }; }
  if (nome === 'google-ads') {
    if (body.action === 'estado') return { data: { conectado: true, ultimoSync: new Date(Date.now() - 12 * 60_000).toISOString(), erroSync: null, dadosDesde: ymd(diaAtras(DIAS)), desconectadoEm: null } };
    return { data: { ok: true, de: ymd(diaAtras(2)), ate: ymd(HOJE0) } };
  }
  if (nome === 'meta-leads') {
    if (body.action === 'ads_resumo') return { data: { campanhas: CAMPS.map((c) => ({ id: c.id, nome: c.nome, gasto: cent(somar(b.metaDia.filter((x) => x.camp === c.id && x.data >= body.desde && x.data <= body.ate)).spend) })) } };
    if (body.action === 'sincronizar') return { data: { novos: 0 } };
  }
  return { error: SO_EXEMPLO };
};
