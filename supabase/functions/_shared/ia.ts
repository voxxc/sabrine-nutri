// Cérebro do Atendimento IA (modelo do ai-autoreply do CRM Solvenza): monta as instruções a partir da
// configuração do número × público (wa_ia), confere o horário e chama o provedor escolhido em
// CRM › Configurações › Integrações (DeepSeek, OpenAI ou Gemini; chave em crm_chaves).
// Usado pelo simulador (ia-atendente) e, quando ligado, pelo atendimento de verdade.
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { evo, gravarMensagem } from './wa.ts'
import { avancarEtapa, cabe, chaveSlot, horariosLivres, lerSlot, profissionalPadrao, proximaConsulta, sp, tabelaConsultas, textoLongo, textoSlot, tiposAtivos, type Treino } from './agenda.ts'

export const HANDOFF = '##HUMANO##'

export type PerfilIa = {
  ligada: boolean; persona: string; objetivo: string; passar_humano: string; fora_horario_msg: string
  sempre: boolean; hora_ini: string; hora_fim: string; dias: number[]
  agendar: boolean; confirmar_vespera: boolean; lembrete_horas: number | null; lembrete_msg: string
}
export type Fala = { de: 'cliente' | 'ia'; texto: string }

export const perfilVazio = (): PerfilIa => ({
  ligada: false, persona: '', objetivo: '', passar_humano: '', fora_horario_msg: '',
  sempre: false, hora_ini: '08:00', hora_fim: '18:00', dias: [1, 2, 3, 4, 5],
  agendar: true, confirmar_vespera: true, lembrete_horas: null, lembrete_msg: '',
})

