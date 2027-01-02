// Agenda da clínica vista pela IA de atendimento: horários livres (horários de atendimento − consultas − bloqueios),
// tipos de consulta com duração e valor, e marcar / remarcar / confirmar / cancelar consulta.
// Horário de Brasília fixo em UTC−3 (o Brasil não tem horário de verão desde 2019).
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

const OFFSET_H = 3
const DIA_CURTO = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const DIA_LONGO = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']
const dd = (n: number) => String(n).padStart(2, '0')

/** Partes da data no horário de Brasília. */
export function sp(d: Date) {
  const x = new Date(d.getTime() - OFFSET_H * 3_600_000)
  return { ano: x.getUTCFullYear(), mes: x.getUTCMonth() + 1, dia: x.getUTCDate(), dow: x.getUTCDay(), h: x.getUTCHours(), min: x.getUTCMinutes() }
}
/** Data/hora de Brasília → instante. */
export const deSp = (ano: number, mes: number, dia: number, h: number, min: number) => new Date(Date.UTC(ano, mes - 1, dia, h + OFFSET_H, min))
export const chaveSlot = (d: Date) => { const s = sp(d); return `${s.ano}-${dd(s.mes)}-${dd(s.dia)} ${dd(s.h)}:${dd(s.min)}` }
export const textoSlot = (d: Date) => { const s = sp(d); return `${DIA_CURTO[s.dow]} ${dd(s.dia)}/${dd(s.mes)} às ${dd(s.h)}:${dd(s.min)}` }
export const textoLongo = (d: Date) => { const s = sp(d); return `${DIA_LONGO[s.dow]}, ${dd(s.dia)}/${dd(s.mes)}, às ${dd(s.h)}:${dd(s.min)}` }
export const lerSlot = (t: string) => {
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})$/)
  return m ? deSp(+m[1], +m[2], +m[3], +m[4], +m[5]) : null
}

export type Tipo = { codigo: string; nome: string; duracao_min: number; valor: number | null; ativo: boolean }
export async function tiposAtivos(db: SupabaseClient): Promise<Tipo[]> {
  const { data } = await db.from('ges_tipos_consulta').select('*').eq('ativo', true).order('ordem')
  return (data ?? []) as Tipo[]
}

// Feriados nacionais de data fixa: a IA não oferece horário neles (outros dias fechados = Bloquear horário na Agenda)
const FERIADOS = new Set(['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'])
const feriado = (mes: number, dia: number) => FERIADOS.has(`${dd(mes)}-${dd(dia)}`)

type Faixa = { dia_semana: number; inicio: string; fim: string }
const emMin = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + (m || 0) }

/** Treino da IA (Simulador): as consultas vão para ia_treino_consultas, nunca para a agenda de verdade. */
export type Treino = { sessao: string; userId?: string | null }
export const tabelaConsultas = (treino?: Treino) => (treino ? 'ia_treino_consultas' : 'crm_consultas')
// Enquanto a clínica não cadastra os horários de atendimento, SÓ o treino usa estes (seg a sex).
const HORARIOS_TESTE: Faixa[] = [1, 2, 3, 4, 5].flatMap((d) => [{ dia_semana: d, inicio: '08:00', fim: '12:00' }, { dia_semana: d, inicio: '13:30', fim: '18:00' }])
async function faixasDeAtendimento(db: SupabaseClient, treino?: Treino): Promise<Faixa[]> {
  const { data } = await db.from('ges_horarios').select('dia_semana, inicio, fim')
  return data?.length ? data as Faixa[] : treino ? HORARIOS_TESTE : []
}

/** Ocupado entre [a, b)? (consultas não canceladas + bloqueios; no treino, também as consultas de teste) */
async function ocupacao(db: SupabaseClient, de: Date, ate: Date, ignorar?: string, treino?: Treino) {
  const [c, b, t] = await Promise.all([
    db.from('crm_consultas').select('id, inicio, duracao_min').neq('status', 'cancelada')
      .gte('inicio', new Date(de.getTime() - 8 * 3_600_000).toISOString()).lt('inicio', ate.toISOString()),
    db.from('ges_bloqueios').select('inicio, fim').lt('inicio', ate.toISOString()).gt('fim', de.toISOString()),
    treino ? db.from('ia_treino_consultas').select('id, inicio, duracao_min').neq('status', 'cancelada')
      .gte('inicio', new Date(de.getTime() - 8 * 3_600_000).toISOString()).lt('inicio', ate.toISOString()) : Promise.resolve({ data: [] }),
  ])
  const faixas: [number, number][] = []
  for (const k of [...(c.data ?? []), ...(t.data ?? [])] as { id: string; inicio: string; duracao_min: number }[]) {
    if (k.id === ignorar) continue
    const i = new Date(k.inicio).getTime(); faixas.push([i, i + k.duracao_min * 60_000])
  }
  for (const x of b.data ?? []) faixas.push([new Date(x.inicio).getTime(), new Date(x.fim).getTime()])
  return faixas
}

