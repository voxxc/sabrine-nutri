import { atenderComIa } from '../_shared/ia.ts'
import { transcrever } from '../_shared/stt.ts'
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { admin, conversaDo, deBase64, evo, garantirWebhook, gravarMensagem, iguais, salvarMidia, segredoWebhookEvolution, telefoneCanonico } from '../_shared/wa.ts'
import { bytesDe, decifrarEdicao, paraBase64, textoDaEdicao, textoEditado } from '../_shared/wa-edicao.ts'
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Recebe os eventos da Evolution (WhatsApp por QR code). Só aceita quem traz ?k=<segredo>,
// que a própria função wa-canais grava no webhook da instância (rede interna da stack).
//  QRCODE_UPDATED     → QR novo no canal
//  CONNECTION_UPDATE  → conectado / desconectado
//  MESSAGES_UPSERT e SEND_MESSAGE → mensagem recebida ou enviada (também as mandadas pelo celular)
//  MESSAGES_UPDATE    → entregue / lida
//  MESSAGES_DELETE    → apagada "para todos" (marca a hora; o texto continua no CRM)
//  MESSAGES_EDITED    → editada (troca o texto e guarda o anterior no histórico)
// Reação vira emoji na bolha da mensagem (não é mensagem nova). Resposta (citação) guarda qual foi citada.

const ok = () => new Response('ok')

type MsgEvo = {
  key?: { remoteJid?: string; remoteJidAlt?: string; senderPn?: string; senderLid?: string; participant?: string; participantAlt?: string; fromMe?: boolean; id?: string }
  pushName?: string
  message?: Record<string, any>
  messageType?: string
  messageTimestamp?: number | string
  senderPn?: string
  contextInfo?: Record<string, any>
}

/** contextInfo da mensagem (onde vem a citação): fica dentro do tipo, ou solto em versões da Evolution. */
function contextoDe(d: MsgEvo): Record<string, any> | null {
  const m = d.message ?? {}
  for (const v of Object.values(m)) {
    if (v && typeof v === 'object' && (v as any).contextInfo?.stanzaId) return (v as any).contextInfo
  }
  return d.contextInfo?.stanzaId ? d.contextInfo : null
}

/** Resumo curto de uma mensagem citada (texto, ou o tipo de mídia). */
function resumoCitada(q: Record<string, any> | undefined): string | null {
  if (!q) return null
  const t = q.conversation ?? q.extendedTextMessage?.text ?? q.imageMessage?.caption ?? q.videoMessage?.caption ?? q.documentMessage?.caption
  if (typeof t === 'string' && t.trim()) return t.slice(0, 300)
  if (q.imageMessage) return '📷 Foto'
  if (q.videoMessage) return '🎥 Vídeo'
  if (q.audioMessage) return '🎤 Áudio'
  if (q.documentMessage) return `📄 ${q.documentMessage.fileName ?? 'Documento'}`
  if (q.stickerMessage) return 'Figurinha'
  return null
}

