// Peças comuns das funções de WhatsApp (wa-canais, wa-enviar, wa-webhook-evolution, wa-webhook-meta).
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status })

export const GRAPH = 'https://graph.facebook.com/v21.0'
export const EVO_URL = (Deno.env.get('EVOLUTION_API_URL') ?? '').replace(/\/+$/, '')
export const EVO_KEY = Deno.env.get('EVOLUTION_API_KEY') ?? ''
export const URL_PUBLICA = (Deno.env.get('SUPABASE_PUBLIC_URL') ?? Deno.env.get('NP_SITE_URL') ?? '').replace(/\/+$/, '')

export const admin = (): SupabaseClient => createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  { auth: { autoRefreshToken: false, persistSession: false } },
)

/** Quem chama e o papel dele no sistema (np_perfis). */
export async function quemChama(db: SupabaseClient, req: Request) {
  const bearer = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!bearer) return null
  const { data } = await db.auth.getUser(bearer)
  const user = data?.user
  if (!user) return null
  const { data: p } = await db.from('np_perfis').select('papel, status, nome').eq('user_id', user.id).maybeSingle()
  if (!p || p.status !== 'ativo') return null
  return { id: user.id, papel: p.papel as string, nome: p.nome as string, admin: p.papel === 'admin', crm: ['admin', 'profissional', 'atendente'].includes(p.papel) }
}