/** Comportamento padrão da clínica (simulador sem número, ou número com a IA ainda em branco). */
export const perfilPadrao = (): PerfilIa => ({
  ...perfilVazio(), ligada: true, sempre: true,
  persona: 'Você é a assistente virtual da Sabrine Nutri, clínica da nutricionista Sabrine Zambiazi. Fala de um jeito leve, acolhedor e direto, como uma boa recepcionista no WhatsApp.',
  objetivo: 'Acolher a família, entender quem é a criança (nome e idade) e o que procuram, explicar como funciona a primeira consulta e os valores, e oferecer os horários livres para marcar.',
  passar_humano: 'Dúvida de saúde da criança, pedido de desconto ou convênio, reclamação, ou quando a família pedir para falar com uma pessoa.',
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

// ------------------------------------------------------------------ instruções + agenda
// Marcações que a IA escreve no fim da resposta (a família não vê): o sistema executa e tira do texto.
const RE_ACAO = /##\s*(AGENDAR|REMARCAR|CONFIRMOU|CANCELAR)\b([^#]*)##/gi
export type Acao =
  | { tipo: 'agendar'; quando: string; consulta: string }
  | { tipo: 'remarcar'; quando: string }
  | { tipo: 'confirmou' }
  | { tipo: 'cancelar' }

export type Licao = { pergunta: string; resposta_ruim: string | null; certo: string }
/** Correções feitas pela equipe no Simulador ("essa resposta ficou ruim, o certo era assim"). */
export async function carregarLicoes(db: SupabaseClient): Promise<Licao[]> {
  const { data } = await db.from('ia_licoes').select('pergunta, resposta_ruim, certo').eq('ativa', true).order('created_at', { ascending: false }).limit(60)
  return (data ?? []) as Licao[]
}
const umaLinha = (t: string, n: number) => t.replace(/##/g, '').replace(/\s+/g, ' ').trim().slice(0, n)
const textoLicoes = (l: Licao[]) => l.length && [
  'CORREÇÕES DA EQUIPE. A clínica já corrigiu respostas suas: siga estas orientações sempre que a situação for a mesma ou parecida, adaptando ao que a família disse. Elas valem mais do que a persona e o objetivo; se duas se contradisserem, vale a que vem primeiro (é a mais nova). Só não valem para inventar horário fora da lista de horários livres.',
  ...l.map((x, i) => `${i + 1}. Quando a família disser algo como: "${umaLinha(x.pergunta, 400)}"${x.resposta_ruim ? `\n   Não responda assim: "${umaLinha(x.resposta_ruim, 400)}"` : ''}\n   O certo é: ${umaLinha(x.certo, 1200)}`),
].join('\n')

export function instrucoes(p: PerfilIa, contexto = '', licoes: Licao[] = []) {
  return [
    'Você é a atendente virtual no WhatsApp da Sabrine Nutri, clínica de nutrição infantil da nutricionista Sabrine Zambiazi (introdução alimentar, seletividade alimentar, alimentação saudável e casos encaminhados por outros profissionais). Responda em português do Brasil, de forma curta, acolhedora e natural (1 a 4 frases), como se estivesse no WhatsApp. Não invente informações (preços, horários, diagnósticos); se não souber, ofereça encaminhar para a equipe. Nunca dê orientação clínica ou de saúde: acolha e diga que a Sabrine avalia isso na consulta.',
    'Durante a conversa, procure entender (sem parecer um formulário, uma ou duas perguntas por vez): quem está falando (mãe, pai…), o nome e a idade da criança, o objetivo principal (introdução alimentar, seletividade alimentar, alimentação saudável, encaminhamento de outro profissional — e de quem — ou outro motivo, nas palavras da família), a cidade e se prefere presencial ou online.',
    p.persona.trim() && `Sua persona: ${p.persona.trim()}`,
    p.objetivo.trim() && `Seu objetivo: ${p.objetivo.trim()}`,
    p.passar_humano.trim() && `Passe para um humano quando: ${p.passar_humano.trim()}`,
    `Se precisar transferir para uma pessoa da equipe, responda começando com "${HANDOFF}" seguido de uma breve frase de transição.`,
    contexto,
    textoLicoes(licoes),
  ].filter(Boolean).join('\n\n')
}

/** O que a IA precisa saber da clínica agora: data, tipos e valores, horários livres e a consulta já marcada. */
export async function contextoAgenda(db: SupabaseClient, p: PerfilIa, contatoId: string | null, treino?: Treino) {
  const agora = new Date(); const s = sp(agora)
  const linhas: string[] = [`Agora: ${textoLongo(agora).replace(/, às /, ' ')} (${s.ano}), horário de Brasília.`]
  const tipos = await tiposAtivos(db)
  if (tipos.length) linhas.push('Consultas e valores:\n' + tipos.map((t) => `- ${t.nome} (código ${t.codigo}): ${t.duracao_min} minutos${t.valor != null ? `, R$ ${Number(t.valor).toLocaleString('pt-BR')}` : ''}`).join('\n'))
  if (!p.agendar) { linhas.push('Você NÃO marca consultas: quando a família quiser marcar, passe para a equipe.'); return linhas.join('\n\n') }

  const marcada = await proximaConsulta(db, contatoId, treino)
  let jaConsultou = false
  if (contatoId) {
    const { count } = await db.from('crm_consultas').select('id', { count: 'exact', head: true }).eq('contato_id', contatoId).eq('status', 'realizada')
    jaConsultou = (count ?? 0) > 0
  }
  const paraOferecer = tipos.filter((t) => t.codigo === 'primeira' || (t.codigo === 'retorno' && (jaConsultou || !contatoId)))
  for (const t of paraOferecer) {
    const livres = await horariosLivres(db, t.duracao_min, { treino })
    linhas.push(livres.length
      ? `Horários livres para ${t.nome} (ofereça só estes, 2 ou 3 por vez):\n` + livres.map((d) => `- ${textoSlot(d)} [${chaveSlot(d)}]`).join('\n')
      : `Não há horário livre cadastrado para ${t.nome} nos próximos dias: diga que a equipe vai verificar e passe para um humano.`)
  }
  if (marcada) {
    const t = tipos.find((x) => x.codigo === marcada.tipo)
    linhas.push(`Esta família JÁ TEM consulta marcada: ${textoLongo(new Date(marcada.inicio))} (${t?.nome ?? marcada.tipo})${marcada.confirmada_em ? ', já confirmada' : marcada.confirmacao_enviada_em ? ', mensagem de confirmação enviada, aguardando resposta' : ''}.`)
  }
  linhas.push([
    'Como marcar (escreva a marcação numa linha separada, no FIM da resposta; a família não vê):',
    '- Quando a família ESCOLHER um dos horários livres e você já souber o nome da criança: confirme o horário na resposta e termine com ##AGENDAR AAAA-MM-DD HH:MM codigo## (use exatamente o valor entre colchetes e o código do tipo, ex.: ##AGENDAR 2026-12-22 09:00 primeira##).',
    marcada ? '- Para trocar o horário da consulta já marcada por um horário livre: ##REMARCAR AAAA-MM-DD HH:MM##' : '',
    marcada ? '- Se a família confirmar que vem na consulta já marcada: ##CONFIRMOU##' : '',
    marcada ? '- Se a família pedir para desmarcar: ##CANCELAR## (diga que, quando quiserem, é só chamar para remarcar).' : '',
    '- Nunca marque horário fora da lista nem invente horários. Nunca escreva essas marcações em outra situação.',
  ].filter(Boolean).join('\n'))
  return linhas.join('\n\n')
}

/** Tira as marcações do texto e devolve as ações pedidas. */
export function lerAcoes(texto: string): { texto: string; acoes: Acao[] } {
  const acoes: Acao[] = []
  for (const m of texto.matchAll(RE_ACAO)) {
    const tipo = m[1].toUpperCase(); const arg = m[2].trim().split(/\s+/)
    if (tipo === 'AGENDAR' && arg.length >= 2) acoes.push({ tipo: 'agendar', quando: `${arg[0]} ${arg[1]}`, consulta: (arg[2] ?? 'primeira').toLowerCase() })
    else if (tipo === 'REMARCAR' && arg.length >= 2) acoes.push({ tipo: 'remarcar', quando: `${arg[0]} ${arg[1]}` })
    else if (tipo === 'CONFIRMOU') acoes.push({ tipo: 'confirmou' })
    else if (tipo === 'CANCELAR') acoes.push({ tipo: 'cancelar' })
  }
  return { texto: texto.replace(RE_ACAO, '').replace(/\n{3,}/g, '\n\n').trim(), acoes }
}

/** Descreve a ação (simulador e histórico). */
export const descreverAcao = (a: Acao) => {
  if (a.tipo === 'agendar') { const d = lerSlot(a.quando); return `marcar consulta (${a.consulta}) ${d ? textoLongo(d) : a.quando}` }
  if (a.tipo === 'remarcar') { const d = lerSlot(a.quando); return `remarcar a consulta para ${d ? textoLongo(d) : a.quando}` }
  return a.tipo === 'confirmou' ? 'marcar a consulta como confirmada pela família' : 'desmarcar a consulta'
}

export const TEXTO_HORARIO_OCUPADO = 'Puxa, esse horário acabou de ser preenchido. Vou pedir para a equipe confirmar outro horário com você, tudo bem?'

/** Executa as ações na agenda (no treino, na agenda de teste). Devolve o que deu errado (para a IA não prometer o que não aconteceu). */
export async function executarAcoes(db: SupabaseClient, contatoId: string | null, acoes: Acao[], treino?: Treino) {
  const falhas: string[] = []
  const tabela = tabelaConsultas(treino)
  for (const a of acoes) {
    if (a.tipo === 'agendar') {
      const quando = lerSlot(a.quando)
      const tipos = await tiposAtivos(db)
      const t = tipos.find((x) => x.codigo === a.consulta) ?? tipos.find((x) => x.codigo === 'primeira') ?? tipos[0]
      if (!quando || !t || !(await cabe(db, quando, t.duracao_min, undefined, treino))) { falhas.push('horario'); continue }
      const comum = { inicio: quando.toISOString(), tipo: t.codigo, duracao_min: t.duracao_min }
      const { error } = await db.from(tabela).insert(treino
        ? { ...comum, sessao: treino.sessao, criado_por: treino.userId ?? null }
        : { ...comum, contato_id: contatoId, profissional_id: await profissionalPadrao(db), marcada_por: 'ia', criado_por: null })
      if (error) { console.error('agendar', error.message); falhas.push('horario'); continue }
      if (contatoId) await avancarEtapa(db, contatoId, /consulta agendada/i)
    } else {
      const k = await proximaConsulta(db, contatoId, treino)
      if (!k) { falhas.push('sem_consulta'); continue }
      if (a.tipo === 'confirmou') await db.from(tabela).update({ confirmada_em: new Date().toISOString() }).eq('id', k.id)
      else if (a.tipo === 'cancelar') await db.from(tabela).update({ status: 'cancelada' }).eq('id', k.id)
      else {
        const quando = lerSlot(a.quando)
        if (!quando || !(await cabe(db, quando, k.duracao_min, k.id, treino))) { falhas.push('horario'); continue }
        await db.from(tabela).update({ inicio: quando.toISOString(), confirmada_em: null, confirmacao_enviada_em: null }).eq('id', k.id)
      }
    }
  }
  return falhas
}

// ------------------------------------------------------------------ chamada ao provedor
type Chamada = { texto: string; provedor: string; modelo: string; tokens_entrada: number | null; tokens_saida: number | null }

async function chamar(db: SupabaseClient, sistema: string, falas: { papel: 'user' | 'assistant'; texto: string }[], opt: { json?: boolean; max?: number; temp?: number } = {}): Promise<Chamada> {
  const { data: aj } = await db.from('crm_ajustes').select('ia_provedor, ia_modelo').maybeSingle()
  const provedor = (aj?.ia_provedor ?? 'gemini') as 'gemini' | 'openai' | 'deepseek'
  const modelo = aj?.ia_modelo || (provedor === 'deepseek' ? 'deepseek-chat' : provedor === 'openai' ? 'gpt-4o-mini' : 'gemini-flash-latest')
  const { data: k } = await db.from('crm_chaves').select('valor').eq('nome', provedor).maybeSingle()
  if (!k?.valor) throw new Error(`Falta a chave da ${provedor === 'deepseek' ? 'DeepSeek' : provedor === 'openai' ? 'OpenAI' : 'Gemini'}: cadastre em Configurações › Integrações.`)
  const max = opt.max ?? 600, temp = opt.temp ?? 0.6
  let texto = ''; let te: number | null = null; let ts: number | null = null

  if (provedor === 'gemini') {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent?key=${encodeURIComponent(k.valor)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sistema }] },
        contents: falas.map((f) => ({ role: f.papel === 'user' ? 'user' : 'model', parts: [{ text: f.texto }] })),
        generationConfig: { temperature: temp, maxOutputTokens: /2\.5-flash/.test(modelo) ? max : max * 4, // modelos que pensam gastam tokens antes de responder
           ...(opt.json ? { responseMimeType: 'application/json' } : {}), ...(/2\.5-flash/.test(modelo) ? { thinkingConfig: { thinkingBudget: 0 } } : {}) },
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
      body: JSON.stringify({
        model: modelo, temperature: temp, max_tokens: max, ...(opt.json ? { response_format: { type: 'json_object' } } : {}),
        messages: [{ role: 'system', content: sistema }, ...falas.map((f) => ({ role: f.papel, content: f.texto }))],
      }),
    })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(erroProvedor(provedor === 'deepseek' ? 'DeepSeek' : 'OpenAI', r.status))
    texto = String(d?.choices?.[0]?.message?.content ?? '').trim()
    te = d?.usage?.prompt_tokens ?? null; ts = d?.usage?.completion_tokens ?? null
  }
  return { texto, provedor, modelo, tokens_entrada: te, tokens_saida: ts }
}

