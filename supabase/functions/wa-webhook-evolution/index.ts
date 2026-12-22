import { atenderComIa } from '../_shared/ia.ts'
import { transcrever } from '../_shared/stt.ts'
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { admin, conversaDo, deBase64, gravarMensagem, iguais, salvarMidia, segredoWebhookEvolution, telefoneCanonico } from '../_shared/wa.ts'

// Recebe os eventos da Evolution (WhatsApp por QR code). Só aceita quem traz ?k=<segredo>,
// que a própria função wa-canais grava no webhook da instância (rede interna da stack).
//  QRCODE_UPDATED     → QR novo no canal
//  CONNECTION_UPDATE  → conectado / desconectado
//  MESSAGES_UPSERT e SEND_MESSAGE → mensagem recebida ou enviada (também as mandadas pelo celular)
//  MESSAGES_UPDATE    → entregue / lida

const ok = () => new Response('ok')

type MsgEvo = {
  key?: { remoteJid?: string; remoteJidAlt?: string; senderPn?: string; fromMe?: boolean; id?: string }
  pushName?: string
  message?: Record<string, any>
  messageType?: string
  messageTimestamp?: number | string
  senderPn?: string
}

function tipoETexto(m: Record<string, any> = {}): { tipo: string; texto: string | null; mime?: string; nome?: string } {
  if (m.conversation) return { tipo: 'texto', texto: m.conversation }
  if (m.extendedTextMessage) return { tipo: 'texto', texto: m.extendedTextMessage.text ?? null }
  if (m.imageMessage) return { tipo: 'imagem', texto: m.imageMessage.caption ?? null, mime: m.imageMessage.mimetype }
  if (m.videoMessage) return { tipo: 'video', texto: m.videoMessage.caption ?? null, mime: m.videoMessage.mimetype }
  if (m.audioMessage) return { tipo: 'audio', texto: null, mime: m.audioMessage.mimetype }
  if (m.documentMessage) return { tipo: 'documento', texto: m.documentMessage.caption ?? null, mime: m.documentMessage.mimetype, nome: m.documentMessage.fileName }
  if (m.documentWithCaptionMessage?.message?.documentMessage) {
    const d = m.documentWithCaptionMessage.message.documentMessage
    return { tipo: 'documento', texto: d.caption ?? null, mime: d.mimetype, nome: d.fileName }
  }
  if (m.stickerMessage) return { tipo: 'figurinha', texto: null, mime: m.stickerMessage.mimetype }
  if (m.locationMessage) {
    const l = m.locationMessage
    return { tipo: 'localizacao', texto: `https://maps.google.com/?q=${l.degreesLatitude},${l.degreesLongitude}` }
  }
  if (m.contactMessage) return { tipo: 'contato', texto: m.contactMessage.displayName ?? null }
  if (m.reactionMessage) return { tipo: 'reacao', texto: m.reactionMessage.text ?? null }
  return { tipo: 'outro', texto: null }
}

/** O número de quem conversa. Contas novas do WhatsApp mandam "@lid" (id oculto) e o número vem em outro campo. */
function numeroDe(d: MsgEvo) {
  const cands = [d.key?.remoteJid, d.key?.remoteJidAlt, d.key?.senderPn, d.senderPn]
  for (const j of cands) {
    if (j && j.endsWith('@s.whatsapp.net')) return j.split('@')[0].split(':')[0]
  }
  return null
}

