// Cérebro do Atendimento IA (modelo do ai-autoreply do CRM Solvenza): monta as instruções a partir da
// configuração do número × público (wa_ia), confere o horário e chama o provedor escolhido em
// CRM › Configurações › IA & Transcrição (DeepSeek, OpenAI ou Gemini; chave em crm_chaves).
// Usado pelo simulador (ia-atendente) e, quando ligado, pelo atendimento de verdade.
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { evo, gravarMensagem } from './wa.ts'

export const HANDOFF = '##HUMANO##'

export type PerfilIa = {
  ligada: boolean; persona: string; objetivo: string; passar_humano: string; fora_horario_msg: string
  sempre: boolean; hora_ini: string; hora_fim: string; dias: number[]
}
export type Fala = { de: 'cliente' | 'ia'; texto: string }

export const perfilVazio = (): PerfilIa => ({
  ligada: false, persona: '', objetivo: '', passar_humano: '', fora_horario_msg: '',
  sempre: false, hora_ini: '08:00', hora_fim: '18:00', dias: [1, 2, 3, 4, 5],
})

export async function carregarPerfil(db: SupabaseClient, canalId: string, publico: 'lead' | 'outros'): Promise<PerfilIa> {
  const { data } = await db.from('wa_ia').select('*').eq('canal_id', canalId).eq('publico', publico).maybeSingle()
  return data ? { ...perfilVazio(), ...data, dias: (data.dias ?? []).map(Number) } : perfilVazio()
}

/** Tem o mínimo para responder (persona ou objetivo preenchidos). */
export const preenchido = (p: PerfilIa) => p.persona.trim() !== '' || p.objetivo.trim() !== ''

// Agora em São Paulo → dia da semana (0 = domingo) e minutos do dia.
function agoraSP() {
  const partes = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date())
  const dia = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[partes.find((p) => p.type === 'weekday')?.value ?? 'Sun'] ?? 0
  const h = Number(partes.find((p) => p.type === 'hour')?.value ?? 0) % 24
  const m = Number(partes.find((p) => p.type === 'minute')?.value ?? 0)
  return { dia, min: h * 60 + m }
}
const emMin = (s: string) => { const [h, m] = s.split(':').map(Number); return (h || 0) * 60 + (m || 0) }
export function dentroDoHorario(p: PerfilIa) {
  if (p.sempre) return true
  const { dia, min } = agoraSP()
  if (!p.dias.includes(dia)) return false
  const ini = emMin(p.hora_ini), fim = emMin(p.hora_fim)
  return fim <= ini ? (min >= ini || min < fim) : (min >= ini && min < fim)
}

export function instrucoes(p: PerfilIa) {
  return [
    'Você é a atendente virtual no WhatsApp da Sabrine Nutri, clínica de nutrição (atendimento de crianças e famílias). Responda em português do Brasil, de forma curta, acolhedora e natural (1 a 4 frases), como se estivesse no WhatsApp. Não invente informações (preços, horários, diagnósticos); se não souber, ofereça encaminhar para a equipe. Nunca dê orientação clínica ou de saúde: isso é sempre com a nutricionista.',
    p.persona.trim() && `Sua persona: ${p.persona.trim()}`,
    p.objetivo.trim() && `Seu objetivo: ${p.objetivo.trim()}`,
    p.passar_humano.trim() && `Passe para um humano quando: ${p.passar_humano.trim()}`,
    `Se precisar transferir para uma pessoa da equipe, responda começando com "${HANDOFF}" seguido de uma breve frase de transição.`,
  ].filter(Boolean).join('\n')
}

type Resposta = { texto: string; humano: boolean; provedor: string; modelo: string; tokens_entrada: number | null; tokens_saida: number | null }