const paraFalas = (historico: Fala[]) => historico.slice(-20)
  .map((f) => ({ papel: (f.de === 'cliente' ? 'user' : 'assistant') as 'user' | 'assistant', texto: f.texto.slice(0, 1500) }))
  .filter((f) => f.texto.trim())

type Resposta = Chamada & { humano: boolean; acoes: Acao[] }

/** Chama a IA configurada no CRM com o histórico (até 20 falas) e o contexto da agenda. */
export async function responder(db: SupabaseClient, p: PerfilIa, historico: Fala[], contexto = ''): Promise<Resposta> {
  const c = await chamar(db, instrucoes(p, contexto, await carregarLicoes(db)), paraFalas(historico))
  if (!c.texto) throw new Error('A IA não devolveu resposta. Tente de novo.')
  const { texto: semAcoes, acoes } = lerAcoes(c.texto)
  let texto = semAcoes
  const humano = texto.includes(HANDOFF)
  if (humano) texto = texto.replace(HANDOFF, '').trim() || 'Só um momento, vou chamar alguém da equipe para continuar com você.'
  return { ...c, texto, humano, acoes }
}

// ------------------------------------------------------------------ triagem
export type Triagem = {
  parentesco?: string | null; crianca_nome?: string | null; crianca_idade?: string | null; cidade?: string | null
  objetivo?: 'introducao' | 'seletividade' | 'saudavel' | 'encaminhamento' | 'outro' | null
  objetivo_detalhe?: string | null; encaminhado_por?: string | null; modalidade?: 'presencial' | 'online' | null; resumo?: string | null
}
const OBJETIVOS = ['introducao', 'seletividade', 'saudavel', 'encaminhamento', 'outro']