/** Horários livres para uma consulta de `duracao` minutos, a partir de daqui a 2 h, nos próximos `dias` dias. */
export async function horariosLivres(db: SupabaseClient, duracao: number, opts: { dias?: number; max?: number; porDia?: number; treino?: Treino } = {}) {
  const dias = opts.dias ?? 14, max = opts.max ?? 12, porDia = opts.porDia ?? 3
  const faixas = await faixasDeAtendimento(db, opts.treino)
  if (!faixas.length) return []
  const agora = new Date()
  const inicio = new Date(agora.getTime() + 2 * 3_600_000)
  const fimJanela = new Date(agora.getTime() + (dias + 1) * 86_400_000)
  const ocup = await ocupacao(db, inicio, fimJanela, undefined, opts.treino)
  const livre = (a: number, b: number) => !ocup.some(([x, y]) => a < y && b > x)
  const hoje = sp(agora)
  const out: Date[] = []
  for (let n = 0; n <= dias && out.length < max; n++) {
    const base = deSp(hoje.ano, hoje.mes, hoje.dia + n, 0, 0)
    const s = sp(base)
    const doDia: Date[] = []
    if (feriado(s.mes, s.dia)) continue
    for (const f of faixas.filter((x) => x.dia_semana === s.dow).sort((a, b) => a.inicio.localeCompare(b.inicio))) {
      for (let m = emMin(f.inicio); m + duracao <= emMin(f.fim); m += 30) {
        const t = deSp(s.ano, s.mes, s.dia, Math.floor(m / 60), m % 60)
        if (t < inicio) continue
        if (livre(t.getTime(), t.getTime() + duracao * 60_000)) doDia.push(t)
      }
    }
    // espalha pelo dia (manhã e tarde) em vez de pegar só os primeiros
    if (doDia.length <= porDia) out.push(...doDia)
    else for (let i = 0; i < porDia; i++) out.push(doDia[Math.round((i * (doDia.length - 1)) / (porDia - 1))])
  }
  return out.slice(0, max)
}

/** O horário ainda cabe na agenda (dentro do atendimento e sem conflito)? */
export async function cabe(db: SupabaseClient, quando: Date, duracao: number, ignorarConsulta?: string, treino?: Treino) {
  if (quando.getTime() < Date.now() + 30 * 60_000) return false
  const s = sp(quando)
  if (feriado(s.mes, s.dia)) return false
  const faixas = (await faixasDeAtendimento(db, treino)).filter((f) => f.dia_semana === s.dow)
  const m = s.h * 60 + s.min
  if (!faixas.some((f) => m >= emMin(f.inicio) && m + duracao <= emMin(f.fim))) return false
  const ocup = await ocupacao(db, quando, new Date(quando.getTime() + duracao * 60_000), ignorarConsulta, treino)
  const a = quando.getTime(), b = a + duracao * 60_000
  return !ocup.some(([x, y]) => a < y && b > x)
}

/** Próxima consulta agendada do contato (no treino, a da conversa simulada). */
export async function proximaConsulta(db: SupabaseClient, contatoId: string | null, treino?: Treino) {
  if (!contatoId && !treino) return null
  const { data } = await db.from(tabelaConsultas(treino)).select('id, inicio, tipo, duracao_min, confirmada_em, confirmacao_enviada_em')
    .eq(treino ? 'sessao' : 'contato_id', treino ? treino.sessao : contatoId!).eq('status', 'agendada').gte('inicio', new Date().toISOString()).order('inicio').limit(1)
  return data?.[0] ?? null
}

/** Profissional padrão das consultas: a admin cujo nome tem "Sabrine" (senão a primeira admin). */
export async function profissionalPadrao(db: SupabaseClient) {
  const { data } = await db.from('np_perfis').select('user_id, nome').eq('papel', 'admin').eq('status', 'ativo')
  const lista = (data ?? []) as { user_id: string; nome: string }[]
  return (lista.find((p) => /sabrine/i.test(p.nome)) ?? lista[0])?.user_id ?? null
}

/** Leva o contato para a etapa (ex.: /consulta agendada/i) se ele ainda estiver antes dela. */
export async function avancarEtapa(db: SupabaseClient, contatoId: string, padrao: RegExp) {
  const { data: c } = await db.from('crm_contatos').select('funil_id, etapa_id').eq('id', contatoId).maybeSingle()
  if (!c?.funil_id) return // fora do funil: só a equipe coloca
  const { data: es } = await db.from('crm_etapas').select('id, nome, ordem, tipo').eq('funil_id', c.funil_id).order('ordem')
  const alvo = (es ?? []).find((x: any) => padrao.test(x.nome))
  const atual = (es ?? []).find((x: any) => x.id === c.etapa_id)
  if (alvo && atual && atual.tipo === 'aberta' && atual.ordem < alvo.ordem) await db.from('crm_contatos').update({ etapa_id: alvo.id }).eq('id', contatoId)
}
