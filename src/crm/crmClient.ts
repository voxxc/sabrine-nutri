// CRM da Sabrine Nutri · acesso a dados e utilidades.
// Tabelas crm_* (supabase/migrations/20261214120000_crm_nucleo.sql). Sem tipos gerados: cliente sem tipagem.
import { np } from '@/terapia/npClient';
import { clienteComDemo, demoLigado, funcaoDemo } from './demo/estado';

// com os "dados de exemplo" ligados, as telas de anúncio e o Dashboard leem campanhas e leads inventados (./demo)
export const crm = demoLigado ? clienteComDemo() : np;

export type CrmTipoEtapa = 'aberta' | 'ganho' | 'perdido';
export type CrmFunil = { id: string; nome: string; ordem: number; padrao: boolean; arquivado: boolean };
export type CrmEtapa = { id: string; funil_id: string; nome: string; cor: string; ordem: number; tipo: CrmTipoEtapa };
export type CrmOrigem = { id: string; nome: string; ordem: number; ativo: boolean };

export type CrmContato = {
  id: string;
  nome: string;
  telefone: string | null;
  telefone_digitos: string | null;
  email: string | null;
  cidade: string | null;
  crianca_nome: string | null;
  crianca_nascimento: string | null;
  queixa: string | null;
  origem_id: string | null;
  indicado_por: string | null;
  /** null = fora do funil ("Nenhum"): só conversa, ainda não é lead da pipeline */
  funil_id: string | null;
  etapa_id: string | null;
  posicao: number;
  etapa_desde: string;
  responsavel_id: string | null;
  valor_previsto: number | null;
  valor_fechado: number | null;
  fechado_em: string | null;
  motivo_perda: string | null;
  observacoes: string | null;
  paciente_id: string | null;
  arquivado_em: string | null;
  parentesco?: string | null;
  objetivo?: CrmObjetivo | null;
  objetivo_detalhe?: string | null;
  encaminhado_por?: string | null;
  modalidade?: 'presencial' | 'online' | null;
  triagem_resumo?: string | null;
  triagem_por?: 'ia' | 'equipe' | null;
  triagem_em?: string | null;
  created_at: string;
  updated_at: string;
};

// Triagem: o objetivo principal de quem procura a clínica (a IA de atendimento preenche; a equipe pode corrigir)
export type CrmObjetivo = 'introducao' | 'seletividade' | 'saudavel' | 'encaminhamento' | 'outro';
export const OBJETIVO_ROTULO: Record<CrmObjetivo, string> = {
  introducao: 'Introdução alimentar', seletividade: 'Seletividade alimentar', saudavel: 'Alimentação saudável',
  encaminhamento: 'Encaminhamento profissional', outro: 'Outro',
};

export type CrmTipoEvento = 'criado' | 'etapa' | 'responsavel' | 'nota' | 'ligacao' | 'whatsapp' | 'email' | 'consulta' | 'paciente' | 'tarefa' | 'lead';
export type CrmEvento = { id: string; contato_id: string; tipo: CrmTipoEvento; texto: string | null; autor_id: string | null; created_at: string };

export type CrmTarefa = {
  id: string;
  titulo: string;
  descricao: string | null;
  contato_id: string | null;
  responsavel_id: string | null;
  prazo: string | null;
  concluida_em: string | null;
  criado_por: string | null;
  created_at: string;
  contato?: { id: string; nome: string; crianca_nome: string | null } | null;
};

export type CrmPessoa = { user_id: string; nome: string; papel: string };

// ------------------------------------------------------------------ rótulos
export const EVENTO_ROTULO: Record<CrmTipoEvento, string> = {
  criado: 'Criado',
  etapa: 'Etapa',
  responsavel: 'Responsável',
  nota: 'Nota',
  ligacao: 'Ligação',
  whatsapp: 'WhatsApp',
  email: 'E-mail',
  consulta: 'Consulta',
  paciente: 'Paciente',
  tarefa: 'Tarefa',
  lead: 'Anúncio',
};
export const EVENTOS_MANUAIS: CrmTipoEvento[] = ['nota', 'ligacao', 'whatsapp', 'email', 'consulta'];