/** Lê a conversa e devolve a ficha de triagem (só o que a família disse; o resto vem nulo). */
export async function extrairTriagem(db: SupabaseClient, historico: Fala[]): Promise<{ triagem: Triagem; uso: Chamada } | null> {
  const conversa = historico.slice(-30).map((f) => `${f.de === 'cliente' ? 'FAMÍLIA' : 'CLÍNICA'}: ${f.texto.slice(0, 800)}`).join('\n')
  if (!historico.some((f) => f.de === 'cliente')) return null
  const sistema = `Você lê conversas de WhatsApp de uma clínica de nutrição infantil e preenche a ficha de triagem. Responda SÓ um objeto JSON com estas chaves (use null quando a família não disse):
{"parentesco": "quem fala com a clínica: Mãe, Pai, Avó, Responsável…",
 "crianca_nome": "nome da criança",
 "crianca_idade": "idade como a família disse, ex.: 3 anos, 8 meses",
 "cidade": "cidade",
 "objetivo": "um destes códigos: introducao (introdução alimentar), seletividade (seletividade alimentar / come pouco ou poucos alimentos), saudavel (alimentação saudável), encaminhamento (veio encaminhado por outro profissional), outro",
 "objetivo_detalhe": "se objetivo for outro ou encaminhamento: o motivo nas palavras da família",
 "encaminhado_por": "profissional que encaminhou (nome e especialidade), se houver",
 "modalidade": "presencial ou online",
 "resumo": "resumo da conversa em 1 a 3 frases, para a nutricionista ler antes da consulta"}
Não invente nada.`
  const uso = await chamar(db, sistema, [{ papel: 'user', texto: conversa }], { json: true, max: 500, temp: 0 })
  let t: any
  try { t = JSON.parse(uso.texto.replace(/^```(json)?|```$/g, '').trim()) } catch { return null }
  const txt = (v: unknown, n = 300) => (typeof v === 'string' && v.trim() && v.trim().toLowerCase() !== 'null' ? v.trim().slice(0, n) : null)
  return {
    uso,
    triagem: {
      parentesco: txt(t.parentesco, 40), crianca_nome: txt(t.crianca_nome, 120), crianca_idade: txt(t.crianca_idade, 40), cidade: txt(t.cidade, 80),
      objetivo: OBJETIVOS.includes(t.objetivo) ? t.objetivo : null, objetivo_detalhe: txt(t.objetivo_detalhe, 2000),
      encaminhado_por: txt(t.encaminhado_por, 120), modalidade: t.modalidade === 'presencial' || t.modalidade === 'online' ? t.modalidade : null,
      resumo: txt(t.resumo, 4000),
    },
  }
}

