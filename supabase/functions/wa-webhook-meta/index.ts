import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { admin, assinaturaMeta, conversaDo, GRAPH, gravarMensagem, iguais, salvarMidia } from '../_shared/wa.ts'

// Webhook da API oficial do WhatsApp (Cloud API).
// URL pública: https://<site>/functions/v1/wa-webhook-meta  (cadastrar no app da Meta, objeto
// "WhatsApp Business Account", campo "messages"). Verify Token = o do canal (tela Configurações › WhatsApp).
//  GET  → verificação (hub.challenge)
//  POST → mensagens recebidas e status (enviada/entregue/lida/erro). Assinatura X-Hub-Signature-256 conferida
//         com o App Secret do canal; sem assinatura válida, nada é gravado.

const ok = () => new Response('ok')

const TIPO: Record<string, string> = {
  text: 'texto', image: 'imagem', audio: 'audio', video: 'video', document: 'documento',
  sticker: 'figurinha', location: 'localizacao', contacts: 'contato', reaction: 'reacao',
}

async function baixarMidia(token: string, mediaId: string) {
  const r = await fetch(`${GRAPH}/${mediaId}`, { headers: { Authorization: `Bearer ${token}` } })
  const info = await r.json()
  if (!r.ok || !info?.url) throw new Error(`media ${mediaId}: ${info?.error?.message ?? r.status}`)
  const arq = await fetch(info.url, { headers: { Authorization: `Bearer ${token}` } })
  if (!arq.ok) throw new Error(`download ${arq.status}`)
  return { bytes: new Uint8Array(await arq.arrayBuffer()), mime: String(info.mime_type ?? arq.headers.get('content-type') ?? '') }
}

serve(async (req) => {
  const db = admin()
  const url = new URL(req.url)

  if (req.method === 'GET') {
    const modo = url.searchParams.get('hub.mode')
    const token = url.searchParams.get('hub.verify_token') ?? ''
    const desafio = url.searchParams.get('hub.challenge') ?? ''
    if (modo === 'subscribe' && token) {
      const { data } = await db.from('wa_canais').select('id').eq('tipo', 'meta').eq('meta_verify_token', token).maybeSingle()
      if (data) return new Response(desafio, { status: 200 })
    }
    return new Response('token inválido', { status: 403 })
  }
  if (req.method !== 'POST') return new Response('método não suportado', { status: 405 })

  const corpo = await req.text()
  let ev: any
  try { ev = JSON.parse(corpo) } catch { return new Response('json inválido', { status: 400 }) }
  const assinatura = (req.headers.get('x-hub-signature-256') ?? '').replace(/^sha256=/, '')

  try {
    for (const entrada of ev?.entry ?? []) {
      for (const mudanca of entrada?.changes ?? []) {
        if (mudanca?.field !== 'messages') continue
        const v = mudanca.value ?? {}
        const phoneId = String(v?.metadata?.phone_number_id ?? '')
        const { data: canal } = await db.from('wa_canais').select('*').eq('tipo', 'meta').eq('meta_phone_number_id', phoneId).maybeSingle()
        if (!canal) continue
        const { data: seg } = await db.from('wa_segredos').select('meta_app_secret, meta_token').eq('canal_id', canal.id).maybeSingle()
        if (!seg?.meta_app_secret || !iguais(assinatura, await assinaturaMeta(seg.meta_app_secret, corpo))) {
          console.error('wa-webhook-meta: assinatura inválida para o canal', canal.id)
          return new Response('assinatura inválida', { status: 401 })
        }

        const nomes: Record<string, string> = {}
        for (const c of v.contacts ?? []) if (c?.wa_id) nomes[c.wa_id] = c?.profile?.name ?? ''

        for (const m of v.messages ?? []) {
          const tipo = TIPO[m.type] ?? 'outro'
          const conversa = await conversaDo(db, canal, String(m.from), nomes[m.from] || null, true)
          let texto: string | null = null
          let mediaId: string | null = null
          let nome: string | null = null
          if (m.type === 'text') texto = m.text?.body ?? null
          else if (m.type === 'reaction') texto = m.reaction?.emoji ?? null
          else if (m.type === 'location') texto = `https://maps.google.com/?q=${m.location?.latitude},${m.location?.longitude}`
          else if (m.type === 'contacts') texto = m.contacts?.[0]?.name?.formatted_name ?? null
          else if (m[m.type]?.id) {
            mediaId = m[m.type].id
            texto = m[m.type].caption ?? null
            nome = m[m.type].filename ?? null
          } else if (m.type === 'button') texto = m.button?.text ?? null
          else if (m.type === 'interactive') texto = m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? null

          let midia_path: string | null = null
          let midia_mime: string | null = null
          if (mediaId && seg.meta_token) {
            try {
              const b = await baixarMidia(seg.meta_token, mediaId)
              midia_mime = b.mime
              midia_path = await salvarMidia(db, canal.id, conversa.id, b.bytes, b.mime, nome)
            } catch (e) { console.error('mídia', (e as Error).message) }
          }
          await gravarMensagem(db, canal.id, conversa, {
            direcao: 'entrada', tipo, texto, midia_path, midia_mime, midia_nome: nome,
            externo_id: m.id ?? null,
            quando: m.timestamp ? new Date(Number(m.timestamp) * 1000) : null,
          })
        }

        for (const s of v.statuses ?? []) {
          const mapa: Record<string, string> = { sent: 'enviada', delivered: 'entregue', read: 'lida', failed: 'erro' }
          const status = mapa[s.status]
          if (!status || !s.id) continue
          const { data: msg } = await db.from('wa_mensagens').select('id, status').eq('canal_id', canal.id).eq('externo_id', s.id).maybeSingle()
          if (!msg) continue
          const ordem = ['pendente', 'enviada', 'entregue', 'lida']
          if (status === 'erro') {
            await db.from('wa_mensagens').update({ status, erro: s.errors?.[0]?.title ?? s.errors?.[0]?.message ?? 'Falhou' }).eq('id', msg.id)
          } else if (ordem.indexOf(status) > ordem.indexOf(msg.status)) {
            await db.from('wa_mensagens').update({ status }).eq('id', msg.id)
          }
        }
      }
    }
    return ok()
  } catch (e) {
    console.error('wa-webhook-meta', (e as Error).message)
    return ok()
  }
})