const ORDEM_STATUS = ['pendente', 'enviada', 'entregue', 'lida']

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

  /** Marca a mensagem como apagada "para todos" (guarda a hora; o texto continua no CRM). */
  const marcarApagada = async (externoId: string) => {
    await db.from('wa_mensagens').update({ apagada_em: new Date().toISOString() })
      .eq('canal_id', canal.id).eq('externo_id', externoId).is('apagada_em', null)
  }

  /** Edição: o texto atual vira o novo e o anterior entra no histórico com a hora. */
  const marcarEditada = async (externoId: string, novo: string, quandoSeg?: number) => {
    const { data: alvo } = await db.from('wa_mensagens').select('id, texto, edicoes')
      .eq('canal_id', canal.id).eq('externo_id', externoId).maybeSingle()
    if (!alvo || alvo.texto === novo) return
    const agora = quandoSeg && quandoSeg > 0 ? new Date(quandoSeg * 1000).toISOString() : new Date().toISOString()
    const hist = Array.isArray(alvo.edicoes) ? alvo.edicoes : []
    await db.from('wa_mensagens').update({ texto: novo, editada_em: agora, edicoes: [...hist, { texto: alvo.texto ?? '', ate: agora }] }).eq('id', alvo.id)
  }

  /** Reação: emoji na bolha da mensagem reagida; texto vazio = tirou a reação. */
  const reagir = async (externoId: string, emoji: string, deMim: boolean) => {
    const { data: alvo } = await db.from('wa_mensagens').select('id, reacoes')
      .eq('canal_id', canal.id).eq('externo_id', externoId).maybeSingle()
    if (!alvo) return
    const de = deMim ? 'eu' : 'contato'
    const lista = (Array.isArray(alvo.reacoes) ? alvo.reacoes : []).filter((r: any) => r?.de !== de)
    if (emoji) lista.push({ emoji, de, em: new Date().toISOString() })
    await db.from('wa_mensagens').update({ reacoes: lista.length ? lista : null }).eq('id', alvo.id)
  }

  const editarCifrada = (d: MsgEvo, secreta: any, alvoId: string, numero: string | null) =>
    abrirEdicaoCifrada(db, canal, d, secreta, alvoId, numero, marcarEditada)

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
        // instância antiga: passa a receber apagada/editada também
        await garantirWebhook(instancia).catch((e) => console.error('webhook/set', (e as Error).message))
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
          const ordem = ORDEM_STATUS
          const { data: m } = await db.from('wa_mensagens').select('id, status').eq('canal_id', canal.id).eq('externo_id', id).maybeSingle()
          if (m && ordem.indexOf(status) > ordem.indexOf(m.status)) await db.from('wa_mensagens').update({ status }).eq('id', m.id)
        }
      }
      return ok()
    }

    // -------- apagada "para todos" (messages.delete): marca a hora, não some --------
    if (evento === 'messages.delete') {
      const itens = Array.isArray(ev.data) ? ev.data : [ev.data]
      for (const k of itens) {
        const id: string = k?.id ?? k?.key?.id ?? k?.keyId ?? ''
        if (id) await marcarApagada(id)
      }
      return ok()
    }

    // -------- editada (messages.edited): troca o texto e guarda o histórico --------
    if (evento === 'messages.edited' || evento === 'messages.edit') {
      const itens = Array.isArray(ev.data) ? ev.data : [ev.data]
      for (const r of itens) {
        const p = r?.protocolMessage ?? r?.message?.protocolMessage ?? r?.message?.editedMessage?.message?.protocolMessage ?? r
        const id: string = p?.key?.id ?? ''
        const novo = textoEditado(p?.editedMessage)
        const ms = Number(p?.timestampMs ?? 0)
        if (id && novo != null) await marcarEditada(id, novo, ms > 0 ? ms / 1000 : Number(r?.messageTimestamp ?? 0))
        else if (r?.message?.secretEncryptedMessage) {
          const sec = r.message.secretEncryptedMessage
          if (sec.targetMessageKey?.id) await editarCifrada(r, sec, sec.targetMessageKey.id, numeroDe(r))
        }
      }
      return ok()
    }

    if (evento === 'messages.upsert' || evento === 'send.message') {
      const lista: MsgEvo[] = Array.isArray(ev.data) ? ev.data : ev.data?.messages ?? [ev.data]
      for (const d of lista) {
        const jid = d?.key?.remoteJid ?? ''
        if (!jid || jid.endsWith('@g.us') || jid === 'status@broadcast' || jid.endsWith('@newsletter')) continue
        const saida = !!d.key?.fromMe
        const msg = d.message ?? {}

        // -------- edição cifrada (WhatsApp novo) --------
        const secreta = msg.secretEncryptedMessage
        if (secreta) {
          const t = String(secreta.secretEncType ?? '')
          const alvoId: string = secreta.targetMessageKey?.id ?? ''
          if ((t === '2' || t === 'MESSAGE_EDIT') && alvoId) await editarCifrada(d, secreta, alvoId, numeroDe(d))
          continue
        }
        // -------- apagar para todos / edição aberta, que chegam como mensagem de protocolo --------
        const proto = msg.protocolMessage ?? msg.editedMessage?.message?.protocolMessage
        if (proto) {
          const t = String(proto.type ?? '')
          if ((t === '0' || t === 'REVOKE') && proto.key?.id) await marcarApagada(proto.key.id)
          else if ((t === '14' || t === 'MESSAGE_EDIT') && proto.key?.id) {
            const novo = textoEditado(proto.editedMessage)
            const ms = Number(proto.timestampMs ?? 0)
            if (novo != null) await marcarEditada(proto.key.id, novo, ms > 0 ? ms / 1000 : Number(d.messageTimestamp ?? 0))
          }
          continue
        }
        // -------- reação: emoji na bolha da mensagem reagida --------
        if (msg.reactionMessage) {
          const r = msg.reactionMessage
          if (r.key?.id) await reagir(r.key.id, String(r.text ?? ''), saida)
          continue
        }
        // avisos internos do WhatsApp (chaves de grupo etc.) não são mensagem
        if (msg.senderKeyDistributionMessage && Object.keys(msg).every((k) => ['senderKeyDistributionMessage', 'messageContextInfo'].includes(k))) continue

        const numero = numeroDe(d)
        if (!numero) { console.error('sem número (lid?)', jid); continue }
        const { tipo, texto, mime, nome } = tipoETexto(msg)
        const conversa = await conversaDo(db, canal, numero, saida ? null : d.pushName ?? null, !saida)
        // foto de perfil do contato (busca de novo a cada 3 dias); erro aqui nunca atrapalha a mensagem
        if (!saida) await atualizarFoto(db, canal, conversa, numero)

        let midia_path: string | null = null
        let bytes: Uint8Array | null = null
        const b64 = d.message?.base64 ?? (ev.data?.message?.base64)
        if (b64 && ['imagem', 'video', 'audio', 'documento', 'figurinha'].includes(tipo)) {
          try { bytes = deBase64(b64); midia_path = await salvarMidia(db, canal.id, conversa.id, bytes, mime ?? 'application/octet-stream', nome) }
          catch (e) { console.error('mídia', (e as Error).message) }
        }
        const ts = Number(d.messageTimestamp ?? 0)
        // resposta (citação): qual mensagem foi citada e quem tinha mandado
        const ctx = contextoDe(d)
        let citada_de_mim: boolean | null = null
        if (ctx?.stanzaId) {
          const { data: q } = await db.from('wa_mensagens').select('direcao').eq('canal_id', canal.id).eq('externo_id', ctx.stanzaId).maybeSingle()
          citada_de_mim = q ? q.direcao === 'saida' : null
        }
        const seg = bytesDe(msg.messageContextInfo?.messageSecret)
        const extras = {
          citada_externo_id: ctx?.stanzaId ?? null,
          citada_texto: ctx ? resumoCitada(ctx.quotedMessage) : null,
          citada_de_mim,
          segredo: seg ? paraBase64(seg) : null,
          jid,
        }
        const g = await gravarMensagem(db, canal.id, conversa, {
          direcao: saida ? 'saida' : 'entrada',
          tipo, texto, midia_path, midia_mime: mime ?? null, midia_nome: nome ?? null,
          externo_id: d.key?.id ?? null,
          quando: ts ? new Date(ts * 1000) : null,
          ...extras,
        })
        // enviada pelo CRM: a função wa-enviar gravou antes; completa o que só o WhatsApp sabe
        if (g.repetida && g.id && (extras.segredo || extras.citada_externo_id)) {
          const patch: Record<string, unknown> = { jid }
          if (extras.segredo) patch.segredo = extras.segredo
          if (extras.citada_externo_id) { patch.citada_externo_id = extras.citada_externo_id; patch.citada_texto = extras.citada_texto; patch.citada_de_mim = extras.citada_de_mim }
          await db.from('wa_mensagens').update(patch).eq('id', g.id)
        }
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

// ------------------------------------------------------------------ edição cifrada
/** LIDs (…@lid) que a Evolution conhece (com o nome do contato, ou todos): candidatos a remetente. */
/** Foto de perfil do WhatsApp → bucket wa-midia (<canal>/fotos/<conversa>.jpg) e wa_conversas.foto_path. */
async function atualizarFoto(db: SupabaseClient, canal: { id: string; instancia?: string | null }, conversa: { id: string; foto_em?: string | null }, numero: string) {
  try {
    if (!canal.instancia) return
    if (conversa.foto_em && Date.now() - new Date(conversa.foto_em).getTime() < 3 * 86400e3) return
    const agora = new Date().toISOString()
    // marca antes: mensagens em sequência não disparam várias buscas
    await db.from("wa_conversas").update({ foto_em: agora }).eq("id", conversa.id)
    const r = await evo(`/chat/fetchProfilePictureUrl/${encodeURIComponent(canal.instancia)}`, {
      method: "POST", body: JSON.stringify({ number: numero.replace(/\D/g, "") }),
    })
    const url: string | undefined = r?.profilePictureUrl
    if (!url) { await db.from("wa_conversas").update({ foto_path: null }).eq("id", conversa.id); return }
    const resp = await fetch(url, { signal: AbortSignal.timeout(8000) })
    if (!resp.ok) return
    const caminho = `${canal.id}/fotos/${conversa.id}.jpg`
    const { error } = await db.storage.from("wa-midia").upload(caminho, new Uint8Array(await resp.arrayBuffer()),
      { contentType: resp.headers.get("content-type") || "image/jpeg", upsert: true })
    if (error) throw new Error(error.message)
    await db.from("wa_conversas").update({ foto_path: caminho }).eq("id", conversa.id)
  } catch (e) { console.error("foto", (e as Error).message) }
}

async function lidsConhecidos(instancia: string, nome: string | null): Promise<string[]> {
  try {
    const arr = await evo(`/chat/findContacts/${encodeURIComponent(instancia)}`, {
      method: 'POST', body: JSON.stringify({ where: nome ? { pushName: nome } : {} }),
    })
    return (Array.isArray(arr) ? arr : []).map((c: any) => c?.remoteJid ?? c?.id ?? '').filter((j: string) => typeof j === 'string' && j.endsWith('@lid'))
  } catch { return [] }
}

async function abrirEdicaoCifrada(
  db: SupabaseClient, canal: any, d: MsgEvo, secreta: any, alvoId: string, numero: string | null,
  marcarEditada: (id: string, novo: string, quandoSeg?: number) => Promise<void>,
) {
  const { data: alvo } = await db.from('wa_mensagens').select('segredo, jid, conversa_id').eq('canal_id', canal.id).eq('externo_id', alvoId).maybeSingle()
  if (!alvo) return
  let segredo = bytesDe(alvo.segredo)
  if (!segredo) {
    // mensagem que o CRM não guardou o segredo (ex.: anterior a 31/12): a Evolution guarda
    try {
      const r = await evo(`/chat/findMessages/${encodeURIComponent(canal.instancia)}`, {
        method: 'POST', body: JSON.stringify({ where: { key: { id: alvoId } }, limit: 1 }),
      })
      const lista = r?.messages?.records ?? r?.records ?? (Array.isArray(r) ? r : [])
      segredo = bytesDe(lista?.[0]?.message?.messageContextInfo?.messageSecret)
    } catch { /* segue sem */ }
  }
  const dado = bytesDe(secreta.encPayload), iv = bytesDe(secreta.encIv)
  if (!segredo || !dado || !iv) { console.error('edição: sem segredo/payload', alvoId); return }
  const k = d.key ?? {}
  const meu = canal.telefone ? `${String(canal.telefone).replace(/\D/g, '')}@s.whatsapp.net` : null
  const base = [k.participant, k.participantAlt, k.remoteJid, k.remoteJidAlt, k.senderLid, k.senderPn, d.senderPn, alvo.jid,
    numero ? `${numero}@s.whatsapp.net` : null, meu].filter((j): j is string => typeof j === 'string' && j.includes('@'))
  let dec = await decifrarEdicao(segredo, alvoId, [...new Set(base)], dado, iv)
  if (!dec) {
    const extras = await lidsConhecidos(canal.instancia, d.pushName ?? null)
    dec = await decifrarEdicao(segredo, alvoId, [...new Set([...extras, ...base])], dado, iv)
  }
  // último recurso: todos os LIDs que esta conexão conhece (quem edita é quem mandou)
  if (!dec) dec = await decifrarEdicao(segredo, alvoId, await lidsConhecidos(canal.instancia, null), dado, iv, true)
  const novo = dec ? textoDaEdicao(dec) : null
  if (novo == null) { console.error('edição: não decifrou', alvoId, 'decifrou', !!dec); return }
  await marcarEditada(alvoId, novo, Number(d.messageTimestamp ?? 0))
}
