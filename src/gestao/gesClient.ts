import { supabase } from '@/lib/supabase';

// Gestão · pacientes: tipos, rótulos e o roteiro da anamnese (pré-anamnese da Sabrine, 10 blocos, na íntegra).
export type Situacao = 'ativo' | 'inativo' | 'falecido';
export type PacienteLinha = {
  id: string; nome: string; nascimento: string | null; responsavel: string | null; telefone: string | null; telefone_digitos: string; email: string | null; cidade: string | null;
  situacao: Situacao; nao_contatar: boolean; modalidade: 'presencial' | 'online' | null; diagnosticos: string | null; revisar: string[]; origem: string; contato_id: string | null;
  app_paciente_id: string | null; arquivado_em: string | null; created_at: string; primeira: string | null; ultima: string | null; ultimo_procedimento: string | null;
  registros: number; so_primeira: boolean; proxima: string | null; documentos: number; formulario: 'novo' | 'aberto' | null;
};
export type Paciente = {
  id: string; nome: string; nome_original: string | null; nascimento: string | null; responsavel: string | null; telefone: string | null; telefone_digitos: string; email: string | null;
  cidade: string | null; indicado_por: string | null; modalidade: 'presencial' | 'online' | null; situacao: Situacao; nao_contatar: boolean; motivo: string | null; diagnosticos: string | null;
  alergias: string | null; medicamentos: string | null; suplementos: string | null; observacoes: string | null; revisar: string[]; origem: 'manual' | 'lista' | 'documento' | 'crm';
  contato_id: string | null; app_paciente_id: string | null; arquivado_em: string | null; created_at: string;
};
export type FonteLinha = { arquivo: string; pagina: number; linha: number; nome: string; telefone: string; email: string; data: string; procedimento: string };
export type Atendimento = { id: string; paciente_id: string; data: string; procedimento: string; evolucao: string | null; conduta: string | null; profissional_nome: string | null; consulta_id: string | null; fonte: FonteLinha[] | null; criado_por: string | null; created_at: string };
export type Alimento = { id: string; nome: string; grupo: GrupoAlimento; nota: string | null; fonte: string | null };
export type Medida = { id: string; data: string; peso_kg: number | null; altura_cm: number | null; cintura_cm: number | null; braco_cm: number | null; observacao: string | null };
export type Documento = { id: string; tipo: string; titulo: string; arquivo_nome: string | null; caminho: string | null; data: string | null; data_precisao: 'dia' | 'mes'; conteudo: string | null; tamanho: number | null; importado: boolean; formulario_id: string | null; criado_por: string | null; created_at: string };

export type GrupoAlimento = 'seguro' | 'aprendizagem' | 'aproximacao' | 'recusado' | 'perdido';
export const GRUPOS: { id: GrupoAlimento; rot: string; dica: string }[] = [
  { id: 'seguro', rot: 'Seguros', dica: 'Come bem e com frequência' },
  { id: 'aprendizagem', rot: 'Em aprendizagem', dica: 'Já prova, ainda oscila' },
  { id: 'aproximacao', rot: 'Em aproximação', dica: 'Olha, toca ou cheira' },
  { id: 'recusado', rot: 'Recusados', dica: 'Não aceita hoje' },
  { id: 'perdido', rot: 'Perdidos', dica: 'Comia e deixou de comer' },
];
export const TIPO_DOC: Record<string, string> = { prescricao: 'Prescrição', pedido_exames: 'Pedido de exames', exame: 'Resultado de exame', plano: 'Plano terapêutico', carta: 'Carta', relatorio: 'Relatório', outro: 'Outro' };
export const SITUACAO: Record<Situacao, string> = { ativo: 'Ativo', inativo: 'Inativo', falecido: 'Falecido' };