/** Grava a triagem no contato sem apagar o que a equipe já preencheu. */
export async function gravarTriagem(db: SupabaseClient, contatoId: string, t: Triagem) {
  const { data: c } = await db.from('crm_contatos').select('*').eq('id', contatoId).maybeSingle()
  if (!c) return
  const patch: Record<string, unknown> = {}
  const se = (campo: string, v: unknown) => { if (v != null && (c[campo] == null || c[campo] === '')) patch[campo] = v }
  se('parentesco', t.parentesco); se('crianca_nome', t.crianca_nome); se('cidade', t.cidade); se('objetivo', t.objetivo)
  se('objetivo_detalhe', t.objetivo_detalhe); se('encaminhado_por', t.encaminhado_por); se('modalidade', t.modalidade)
  if (t.crianca_idade && !c.crianca_nascimento && !c.queixa) patch.queixa = `Idade informada: ${t.crianca_idade}`
  if (c.triagem_por !== 'equipe') {
    const resumo = [t.resumo, t.crianca_idade ? `Idade informada: ${t.crianca_idade}.` : null].filter(Boolean).join(' ')
    if (resumo) patch.triagem_resumo = resumo
    patch.triagem_por = 'ia'; patch.triagem_em = new Date().toISOString()
  }
  if (Object.keys(patch).length) await db.from('crm_contatos').update(patch).eq('id', contatoId)
}

function erroProvedor(nome: string, status: number) {
  if (status === 401 || status === 403) return `A ${nome} recusou a chave. Confira em Configurações › Integrações.`
  if (status === 402 || status === 429) return `A ${nome} recusou por falta de crédito ou limite de uso.`
  return `A ${nome} respondeu com erro (código ${status}). Tente de novo em instantes.`
}