// ------------------------------------------------------------------ segredo do webhook da Evolution
async function hmacHex(chave: string, texto: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(chave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(texto))
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('')
}
export const segredoWebhookEvolution = () => hmacHex(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', 'wa-webhook-evolution')
export const assinaturaMeta = (appSecret: string, corpo: string) => hmacHex(appSecret, corpo)
/** comparação em tempo constante */
export const iguais = (a: string, b: string) => {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

// ------------------------------------------------------------------ telefone
/** Só dígitos com DDI; número brasileiro sem DDI ganha 55. */
export const telefoneCanonico = (t: string | null | undefined) => {
  const d = (t ?? '').replace(/\D/g, '')
  if ((d.length === 10 || d.length === 11) && !d.startsWith('55')) return `55${d}`
  return d
}
/** Igual à coluna gerada wa_conversas.chave: id do Instagram inteiro; telefone pelos 8 últimos dígitos. */
export const chave = (t: string) => { const d = t.replace(/\D/g, ''); return d.length > 14 ? d : d.slice(-8) }

// ------------------------------------------------------------------ Evolution
export async function evo(caminho: string, init: RequestInit = {}) {
  if (!EVO_URL || !EVO_KEY) throw new Error('A Evolution (WhatsApp por QR code) ainda não foi instalada no servidor.')
  const r = await fetch(`${EVO_URL}${caminho}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', apikey: EVO_KEY, ...(init.headers ?? {}) },
  })
  const texto = await r.text()
  let corpo: any = null
  try { corpo = texto ? JSON.parse(texto) : null } catch { corpo = { texto } }
  if (!r.ok) {
    const msg = corpo?.response?.message ?? corpo?.message ?? corpo?.error ?? texto
    throw new Error(`Evolution ${r.status}: ${Array.isArray(msg) ? msg.join('; ') : String(msg).slice(0, 300)}`)
  }
  return corpo
}

/** Webhook interno: a Evolution chama a função pela rede da stack (sem passar pela internet). */
export async function urlWebhookEvolution() {
  return `http://api-gw:8000/functions/v1/wa-webhook-evolution?k=${await segredoWebhookEvolution()}`
}
// MESSAGES_DELETE / MESSAGES_EDITED: apagada "para todos" e editada aparecem no CRM com a hora (31/12/2026)
export const EVENTOS_EVOLUTION = ['MESSAGES_UPSERT', 'MESSAGES_UPDATE', 'MESSAGES_DELETE', 'MESSAGES_EDITED', 'SEND_MESSAGE', 'CONNECTION_UPDATE', 'QRCODE_UPDATED']

/** Regrava o webhook da instância com a lista atual de eventos (instâncias antigas não tinham delete/edited). */
export async function garantirWebhook(instancia: string) {
  const url = await urlWebhookEvolution()
  await evo(`/webhook/set/${instancia}`, {
    method: 'POST',
    body: JSON.stringify({ webhook: { enabled: true, url, byEvents: false, base64: true, events: EVENTOS_EVOLUTION } }),
  })
}

// ------------------------------------------------------------------ mídia
const EXT: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/amr': 'amr',
  'video/mp4': 'mp4', 'video/3gpp': '3gp', 'application/pdf': 'pdf',
}
export async function salvarMidia(db: SupabaseClient, canalId: string, conversaId: string, bytes: Uint8Array, mime: string, nome?: string | null) {
  const base = (mime || 'application/octet-stream').split(';')[0].trim()
  const ext = EXT[base] ?? (nome?.includes('.') ? nome.split('.').pop()!.toLowerCase().slice(0, 8) : 'bin')
  const caminho = `${canalId}/${conversaId}/${crypto.randomUUID()}.${ext}`
  const { error } = await db.storage.from('wa-midia').upload(caminho, bytes, { contentType: base, upsert: false })
  if (error) throw new Error(`storage: ${error.message}`)
  return caminho
}
export const deBase64 = (b64: string) => {
  const limpo = b64.includes(',') ? b64.slice(b64.indexOf(',') + 1) : b64
  const bin = atob(limpo)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

// ------------------------------------------------------------------ conversa e mensagem
type Canal = { id: string; tipo: string; criar_contato: boolean; dono_id?: string | null }

/** Acha (ou cria) a conversa do número no canal e liga ao contato do CRM. */
export async function conversaDo(db: SupabaseClient, canal: Canal, telefone: string, nome: string | null, podeCriarContato: boolean, usuario?: string | null) {
  const ig = canal.tipo === 'instagram'
  const tel = ig ? telefone.replace(/\D/g, '') : telefoneCanonico(telefone)
  const k = chave(tel)
  const { data: atual } = await db.from('wa_conversas').select('*').eq('canal_id', canal.id).eq('chave', k).maybeSingle()
  if (atual) {
    if ((nome && !atual.nome) || (usuario && !atual.usuario)) await db.from('wa_conversas').update({ nome: atual.nome ?? nome, usuario: atual.usuario ?? usuario ?? null }).eq('id', atual.id)
    if (!atual.contato_id && !ig) {
      const contato = await acharContato(db, k)
      if (contato) {
        await db.from('wa_conversas').update({ contato_id: contato }).eq('id', atual.id)
        atual.contato_id = contato
      }
    }
    return atual
  }
  let contato = ig ? null : await acharContato(db, k)
  if (!contato && podeCriarContato && canal.criar_contato) contato = await criarContato(db, ig ? null : tel, nome ?? (usuario ? `@${usuario}` : null), ig ? 'instagram' : 'whatsapp', canal.dono_id ?? null)
  // Responsável (modelo Solvenza): número compartilhado ou sem titular = sem responsável (aba Entrada);
  // número de uma pessoa só = a titular.
  let responsavel: string | null = canal.dono_id ?? null
  if (responsavel) {
    const { count } = await db.from('wa_canal_pessoas').select('user_id', { count: 'exact', head: true }).eq('canal_id', canal.id).eq('vinculado', true)
    if ((count ?? 0) > 0) responsavel = null
  }
  const { data: nova, error } = await db.from('wa_conversas')
    .insert({ canal_id: canal.id, telefone: tel, nome, usuario: usuario ?? null, contato_id: contato, responsavel_id: responsavel })
    .select('*').single()
  if (error) {
    // corrida: outra requisição criou no mesmo instante
    const { data: outra } = await db.from('wa_conversas').select('*').eq('canal_id', canal.id).eq('chave', k).maybeSingle()
    if (outra) return outra
    throw new Error(`conversa: ${error.message}`)
  }
  return nova
}

async function acharContato(db: SupabaseClient, k: string) {
  if (k.length < 8) return null
  const { data } = await db.from('crm_contatos').select('id').like('telefone_digitos', `%${k}`)
    .is('arquivado_em', null).order('created_at', { ascending: false }).limit(1)
  return (data?.[0]?.id as string | undefined) ?? null
}

/** Número novo escrevendo: vira contato na 1ª etapa do funil padrão, origem WhatsApp. */
// Número com titular (WhatsApp por pessoa): o contato novo já entra com a titular como responsável.
async function criarContato(db: SupabaseClient, tel: string | null, nome: string | null, origemNome: 'whatsapp' | 'instagram' = 'whatsapp', responsavel: string | null = null) {
  const { data: funil } = await db.from('crm_funis').select('id').eq('padrao', true).eq('arquivado', false).maybeSingle()
  if (!funil) return null
  const { data: etapa } = await db.from('crm_etapas').select('id').eq('funil_id', funil.id).order('ordem').limit(1).maybeSingle()
  if (!etapa) return null
  const { data: origem } = await db.from('crm_origens').select('id').ilike('nome', origemNome).maybeSingle()
  const { data: ult } = await db.from('crm_contatos').select('posicao').eq('etapa_id', etapa.id).order('posicao', { ascending: false }).limit(1)
  const { data, error } = await db.from('crm_contatos').insert({
    nome: (nome ?? '').trim() || (tel ? `WhatsApp ${tel.slice(-4)}` : 'Contato do Instagram'),
    telefone: tel,
    funil_id: funil.id,
    etapa_id: etapa.id,
    origem_id: origem?.id ?? null,
    posicao: ((ult?.[0]?.posicao as number | undefined) ?? 0) + 1000,
    criado_por: null,
    responsavel_id: responsavel,
  }).select('id').single()
  if (error) { console.error('criarContato', error.message); return null }
  return data.id as string
}

export type NovaMensagem = {
  direcao: 'entrada' | 'saida'
  tipo: string
  texto?: string | null
  midia_path?: string | null
  midia_mime?: string | null
  midia_nome?: string | null
  status?: string
  externo_id?: string | null
  enviado_por?: string | null
  quando?: Date | null
  notificacao?: boolean
  /** quem mandou a de saída: CRM (pessoa da equipe), celular (direto no aparelho) ou IA */
  origem?: 'crm' | 'celular' | 'ia' | null
  /** responde (cita) esta mensagem do WhatsApp */
  citada_externo_id?: string | null
  citada_texto?: string | null
  citada_de_mim?: boolean | null
  /** messageSecret (base64): abre a edição cifrada do WhatsApp novo */
  segredo?: string | null
  jid?: string | null
}

/** Grava a mensagem (ignora repetida pelo id do WhatsApp) e atualiza o resumo da conversa. */
export async function gravarMensagem(db: SupabaseClient, canalId: string, conversa: { id: string; nao_lidas: number }, m: NovaMensagem) {
  if (m.externo_id) {
    const { data: ja } = await db.from('wa_mensagens').select('id').eq('canal_id', canalId).eq('externo_id', m.externo_id).maybeSingle()
    if (ja) return { id: ja.id as string, repetida: true }
  }
  const quando = m.quando ?? new Date()
  const { data, error } = await db.from('wa_mensagens').insert({
    conversa_id: conversa.id,
    canal_id: canalId,
    direcao: m.direcao,
    tipo: m.tipo,
    texto: m.texto ?? null,
    midia_path: m.midia_path ?? null,
    midia_mime: m.midia_mime ?? null,
    midia_nome: m.midia_nome ?? null,
    status: m.status ?? (m.direcao === 'entrada' ? 'recebida' : 'enviada'),
    externo_id: m.externo_id ?? null,
    enviado_por: m.enviado_por ?? null,
    criado_em_whatsapp: quando.toISOString(),
    notificacao: m.notificacao ?? false,
    origem: m.direcao === 'saida' ? (m.origem ?? (m.enviado_por ? 'crm' : 'celular')) : null,
    citada_externo_id: m.citada_externo_id ?? null,
    citada_texto: m.citada_texto ?? null,
    citada_de_mim: m.citada_de_mim ?? null,
    segredo: m.segredo ?? null,
    jid: m.jid ?? null,
  }).select('id').single()
  if (error) {
    if (error.code === '23505') return { id: null, repetida: true }
    throw new Error(`mensagem: ${error.message}`)
  }
  if (m.tipo !== 'reacao' && !m.notificacao) {
    const resumo = m.texto?.trim() || ROTULO_TIPO[m.tipo] || 'Mensagem'
    const patch: Record<string, unknown> = { ultima_mensagem: resumo.slice(0, 200), ultima_em: quando.toISOString(), arquivada: false }
    if (m.direcao === 'entrada') {
      patch.ultima_entrada_em = quando.toISOString()
      patch.nao_lidas = (conversa.nao_lidas ?? 0) + 1
      patch.situacao = 'aberta' // família escreveu de novo: a conversa resolvida volta para as abertas
    }
    await db.from('wa_conversas').update(patch).eq('id', conversa.id)
  }
  return { id: data.id as string, repetida: false }
}

export const ROTULO_TIPO: Record<string, string> = {
  imagem: 'Foto', audio: 'Áudio', video: 'Vídeo', documento: 'Documento', figurinha: 'Figurinha',
  localizacao: 'Localização', contato: 'Contato', outro: 'Mensagem',
}