/** 'AAAA-MM-DD' → dd/mm/aaaa, sem passar por fuso. */
export const dia = (d: string | null | undefined) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const diaOuMes = (d: string | null, precisao: 'dia' | 'mes') => (!d ? 'sem data' : precisao === 'mes' ? `${MESES[Number(d.slice(5, 7)) - 1]} de ${d.slice(0, 4)}` : dia(d));
export const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// ------------------------------------------------------------------ anamnese
export type Pergunta = { id: string; rot: string; tipo?: 'texto' | 'curto' | 'opcoes' | 'uma'; op?: string[] };
export type Bloco = { id: string; titulo: string; sub?: string; perguntas: Pergunta[] };
const SN = ['Sim', 'Não'];
export const ANAMNESE: Bloco[] = [
  { id: 'motivo', titulo: 'Motivo da consulta', perguntas: [
    { id: 'motivo', rot: 'Qual o principal motivo da procura pelo acompanhamento nutricional?' },
    { id: 'preocupacoes', rot: 'Quais são as maiores preocupações em relação à saúde e à alimentação?' },
    { id: 'espera', rot: 'O que espera alcançar com o acompanhamento?' },
  ] },
  { id: 'saude', titulo: 'Histórico de saúde', perguntas: [
    { id: 'diagnostico', rot: 'Possui algum diagnóstico ou condição de saúde? Qual?' },
    { id: 'investigacao', rot: 'Está em investigação diagnóstica?' },
    { id: 'medicamentos', rot: 'Faz uso de medicamentos? Nome, dose e horário' },
    { id: 'suplementos', rot: 'Faz uso de vitaminas, minerais ou suplementos? Quais?' },
    { id: 'alergia', rot: 'Possui alergia ou intolerância alimentar? Qual?' },
    { id: 'cirurgias', rot: 'Já realizou cirurgias ou internações? Por qual motivo?' },
    { id: 'antibioticos', rot: 'Fez uso de antibióticos nos últimos seis meses?', tipo: 'uma', op: SN },
    { id: 'familia', rot: 'Existe histórico familiar de diabetes, obesidade, doenças intestinais, alergias, doenças autoimunes, TEA ou TDAH?' },
  ] },
  { id: 'neuro', titulo: 'Neurodesenvolvimento e acompanhamentos', sub: 'Preencher quando aplicável.', perguntas: [
    { id: 'neuro_diag', rot: 'Possui diagnóstico de', tipo: 'opcoes', op: ['TEA', 'TDAH', 'Síndrome de Down', 'Paralisia cerebral', 'Outro diagnóstico', 'Em investigação', 'Não possui diagnóstico'] },
    { id: 'profissionais', rot: 'Quais profissionais acompanham atualmente?' },
    { id: 'comportamento', rot: 'Apresenta alterações de comportamento, agitação, desatenção, rigidez ou dificuldades de comunicação?' },
    { id: 'medicacao_apetite', rot: 'Faz uso de medicação que interfere no apetite, sono ou comportamento?' },
    { id: 'escola', rot: 'Frequenta escola? Qual período?', tipo: 'curto' },
    { id: 'escola_obs', rot: 'Existe alguma observação da escola sobre alimentação ou comportamento?' },
  ] },
  { id: 'alimentar', titulo: 'Histórico alimentar', perguntas: [
    { id: 'descreve', rot: 'Como descreve atualmente a alimentação do paciente?' },
    { id: 'dificuldade', rot: 'Apresenta alguma dificuldade alimentar?', tipo: 'opcoes', op: ['Seletividade alimentar', 'Recusa de novos alimentos', 'Aceita poucos alimentos', 'Dificuldade com determinadas texturas', 'Dificuldade de mastigação', 'Dificuldade de deglutição', 'Pouco apetite', 'Excesso de apetite', 'Preferência por doces ou carboidratos', 'Come apenas alimentos específicos ou de determinadas marcas', 'Não apresenta dificuldades'] },
    { id: 'aceita', rot: 'Quais são os alimentos que aceita atualmente?' },
    { id: 'nao_aceita', rot: 'Quais alimentos não aceita de jeito nenhum?' },
    { id: 'mudanca', rot: 'Houve alguma mudança recente no padrão alimentar?' },
    { id: 'refeicoes', rot: 'Como costuma se comportar durante as refeições?' },
    { id: 'telas_comer', rot: 'Precisa de telas, distrações ou ajuda para comer?' },
  ] },
  { id: 'rotina', titulo: 'Rotina e sono', perguntas: [
    { id: 'horarios', rot: 'Que horas costuma acordar e dormir?', tipo: 'curto' },
    { id: 'dorme_bem', rot: 'Dorme bem durante a noite?', tipo: 'uma', op: ['Sim', 'Não', 'Às vezes'] },
    { id: 'ronca', rot: 'Ronca ou dorme com a boca aberta?', tipo: 'curto' },
    { id: 'acorda', rot: 'Acorda durante a noite?', tipo: 'curto' },
    { id: 'telas_refeicao', rot: 'Utiliza celular, televisão ou tablet durante as refeições?', tipo: 'curto' },
    { id: 'telas_dia', rot: 'Quanto tempo, aproximadamente, permanece em telas por dia?', tipo: 'curto' },
    { id: 'atividade', rot: 'Pratica atividade física? Qual e quantas vezes por semana?', tipo: 'curto' },
  ] },
  { id: 'intestino', titulo: 'Funcionamento intestinal e sintomas', perguntas: [
    { id: 'intestino', rot: 'Como funciona o intestino?', tipo: 'uma', op: ['Todos os dias', 'Dia sim, dia não', 'A cada 3 dias ou mais', 'Evacua várias vezes ao dia'] },
    { id: 'sint_intestino', rot: 'Apresenta', tipo: 'opcoes', op: ['Constipação', 'Diarreia', 'Gases', 'Distensão abdominal', 'Dor abdominal', 'Refluxo', 'Náuseas', 'Fezes com restos de alimentos', 'Nenhum desses sintomas'] },
    { id: 'queixa_digestao', rot: 'Existe alguma queixa relacionada à digestão ou ao intestino que gostaria de relatar?' },
    { id: 'sint_gerais', rot: 'Apresenta frequentemente', tipo: 'opcoes', op: ['Cansaço', 'Sonolência', 'Dificuldade de concentração', 'Irritabilidade', 'Dor de cabeça', 'Alterações de pele', 'Queda de cabelo', 'Outros sintomas'] },
  ] },
  { id: 'dia', titulo: 'Rotina alimentar', sub: 'O que costuma consumir em um dia habitual.', perguntas: [
    { id: 'cafe', rot: 'Café da manhã', tipo: 'curto' }, { id: 'lanche_m', rot: 'Lanche da manhã', tipo: 'curto' }, { id: 'almoco', rot: 'Almoço', tipo: 'curto' },
    { id: 'lanche_t', rot: 'Lanche da tarde', tipo: 'curto' }, { id: 'jantar', rot: 'Jantar', tipo: 'curto' }, { id: 'ceia', rot: 'Ceia', tipo: 'curto' },
    { id: 'agua', rot: 'Consome água regularmente?', tipo: 'uma', op: ['Sim', 'Não', 'Pouco'] },
    { id: 'preferencia', rot: 'Tem alguma preferência ou restrição alimentar?' },
  ] },
  { id: 'exames', titulo: 'Exames e documentos', sub: 'Os arquivos ficam na aba Documentos.', perguntas: [
    { id: 'tem_exames', rot: 'Possui exames laboratoriais recentes?', tipo: 'uma', op: SN },
    { id: 'tem_relatorios', rot: 'Possui avaliações ou relatórios de outros profissionais?', tipo: 'uma', op: SN },
  ] },
  { id: 'extra', titulo: 'Sinais físicos e informações adicionais', perguntas: [
    { id: 'sinais', rot: 'A criança apresenta', tipo: 'opcoes', op: ['Barriga muito distendida', 'Queda de cabelo', 'Unhas frágeis', 'Pele muito seca', 'Olheiras', 'Palidez', 'Feridas recorrentes na boca'] },
    { id: 'adicional', rot: 'Alguma informação importante sobre a saúde, o desenvolvimento, o comportamento ou a alimentação que ainda não foi perguntada?' },
  ] },
];
export type Respostas = Record<string, string | string[]>;
export const respondida = (v: string | string[] | undefined) => (Array.isArray(v) ? v.length > 0 : !!v?.trim());