/** Chama a IA configurada no CRM com o histórico (até 20 falas). */
export async function responder(db: SupabaseClient, p: PerfilIa, historico: Fala[]): Promise<Resposta> {
  const { data: aj } = await db.from('crm_ajustes').select('ia_provedor, ia_modelo').maybeSingle()
  const provedor = (aj?.ia_provedor ?? 'gemini') as 'gemini' | 'openai' | 'deepseek'
  const modelo = aj?.ia_modelo || (provedor === 'deepseek' ? 'deepseek-chat' : provedor === 'openai' ? 'gpt-4o-mini' : 'gemini-2.5-flash')
  const { data: k } = await db.from('crm_chaves').select('valor').eq('nome', provedor).maybeSingle()
  if (!k?.valor) throw new Error(`Falta a chave da ${provedor === 'deepseek' ? 'DeepSeek' : provedor === 'openai' ? 'OpenAI' : 'Gemini'}: cadastre em Configurações › IA & Transcrição.`)

  const sistema = instrucoes(p)
  const falas = historico.slice(-20).map((f) => ({ papel: f.de === 'cliente' ? 'user' : 'assistant', texto: f.texto.slice(0, 1500) })).filter((f) => f.texto.trim())
  let texto = ''; let te: number | null = null; let ts: number | null = null

  if (provedor === 'gemini') {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent?key=${encodeURIComponent(k.valor)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sistema }] },
        contents: falas.map((f) => ({ role: f.papel === 'user' ? 'user' : 'model', parts: [{ text: f.texto }] })),
        generationConfig: { temperature: 0.6, maxOutputTokens: 600 },
      }),
    })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(erroProvedor('Gemini', r.status))
    texto = (d?.candidates?.[0]?.content?.parts ?? []).map((x: any) => x.text ?? '').join('').trim()
    te = d?.usageMetadata?.promptTokenCount ?? null; ts = d?.usageMetadata?.candidatesTokenCount ?? null
  } else {
    const url = provedor === 'deepseek' ? 'https://api.deepseek.com/chat/completions' : 'https://api.openai.com/v1/chat/completions'
    const r = await fetch(url, {
      method: 'POST', headers: { Authorization: `Bearer ${k.valor}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: modelo, temperature: 0.6, max_tokens: 500, messages: [{ role: 'system', content: sistema }, ...falas.map((f) => ({ role: f.papel, content: f.texto }))] }),
    })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(erroProvedor(provedor === 'deepseek' ? 'DeepSeek' : 'OpenAI', r.status))
    texto = String(d?.choices?.[0]?.message?.content ?? '').trim()
    te = d?.usage?.prompt_tokens ?? null; ts = d?.usage?.completion_tokens ?? null
  }
  if (!texto) throw new Error('A IA não devolveu resposta. Tente de novo.')
  const humano = texto.includes(HANDOFF)
  if (humano) texto = texto.replace(HANDOFF, '').trim() || 'Só um momento, vou chamar alguém da equipe para continuar com você. 🙂'
  return { texto, humano, provedor, modelo, tokens_entrada: te, tokens_saida: ts }
}

function erroProvedor(nome: string, status: number) {
  if (status === 401 || status === 403) return `A ${nome} recusou a chave. Confira em Configurações › IA & Transcrição.`
  if (status === 402 || status === 429) return `A ${nome} recusou por falta de crédito ou limite de uso.`
  return `A ${nome} respondeu com erro (código ${status}). Tente de novo em instantes.`
}

// ------------------------------------------------------------------ atendimento de verdade
// Chamado pelo wa-webhook-evolution a cada mensagem de texto nova da família (regras do ai-autoreply do Solvenza):
//  * público: "lead" = contato no funil do CRM; "outros" = o resto;
//  * em branco ou desligado = não responde;
//  * lead: responde se o público estiver ligado OU a conversa estiver no modo IA; outros: só no modo IA;
//  * conversa resolvida não recebe resposta automática;
//  * fora do horário: manda a mensagem de fora do horário uma vez (não repete);
//  * se a IA pedir humano: manda a frase de transição e a conversa volta para o modo humano.
export async function atenderComIa(db: SupabaseClient, canal: { id: string; tipo: string; status: string; instancia?: string | null }, conversaId: string) {
  if (canal.tipo !== 'evolution' || canal.status !== 'conectado' || !canal.instancia) return
  const { data: conv } = await db.from('wa_conversas').select('id, telefone, contato_id, modo, situacao, nao_lidas').eq('id', conversaId).maybeSingle()
  if (!conv || conv.situacao === 'resolvida') return
  let publico: 'lead' | 'outros' = 'outros'
  if (conv.contato_id) {
    const { data: ct } = await db.from('crm_contatos').select('funil_id, arquivado_em').eq('id', conv.contato_id).maybeSingle()
    if (ct?.funil_id && !ct.arquivado_em) publico = 'lead'
  }
  const p = await carregarPerfil(db, canal.id, publico)
  if (!p.ligada && conv.modo !== 'ia') return
  if (!preenchido(p)) return
  const ligada = publico === 'lead' ? (conv.modo === 'ia' || p.ligada) : conv.modo === 'ia'
  if (!ligada) return

  const { data: msgs } = await db.from('wa_mensagens').select('direcao, texto, origem')
    .eq('conversa_id', conv.id).eq('notificacao', false).order('created_at', { ascending: false }).limit(20)
  const lista = (msgs ?? []).reverse()

  if (!dentroDoHorario(p)) {
    const msg = p.fora_horario_msg.trim()
    const ultimaSaida = [...lista].reverse().find((m: any) => m.direcao === 'saida')
    if (msg && String(ultimaSaida?.texto ?? '').trim() !== msg) await enviarDaIa(db, canal, conv, msg)
    return
  }
  const historico: Fala[] = lista.filter((m: any) => String(m.texto ?? '').trim())
    .map((m: any) => ({ de: m.direcao === 'entrada' ? 'cliente' : 'ia', texto: String(m.texto) }))
  if (!historico.length || historico[historico.length - 1].de !== 'cliente') return
  const r = await responder(db, p, historico)
  await db.from('crm_ia_uso').insert({ provedor: r.provedor, tipo: 'atendimento', modelo: r.modelo, tokens_entrada: r.tokens_entrada, tokens_saida: r.tokens_saida, user_id: null })
  await enviarDaIa(db, canal, conv, r.texto)
  if (r.humano) await db.from('wa_conversas').update({ modo: 'humano' }).eq('id', conv.id)
}

async function enviarDaIa(db: SupabaseClient, canal: { id: string; instancia?: string | null }, conv: { id: string; telefone: string; nao_lidas: number }, texto: string) {
  const r = await evo(`/message/sendText/${canal.instancia}`, { method: 'POST', body: JSON.stringify({ number: conv.telefone, text: texto }) })
  const externo = r?.key?.id ?? null
  const g = await gravarMensagem(db, canal.id, { id: conv.id, nao_lidas: conv.nao_lidas }, { direcao: 'saida', tipo: 'texto', texto, externo_id: externo, status: 'enviada', origem: 'ia' })
  // o aviso da Evolution pode chegar antes e gravar como "celular": corrige para IA
  if (g.repetida && g.id) await db.from('wa_mensagens').update({ origem: 'ia' }).eq('id', g.id)
}