export const CORES_ETAPA: { id: string; rot: string }[] = [
  { id: 'areia', rot: 'Areia' },
  { id: 'salvia', rot: 'Sálvia' },
  { id: 'ceu', rot: 'Céu' },
  { id: 'caramelo', rot: 'Caramelo' },
  { id: 'oliva', rot: 'Oliva' },
  { id: 'damasco', rot: 'Damasco' },
  { id: 'lavanda', rot: 'Lavanda' },
];
export const TIPO_ETAPA_ROTULO: Record<CrmTipoEtapa, string> = { aberta: 'Em andamento', ganho: 'Fechou', perdido: 'Não seguiu' };

// ------------------------------------------------------------------ telefone (Brasil)
/** Só dígitos, com 55 na frente quando é número brasileiro sem DDI. */
export const telefoneCanonico = (t: string | null | undefined) => {
  const d = (t ?? '').replace(/\D/g, '');
  if (!d) return '';
  if ((d.length === 10 || d.length === 11) && !d.startsWith('55')) return `55${d}`;
  return d;
};
/** (45) 99999-9999 para exibir. */
export const telefoneBonito = (t: string | null | undefined) => {
  let d = (t ?? '').replace(/\D/g, '');
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) d = d.slice(2);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return t ?? '';
};
/** Os 8 últimos dígitos: o mesmo número com ou sem o 9 extra e com ou sem DDI. */
export const chaveTelefone = (t: string | null | undefined) => (t ?? '').replace(/\D/g, '').slice(-8);
export const linkWhatsApp = (t: string | null | undefined) => {
  const c = telefoneCanonico(t);
  return c ? `https://wa.me/${c}` : null;
};

// ------------------------------------------------------------------ datas e valores
export const idadeTexto = (nasc: string | null | undefined) => {
  if (!nasc) return '';
  const n = new Date(`${nasc}T12:00:00`);
  const h = new Date();
  let meses = (h.getFullYear() - n.getFullYear()) * 12 + (h.getMonth() - n.getMonth());
  if (h.getDate() < n.getDate()) meses -= 1;
  if (meses < 0) return '';
  if (meses < 24) return `${meses} ${meses === 1 ? 'mês' : 'meses'}`;
  const anos = Math.floor(meses / 12);
  return `${anos} anos`;
};
export const diasDesde = (iso: string | null | undefined) =>
  iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)) : null;
export const dinheiro = (v: number | null | undefined) =>
  v == null ? '' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