// conclusão: regras da apostila dela. O sistema sugere; quem decide é a Sabrine.
export const GRAUS = ['Leve', 'Moderado', 'Severo'] as const;
export const grauPorAlimentos = (n: number) => (n >= 20 ? 'Leve' : n >= 10 ? 'Moderado' : 'Severo');
export const RITMO: Record<string, string> = { Leve: '4 a 6 semanas', Moderado: '8 a 12 semanas', Severo: 'até 6 meses' };
export const PERFIS: { id: string; como: string; conduzir: string }[] = [
  { id: 'Hipersensível', como: 'Ânsia, incômodo com cheiro e com misturas', conduzir: 'Texturas parecidas, uma mudança por vez' },
  { id: 'Hipossensível', como: 'Morde objetos, come rápido, busca crocância', conduzir: 'Alimentos que pedem mastigação e pausas' },
  { id: 'Rígido', como: 'Mesma marca, mesmo prato, mesmo preparo', conduzir: 'Mudança mínima e alimento ponte' },
  { id: 'Ansioso', como: 'Chora ou foge antes da refeição', conduzir: 'Tirar a cobrança e explorar brincando' },
  { id: 'Misto', como: 'Combina características', conduzir: 'Plano combinado' },
];

// ------------------------------------------------------------------ formulário da família
export type DadosFormulario = { respondente: string; parentesco: string; nome: string; nascimento: string; telefone: string; email: string; cidade: string };
export type Formulario = {
  id: string; paciente_id: string; dados: Partial<DadosFormulario>; respostas: Respostas; aceite_em: string | null; expira_em: string; aberto_em: string | null;
  salvo_em: string | null; enviado_em: string | null; conferido_em: string | null; cancelado_em: string | null; created_at: string;
};
// o hash do link não é legível pela tela: as colunas vão uma a uma
export const COLUNAS_FORM = 'id, paciente_id, dados, respostas, aceite_em, expira_em, aberto_em, salvo_em, enviado_em, conferido_em, cancelado_em, created_at';
export async function chamarFormulario<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('gestao-formulario', { body });
  if (error) {
    let msg = 'Sem conexão. Confira a internet e tente de novo.';
    try { msg = (await (error as { context?: Response }).context?.json())?.erro ?? msg; } catch { /* sem corpo: mantém a mensagem */ }
    throw new Error(msg);
  }
  return data as T;
}
