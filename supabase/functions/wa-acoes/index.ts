import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { admin, corsHeaders, evo, json, quemChama } from '../_shared/wa.ts'

// Ações do botão direito nas Conversas (31/12/2026, trazidas do Vouti CRM). Qualquer pessoa da equipe do CRM.
//  { acao: 'apagar',   mensagem_id }            apaga "para todos" uma mensagem que NÓS enviamos
//                                               (no CRM ela continua visível com a nota "Apagada às HH:MM")
//  { acao: 'bloquear', conversa_id, bloquear }  bloqueia/desbloqueia o contato no WhatsApp do número
// Só WhatsApp por QR code (Evolution): a API oficial da Meta não tem apagar nem bloquear.

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const db = admin()
  try {
    const eu = await quemChama(db, req)
    if (!eu?.crm) return json({ error: 'Faça login com uma conta da equipe.' }, 401)
    const body = await req.json().catch(() => ({}))
    const acao = String(body.acao ?? '')

    if (acao === 'apagar') {
      const { data: m } = await db.from('wa_mensagens').select('id, canal_id, conversa_id, direcao, externo_id, apagada_em, jid').eq('id', String(body.mensagem_id ?? '')).maybeSingle()
      if (!m) return json({ error: 'Mensagem não encontrada.' }, 404)
      if (m.direcao !== 'saida') return json({ error: 'Só dá para apagar para todos o que nós enviamos.' }, 400)
      if (m.apagada_em) return json({ ok: true, ja: true })
      if (!m.externo_id) return json({ error: 'Esta mensagem não tem identificação do WhatsApp.' }, 400)
      const { data: canal } = await db.from('wa_canais').select('tipo, instancia, status').eq('id', m.canal_id).single()
      if (canal?.tipo !== 'evolution') return json({ error: 'Apagar para todos só funciona no WhatsApp por QR code.' }, 400)
      const { data: conv } = await db.from('wa_conversas').select('telefone').eq('id', m.conversa_id).single()
      const remoteJid = m.jid || `${conv?.telefone}@s.whatsapp.net`
      try {
        await evo(`/chat/deleteMessageForEveryone/${encodeURIComponent(canal.instancia)}`, {
          method: 'DELETE', body: JSON.stringify({ id: m.externo_id, remoteJid, fromMe: true }),
        })
      } catch (e) {
        console.error('apagar', (e as Error).message)
        return json({ error: 'O WhatsApp não deixou apagar. Mensagens muito antigas não podem ser apagadas para todos.' }, 400)
      }
      await db.from('wa_mensagens').update({ apagada_em: new Date().toISOString() }).eq('id', m.id)
      return json({ ok: true })
    }

    if (acao === 'bloquear') {
      const { data: conv } = await db.from('wa_conversas').select('id, canal_id, telefone').eq('id', String(body.conversa_id ?? '')).maybeSingle()
      if (!conv) return json({ error: 'Conversa não encontrada.' }, 404)
      const { data: canal } = await db.from('wa_canais').select('tipo, instancia').eq('id', conv.canal_id).single()
      if (canal?.tipo !== 'evolution') return json({ error: 'Bloquear só funciona no WhatsApp por QR code.' }, 400)
      const bloquear = body.bloquear !== false
      const corpo = JSON.stringify({ number: String(conv.telefone).replace(/\D/g, ''), status: bloquear ? 'block' : 'unblock' })
      try {
        await evo(`/message/updateBlockStatus/${encodeURIComponent(canal.instancia)}`, { method: 'POST', body: corpo })
      } catch {
        // versões da Evolution usam /chat/ em vez de /message/
        try { await evo(`/chat/updateBlockStatus/${encodeURIComponent(canal.instancia)}`, { method: 'POST', body: corpo }) }
        catch (e) {
          console.error('bloquear', (e as Error).message)
          return json({ error: 'O WhatsApp não aceitou o bloqueio. Confira se o número está conectado.' }, 400)
        }
      }
      await db.from('wa_conversas').update({ bloqueada: bloquear }).eq('id', conv.id)
      return json({ ok: true, bloqueada: bloquear })
    }

    return json({ error: 'Ação desconhecida.' }, 400)
  } catch (e) {
    console.error('wa-acoes', e)
    return json({ error: (e as Error).message ?? 'Erro inesperado.' }, 400)
  }
})