serve(async (req) => {
  if (req.method !== 'POST') return new Response('método não suportado', { status: 405 })
  const k = new URL(req.url).searchParams.get('k') ?? ''
  if (!iguais(k, await segredoWebhookEvolution())) return new Response('não autorizado', { status: 401 })

  const db = admin()
  let ev: any
  try { ev = await req.json() } catch { return new Response('json inválido', { status: 400 }) }
  const evento = String(ev?.event ?? '').toLowerCase().replace(/_/g, '.')
  const instancia = String(ev?.instance ?? '')
  const { data: canal } = await db.from('wa_canais').select('*').eq('instancia', instancia).maybeSingle()
  if (!canal) return ok() // instância que não é nossa (ou já apagada)

  try {
    if (evento === 'qrcode.updated') {
      const qr = ev.data?.qrcode?.base64 ?? ev.data?.base64 ?? null
      if (qr) await db.from('wa_canais').update({ qrcode: qr, status: 'aguardando_qr' }).eq('id', canal.id)
      return ok()
    }

    if (evento === 'connection.update') {
      const estado = ev.data?.state
      if (estado === 'open') {
        const tel = String(ev.data?.wuid ?? '').split('@')[0].split(':')[0]
        await db.from('wa_canais').update({
          status: 'conectado', qrcode: null, ultimo_erro: null, verificado_em: new Date().toISOString(),
          ...(tel ? { telefone: telefoneCanonico(tel) } : {}),
        }).eq('id', canal.id)
      } else if (estado === 'close') {
        await db.from('wa_canais').update({ status: 'desconectado', verificado_em: new Date().toISOString() }).eq('id', canal.id)
      }
      return ok()
    }

    if (evento === 'messages.update') {
      const lista = Array.isArray(ev.data) ? ev.data : [ev.data]
      for (const u of lista) {
        const id = u?.keyId ?? u?.key?.id
        const st = String(u?.status ?? u?.update?.status ?? '').toUpperCase()
        const status = st === 'READ' || st === 'PLAYED' ? 'lida' : st === 'DELIVERY_ACK' ? 'entregue' : st === 'SERVER_ACK' ? 'enviada' : null
        if (id && status) {
          // não volta status (lida não vira entregue)
          const ordem = ['pendente', 'enviada', 'entregue', 'lida']
          const { data: m } = await db.from('wa_mensagens').select('id, status').eq('canal_id', canal.id).eq('externo_id', id).maybeSingle()
          if (m && ordem.indexOf(status) > ordem.indexOf(m.status)) await db.from('wa_mensagens').update({ status }).eq('id', m.id)
        }
      }
      return ok()
    }

    if (evento === 'messages.upsert' || evento === 'send.message') {
      const lista: MsgEvo[] = Array.isArray(ev.data) ? ev.data : ev.data?.messages ?? [ev.data]
      for (const d of lista) {
        const jid = d?.key?.remoteJid ?? ''
        if (!jid || jid.endsWith('@g.us') || jid === 'status@broadcast' || jid.endsWith('@newsletter')) continue
        const numero = numeroDe(d)
        if (!numero) { console.error('sem número (lid?)', jid); continue }
        const saida = !!d.key?.fromMe
        const { tipo, texto, mime, nome } = tipoETexto(d.message ?? {})
        const conversa = await conversaDo(db, canal, numero, saida ? null : d.pushName ?? null, !saida)

        let midia_path: string | null = null
        let bytes: Uint8Array | null = null
        const b64 = d.message?.base64 ?? (ev.data?.message?.base64)
        if (b64 && ['imagem', 'video', 'audio', 'documento', 'figurinha'].includes(tipo)) {
          try { bytes = deBase64(b64); midia_path = await salvarMidia(db, canal.id, conversa.id, bytes, mime ?? 'application/octet-stream', nome) }
          catch (e) { console.error('mídia', (e as Error).message) }
        }
        const ts = Number(d.messageTimestamp ?? 0)
        const g = await gravarMensagem(db, canal.id, conversa, {
          direcao: saida ? 'saida' : 'entrada',
          tipo, texto, midia_path, midia_mime: mime ?? null, midia_nome: nome ?? null,
          externo_id: d.key?.id ?? null,
          quando: ts ? new Date(ts * 1000) : null,
        })
        // Áudio da família: transcreve (Gemini por padrão) e a transcrição fica na mensagem
        let ouviu = false
        if (!saida && !g.repetida && g.id && tipo === 'audio' && bytes) {
          try {
            const t = await transcrever(db, bytes, mime ?? 'audio/ogg')
            if (t) { await db.from('wa_mensagens').update({ transcricao: t }).eq('id', g.id); ouviu = true }
          } catch (e) { console.error('transcrição', (e as Error).message) }
        }
        // Atendimento IA: mensagem nova da família (texto, ou áudio transcrito), conversa 1:1, número conectado
        if (!saida && !g.repetida && ((tipo === 'texto' && texto?.trim()) || ouviu)) {
          try { await atenderComIa(db, canal, conversa.id) } catch (e) { console.error('ia', (e as Error).message) }
        }
      }
      return ok()
    }
    return ok()
  } catch (e) {
    console.error('wa-webhook-evolution', evento, (e as Error).message)
    // 200 mesmo assim: a Evolution reenviaria sem parar; o erro fica no log
    return ok()
  }
})