export const dataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
export const dataCurta = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
/** valor de <input type="datetime-local"> a partir de ISO (hora local). */
export const paraInputDataHora = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
export const numeroOuNulo = (s: string) => {
  const t = s.replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

// ------------------------------------------------------------------ cargas
export const carregarConfig = async () => {
  const [f, e, o] = await Promise.all([
    crm.from('crm_funis').select('*').order('ordem'),
    crm.from('crm_etapas').select('*').order('ordem'),
    crm.from('crm_origens').select('*').order('ordem'),
  ]);
  return {
    funis: (f.data ?? []) as CrmFunil[],
    etapas: (e.data ?? []) as CrmEtapa[],
    origens: (o.data ?? []) as CrmOrigem[],
  };
};

export const carregarPessoas = async (): Promise<CrmPessoa[]> => {
  const { data } = await crm.from('np_perfis').select('user_id, nome, papel')
    .in('papel', ['admin', 'profissional', 'atendente']).eq('status', 'ativo').order('nome');
  return (data ?? []) as CrmPessoa[];
};

export const carregarContatos = async (filtro: { funil?: string; incluirArquivados?: boolean } = {}) => {
  let q = crm.from('crm_contatos').select('*');
  if (filtro.funil) q = q.eq('funil_id', filtro.funil);
  if (!filtro.incluirArquivados) q = q.is('arquivado_em', null);
  const { data } = await q.order('posicao').order('created_at');
  return (data ?? []) as CrmContato[];
};

/** Coloca o contato no fim da etapa escolhida, ou tira do funil (null = "Nenhum"). */
export const patchDaEtapa = async (etapa: CrmEtapa | null): Promise<Partial<CrmContato>> => {
  if (!etapa) return { funil_id: null, etapa_id: null };
  const { data } = await crm.from('crm_contatos').select('posicao').eq('etapa_id', etapa.id).order('posicao', { ascending: false }).limit(1);
  return { funil_id: etapa.funil_id, etapa_id: etapa.id, posicao: (((data ?? [])[0] as { posicao: number } | undefined)?.posicao ?? 0) + 1000 };
};

/** Busca contato já existente pelo telefone (com ou sem 9/DDI) ou e-mail. */
export const acharDuplicado = async (telefone: string, email: string) => {
  const chave = chaveTelefone(telefone);
  const em = email.trim().toLowerCase();
  if (chave.length < 8 && !em) return null;
  const filtros: string[] = [];
  if (chave.length >= 8) filtros.push(`telefone_digitos.like.%${chave}`);
  if (em) filtros.push(`email.ilike.${em}`);
  const { data } = await crm.from('crm_contatos').select('id, nome, crianca_nome').or(filtros.join(',')).limit(1);
  return ((data ?? [])[0] ?? null) as { id: string; nome: string; crianca_nome: string | null } | null;
};

export const contarTarefasAtrasadas = async (uid: string) => {
  const { count } = await crm.from('crm_tarefas').select('id', { count: 'exact', head: true })
    .is('concluida_em', null).eq('responsavel_id', uid).lt('prazo', new Date().toISOString());
  return count ?? 0;
};

/** Posição para soltar um card entre dois vizinhos (ordem fracionária, sem renumerar a coluna). */
export const posicaoEntre = (antes: number | null, depois: number | null) => {
  if (antes == null && depois == null) return 1000;
  if (antes == null) return (depois as number) - 1000;
  if (depois == null) return antes + 1000;
  return (antes + depois) / 2;
};

// ------------------------------------------------------------------ WhatsApp
export type WaCanal = {
  id: string;
  tipo: 'evolution' | 'meta' | 'instagram';
  meta_page_id?: string | null;
  ig_user_id?: string | null;
  ig_username?: string | null;
  nome: string;
  status: 'desconectado' | 'aguardando_qr' | 'conectado' | 'erro';
  telefone: string | null;
  instancia: string | null;
  qrcode: string | null;
  meta_app_id: string | null;
  meta_waba_id: string | null;
  meta_phone_number_id: string | null;
  meta_verify_token: string;
  criar_contato: boolean;
  padrao: boolean;
  ultimo_erro: string | null;
  verificado_em: string | null;
  /** titular do número (WhatsApp por pessoa) */
  dono_id?: string | null;
};
export type WaConversa = {
  id: string;
  foto_path?: string | null;
  canal_id: string;
  telefone: string;
  nome: string | null;
  usuario?: string | null;
  contato_id: string | null;
  ultima_mensagem: string | null;
  ultima_em: string | null;
  ultima_entrada_em: string | null;
  nao_lidas: number;
  arquivada: boolean;
  created_at?: string;
  /** atendimento (modelo Solvenza) */
  responsavel_id?: string | null;
  situacao?: 'aberta' | 'resolvida';
  modo?: 'humano' | 'ia';
  transferida_em?: string | null;
  transferida_por?: string | null;
  fixada_em?: string | null;
  favorita?: boolean;
  silenciada_ate?: string | null;
  etiquetas?: string[];
  /** bloqueada no WhatsApp do número (menu do botão direito) */
  bloqueada?: boolean;
  contato?: { id: string; nome: string; crianca_nome: string | null } | null;
};
export type WaMensagem = {
  id: string;
  conversa_id: string;
  direcao: 'entrada' | 'saida';
  tipo: string;
  texto: string | null;
  midia_path: string | null;
  midia_mime: string | null;
  midia_nome: string | null;
  status: string;
  erro: string | null;
  enviado_por: string | null;
  criado_em_whatsapp: string | null;
  created_at: string;
  origem?: 'crm' | 'celular' | 'ia' | null;
  transcricao?: string | null;
  /** recursos do WhatsApp (31/12/2026): reação na bolha, apagada/editada com hora e histórico, resposta (citação) */
  externo_id?: string | null;
  reacoes?: { emoji: string; de: 'eu' | 'contato'; em?: string }[] | null;
  apagada_em?: string | null;
  editada_em?: string | null;
  edicoes?: { texto: string; ate: string }[] | null;
  citada_externo_id?: string | null;
  citada_texto?: string | null;
  citada_de_mim?: boolean | null;
};
export const STATUS_CANAL: Record<WaCanal['status'], string> = {
  desconectado: 'Desconectado', aguardando_qr: 'Aguardando leitura do QR', conectado: 'Conectado', erro: 'Com erro',
};

/** Chama uma função do servidor e devolve { data } ou { error } já com a mensagem legível. */
export const chamarFuncao = async <T = any>(nome: string, body: Record<string, unknown>): Promise<{ data?: T; error?: string }> => {
  const demo = demoLigado ? await funcaoDemo(nome, body) : null;
  if (demo) return demo as { data?: T; error?: string };
  const { data, error } = await crm.functions.invoke(nome, { body });
  if (error) {
    let msg = 'Não foi possível completar. Tente de novo.';
    try { const j = await error.context?.json?.(); if (j?.error) msg = j.error; } catch { /* resposta sem json */ }
    return { error: msg };
  }
  if (data?.error) return { error: data.error };
  return { data: data as T };
};

export const contarNaoLidas = async () => {
  const [{ data }, { data: prefs }] = await Promise.all([
    crm.from('wa_conversas').select('id, nao_lidas').gt('nao_lidas', 0).eq('arquivada', false),
    // silenciada ou arquivada por quem está logado (botão direito na conversa) não conta
    crm.from('wa_conversa_prefs').select('conversa_id, arquivada, silenciada_ate'),
  ]);
  const fora = new Set(((prefs ?? []) as { conversa_id: string; arquivada: boolean; silenciada_ate: string | null }[])
    .filter((p) => p.arquivada || (p.silenciada_ate && new Date(p.silenciada_ate).getTime() > Date.now())).map((p) => p.conversa_id));
  return ((data ?? []) as { id: string; nao_lidas: number }[]).filter((c) => !fora.has(c.id)).reduce((s, c) => s + c.nao_lidas, 0);
};

// ------------------------------------------------------------------ Lead Ads da Meta
export type MetaConexao = {
  id: string; nome: string; app_id: string | null; page_id: string; page_nome: string | null; verify_token: string;
  status: 'desconectado' | 'conectado' | 'erro'; ultimo_erro: string | null; verificado_em: string | null; ultima_sincronizacao: string | null;
  funil_id: string | null; etapa_id: string | null; responsavel_id: string | null; criar_tarefa: boolean;
  ad_account_id?: string | null;
};
export type MetaLead = {
  id: string; conexao_id: string | null; leadgen_id: string; form_nome: string | null; ad_id?: string | null; ad_nome: string | null; campanha_id: string | null; campanha_nome: string | null;
  respostas: { campo: string; valor: string }[]; nome: string | null; telefone: string | null; email: string | null;
  contato_id: string | null; contato_novo: boolean; recebido_por: 'webhook' | 'sincronizacao' | 'teste'; erro: string | null;
  criado_em_meta: string | null; created_at: string;
};

// ------------------------------------------------------------------ consultas e custos (Dashboard)
export type ConsultaStatus = 'agendada' | 'realizada' | 'faltou' | 'cancelada';
export type CrmConsulta = {
  id: string; contato_id: string; profissional_id: string | null; inicio: string; duracao_min: number;
  tipo: 'primeira' | 'retorno' | 'avaliacao' | 'outra'; status: ConsultaStatus; observacao: string | null; created_at: string;
  valor?: number | null;
  marcada_por?: 'ia' | 'equipe' | null; confirmacao_enviada_em?: string | null; confirmada_em?: string | null;
};
export const TIPO_CONSULTA: Record<CrmConsulta['tipo'], string> = { primeira: 'Primeira consulta', retorno: 'Retorno', avaliacao: 'Avaliação', outra: 'Outra' };
export const STATUS_CONSULTA: Record<ConsultaStatus, string> = { agendada: 'Agendada', realizada: 'Realizada', faltou: 'Não compareceu', cancelada: 'Cancelada' };
export type CrmCusto = { id: string; nome: string; valor_mensal: number; inicio: string; fim: string | null };
/** Origem que vale para o lead, como no CRM Solvenza: a escolhida; senão, Indicação quando há quem indicou; senão, Off-tráfego. Nunca "sem origem". */
export const OFF_TRAFEGO = 'Off-tráfego';
export const origemDe = (c: { origem_id: string | null; indicado_por?: string | null }, origens: CrmOrigem[]): { id: string; nome: string } => {
  const o = origens.find((x) => x.id === c.origem_id) ?? (!c.origem_id && c.indicado_por?.trim() ? origens.find((x) => /^indica/i.test(x.nome)) : undefined);
  return o ?? { id: 'off', nome: OFF_TRAFEGO };
};
/** Origem paga (tráfego): anúncio da Meta ou Google. O resto é off-tráfego. */
export const origemPaga = (nome: string | null | undefined) => !!nome && /an[uú]ncio|meta|google/i.test(nome);

// Gestão · tipos de consulta (mesmo código de crm_consultas.tipo), com duração e valor
export type GesTipoConsulta = { codigo: CrmConsulta['tipo']; nome: string; duracao_min: number; valor: number | null; ativo: boolean; ordem: number };
export const carregarTiposConsulta = async (): Promise<GesTipoConsulta[]> => {
  const { data } = await crm.from('ges_tipos_consulta').select('*').order('ordem');
  return (data ?? []) as GesTipoConsulta[];
};

/** Leva o contato para a etapa que casa com o padrão (ex.: /consulta agendada/i), só se ele ainda estiver antes dela. */
export const avancarEtapaPara = async (contatoId: string, padrao: RegExp) => {
  const { data: c } = await crm.from('crm_contatos').select('funil_id, etapa_id').eq('id', contatoId).maybeSingle();
  if (!(c as { funil_id: string | null } | null)?.funil_id) return false; // fora do funil: só a equipe coloca
  const { data: es } = await crm.from('crm_etapas').select('*').eq('funil_id', (c as { funil_id: string }).funil_id).order('ordem');
  const etapas = (es ?? []) as CrmEtapa[];
  const alvo = etapas.find((x) => padrao.test(x.nome));
  const atual = etapas.find((x) => x.id === (c as { etapa_id: string }).etapa_id);
  if (!alvo || !atual || atual.tipo !== 'aberta' || atual.ordem >= alvo.ordem) return false;
  const { error } = await crm.from('crm_contatos').update({ etapa_id: alvo.id }).eq('id', contatoId);
  return !error;
};

export type GesHorario = { id: string; dia_semana: number; inicio: string; fim: string };
export type GesBloqueio = { id: string; inicio: string; fim: string; motivo: string | null };
export const DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