const registrarUso = (db: SupabaseClient, c: Chamada, tipo: string, userId: string | null = null) =>
  db.from('crm_ia_uso').insert({ provedor: c.provedor, tipo, modelo: c.modelo, tokens_entrada: c.tokens_entrada, tokens_saida: c.tokens_saida, user_id: userId })
export { registrarUso, chamar as chamarIa }

/** Histórico da conversa para a IA (áudio entra pela transcrição). */
export async function historicoDa(db: SupabaseClient, conversaId: string, limite = 20): Promise<Fala[]> {
  const { data: msgs } = await db.from('wa_mensagens').select('direcao, texto, transcricao, tipo')
    .eq('conversa_id', conversaId).eq('notificacao', false).order('created_at', { ascending: false }).limit(limite)
  return (msgs ?? []).reverse()
    .map((m: any) => ({ de: m.direcao === 'entrada' ? 'cliente' : 'ia', texto: String(m.texto ?? '').trim() || (m.transcricao ? `[áudio] ${m.transcricao}` : '') }) as Fala)
    .filter((f) => f.texto.trim())
}

// ------------------------------------------------------------------ atendimento de verdade
// Chamado pelo wa-webhook-evolution a cada mensagem nova da família (texto, ou áudio já transcrito):
//  * público: "lead" = contato no funil do CRM; "outros" = o resto;
//  * em branco ou desligado = não responde;
//  * lead: responde se o público estiver ligado OU a conversa estiver no modo IA; outros: só no modo IA;
//  * conversa resolvida não recebe resposta automática;
//  * fora do horário: manda a mensagem de fora do horário uma vez (não repete);
//  * se a IA pedir humano: manda a frase de transição e a conversa volta para o modo humano;
//  * marcações de agenda viram consulta de verdade; depois a triagem do contato é atualizada.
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

  const historico = await historicoDa(db, conv.id)
  if (!dentroDoHorario(p)) {
    const msg = p.fora_horario_msg.trim()
    const ultimaSaida = [...historico].reverse().find((m) => m.de === 'ia')
    if (msg && String(ultimaSaida?.texto ?? '').trim() !== msg) await enviarDaIa(db, canal, conv, msg)
    return
  }
  if (!historico.length || historico[historico.length - 1].de !== 'cliente') return
  const contexto = await contextoAgenda(db, p, conv.contato_id ?? null)
  const r = await responder(db, p, historico, contexto)
  await registrarUso(db, r, 'atendimento')
  let texto = r.texto
  let humano = r.humano
  if (r.acoes.length && conv.contato_id) {
    const falhas = await executarAcoes(db, conv.contato_id, r.acoes)
    if (falhas.includes('horario')) {
      texto = TEXTO_HORARIO_OCUPADO
      humano = true
    }
  } else if (r.acoes.length) humano = true
  await enviarDaIa(db, canal, conv, texto)
  if (humano) await db.from('wa_conversas').update({ modo: 'humano' }).eq('id', conv.id)

  // triagem: depois de responder (não atrasa a família)
  if (conv.contato_id) {
    try {
      const t = await extrairTriagem(db, [...historico, { de: 'ia', texto }])
      if (t) { await registrarUso(db, t.uso, 'triagem'); await gravarTriagem(db, conv.contato_id, t.triagem) }
    } catch (e) { console.error('triagem', (e as Error).message) }
  }
}

export async function enviarDaIa(db: SupabaseClient, canal: { id: string; instancia?: string | null }, conv: { id: string; telefone: string; nao_lidas: number }, texto: string) {
  const r = await evo(`/message/sendText/${canal.instancia}`, { method: 'POST', body: JSON.stringify({ number: conv.telefone, text: texto }) })
  const externo = r?.key?.id ?? null
  const g = await gravarMensagem(db, canal.id, { id: conv.id, nao_lidas: conv.nao_lidas }, { direcao: 'saida', tipo: 'texto', texto, externo_id: externo, status: 'enviada', origem: 'ia' })
  // o aviso da Evolution pode chegar antes e gravar como "celular": corrige para IA
  if (g.repetida && g.id) await db.from('wa_mensagens').update({ origem: 'ia' }).eq('id', g.id)
}
