import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import {
  admin, corsHeaders, EVENTOS_EVOLUTION, evo, EVO_KEY, EVO_URL, GRAPH, json, quemChama, telefoneCanonico, URL_PUBLICA, urlWebhookEvolution,
} from '../_shared/wa.ts'

// Canais de WhatsApp (só admin, exceto "listar_info").
//  info              (CRM)   se a Evolution está instalada + URL pública do webhook da Meta
//  criar_evolution   {nome}                 cria a instância na Evolution e devolve o QR
//  qr                {canal_id}             gera um QR novo
//  atualizar         {canal_id}             consulta o estado (conectado? qual número?)
//  desconectar       {canal_id}             sai do WhatsApp (mantém o canal e as conversas)
//  apagar            {canal_id}             apaga o canal, as conversas e as mensagens
//  salvar_meta       {canal_id?, nome, app_id, waba_id, phone_number_id, app_secret?, token?}
//  testar_meta       {canal_id}
// Segredos da Meta vão para wa_segredos e nunca voltam ao navegador (campo vazio = mantém o atual).

const novaInstancia = () => `sabrine-${crypto.randomUUID().slice(0, 8)}`

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const db = admin()
  try {
    const eu = await quemChama(db, req)
    if (!eu?.crm) return json({ error: 'Faça login com uma conta da equipe.' }, 401)
    const body = await req.json().catch(() => ({}))
    const acao = String(body.action ?? '')

    if (acao === 'info') {
      let evolution: 'nao_instalada' | 'online' | 'fora_do_ar' = 'nao_instalada'
      if (EVO_URL && EVO_KEY) {
        try { await evo('/'); evolution = 'online' } catch { evolution = 'fora_do_ar' }
      }
      return json({ evolution, webhook_meta: `${URL_PUBLICA}/functions/v1/wa-webhook-meta` })
    }

    if (!eu.admin) return json({ error: 'Só a administração configura o WhatsApp.' }, 403)

    const canalPorId = async () => {
      const { data } = await db.from('wa_canais').select('*').eq('id', String(body.canal_id ?? '')).maybeSingle()
      if (!data) throw new Error('Canal não encontrado.')
      return data
    }
    const primeiroCanal = async () => {
      const { count } = await db.from('wa_canais').select('id', { count: 'exact', head: true })
      return (count ?? 0) === 0
    }

    // ---------------------------------------------------------------- Evolution (QR code)
    if (acao === 'criar_evolution') {
      const nome = String(body.nome ?? '').trim().slice(0, 60) || 'WhatsApp'
      const instancia = novaInstancia()
      const webhook = await urlWebhookEvolution()
      const criado = await evo('/instance/create', {
        method: 'POST',
        body: JSON.stringify({
          instanceName: instancia,
          integration: 'WHATSAPP-BAILEYS',
          qrcode: true,
          groupsIgnore: true,
          alwaysOnline: false,
          readMessages: false,
          syncFullHistory: false,
          webhook: { url: webhook, byEvents: false, base64: true, events: EVENTOS_EVOLUTION },
        }),
      })
      // garante o webhook mesmo se a versão ignorar o bloco acima
      await evo(`/webhook/set/${instancia}`, {
        method: 'POST',
        body: JSON.stringify({ webhook: { enabled: true, url: webhook, byEvents: false, base64: true, events: EVENTOS_EVOLUTION } }),
      }).catch((e) => console.error('webhook/set', e.message))
      const qr = criado?.qrcode?.base64 ?? null
      const { data, error } = await db.from('wa_canais').insert({
        tipo: 'evolution', nome, instancia, status: qr ? 'aguardando_qr' : 'desconectado', qrcode: qr, padrao: await primeiroCanal(),
      }).select('*').single()
      if (error) { await evo(`/instance/delete/${instancia}`, { method: 'DELETE' }).catch(() => {}); throw new Error(error.message) }
      return json({ canal: data })
    }

    if (acao === 'qr') {
      const c = await canalPorId()
      if (c.tipo !== 'evolution') return json({ error: 'Este canal não usa QR code.' }, 400)
      const r = await evo(`/instance/connect/${c.instancia}`)
      const qr = r?.base64 ?? null
      const { data } = await db.from('wa_canais').update({ qrcode: qr, status: qr ? 'aguardando_qr' : c.status, ultimo_erro: null })
        .eq('id', c.id).select('*').single()
      return json({ canal: data })
    }

    if (acao === 'atualizar') {
      const c = await canalPorId()
      if (c.tipo === 'meta') return json({ canal: await testarMeta(c) })
      const r = await evo(`/instance/connectionState/${c.instancia}`)
      const estado = r?.instance?.state ?? r?.state
      const patch: Record<string, unknown> = { verificado_em: new Date().toISOString() }
      if (estado === 'open') {
        patch.status = 'conectado'; patch.qrcode = null; patch.ultimo_erro = null
        const lista = await evo(`/instance/fetchInstances?instanceName=${c.instancia}`).catch(() => null)
        const inst = Array.isArray(lista) ? lista[0] : lista
        const jid = inst?.ownerJid ?? inst?.instance?.owner ?? inst?.owner ?? ''
        const tel = String(jid).split('@')[0].split(':')[0]
        if (tel) patch.telefone = telefoneCanonico(tel)
      } else if (estado === 'connecting') {
        patch.status = c.qrcode ? 'aguardando_qr' : 'desconectado'
      } else {
        patch.status = 'desconectado'; patch.qrcode = null
      }
      const { data } = await db.from('wa_canais').update(patch).eq('id', c.id).select('*').single()
      return json({ canal: data })
    }

    if (acao === 'desconectar') {
      const c = await canalPorId()
      if (c.tipo === 'evolution') await evo(`/instance/logout/${c.instancia}`, { method: 'DELETE' }).catch((e) => console.error(e.message))
      const { data } = await db.from('wa_canais').update({ status: 'desconectado', qrcode: null }).eq('id', c.id).select('*').single()
      return json({ canal: data })
    }

    if (acao === 'apagar') {
      const c = await canalPorId()
      if (c.tipo === 'evolution') await evo(`/instance/delete/${c.instancia}`, { method: 'DELETE' }).catch((e) => console.error(e.message))
      const { error } = await db.from('wa_canais').delete().eq('id', c.id)
      if (error) throw new Error(error.message)
      if (c.padrao) {
        const { data: outro } = await db.from('wa_canais').select('id').order('created_at').limit(1).maybeSingle()
        if (outro) await db.from('wa_canais').update({ padrao: true }).eq('id', outro.id)
      }
      return json({ ok: true })
    }

    // ---------------------------------------------------------------- Meta (API oficial)
    if (acao === 'salvar_meta') {
      const nome = String(body.nome ?? '').trim().slice(0, 60) || 'WhatsApp oficial'
      const campos = {
        meta_app_id: String(body.app_id ?? '').trim() || null,
        meta_waba_id: String(body.waba_id ?? '').trim() || null,
        meta_phone_number_id: String(body.phone_number_id ?? '').trim() || null,
      }
      if (!campos.meta_phone_number_id) return json({ error: 'Informe o Phone Number ID.' }, 400)
      let canal
      if (body.canal_id) {
        const c = await canalPorId()
        const { data, error } = await db.from('wa_canais').update({ nome, ...campos }).eq('id', c.id).select('*').single()
        if (error) throw new Error(error.code === '23505' ? 'Esse Phone Number ID já está em outro canal.' : error.message)
        canal = data
      } else {
        const { data, error } = await db.from('wa_canais').insert({ tipo: 'meta', nome, ...campos, padrao: await primeiroCanal() }).select('*').single()
        if (error) throw new Error(error.code === '23505' ? 'Esse Phone Number ID já está em outro canal.' : error.message)
        canal = data
      }
      const segredos: Record<string, string> = {}
      if (String(body.app_secret ?? '').trim()) segredos.meta_app_secret = String(body.app_secret).trim()
      if (String(body.token ?? '').trim()) segredos.meta_token = String(body.token).trim()
      if (Object.keys(segredos).length) {
        await db.from('wa_segredos').upsert({ canal_id: canal.id, ...segredos, updated_at: new Date().toISOString() })
      }
      return json({ canal: await testarMeta(canal) })
    }

    if (acao === 'testar_meta') {
      const c = await canalPorId()
      return json({ canal: await testarMeta(c) })
    }

    return json({ error: 'Ação desconhecida.' }, 400)
  } catch (e) {
    console.error('wa-canais', e)
    return json({ error: (e as Error).message ?? 'Erro inesperado.' }, 400)
  }

  // confere o token e o número na Graph API; assina o app no WABA para receber mensagens
  async function testarMeta(c: any) {
    const { data: seg } = await db.from('wa_segredos').select('meta_token, meta_app_secret').eq('canal_id', c.id).maybeSingle()
    const patch: Record<string, unknown> = { verificado_em: new Date().toISOString() }
    if (!seg?.meta_token) {
      patch.status = 'erro'; patch.ultimo_erro = 'Falta o token de acesso.'
    } else if (!seg?.meta_app_secret) {
      patch.status = 'erro'; patch.ultimo_erro = 'Falta o App Secret (usado para conferir que as mensagens vêm da Meta).'
    } else {
      const r = await fetch(`${GRAPH}/${c.meta_phone_number_id}?fields=display_phone_number,verified_name,quality_rating`, {
        headers: { Authorization: `Bearer ${seg.meta_token}` },
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) {
        patch.status = 'erro'; patch.ultimo_erro = `Meta recusou: ${d?.error?.message ?? r.status}`
      } else {
        patch.status = 'conectado'; patch.ultimo_erro = null
        patch.telefone = telefoneCanonico(String(d.display_phone_number ?? ''))
        if (c.meta_waba_id) {
          const s = await fetch(`${GRAPH}/${c.meta_waba_id}/subscribed_apps`, { method: 'POST', headers: { Authorization: `Bearer ${seg.meta_token}` } })
          if (!s.ok) {
            const e = await s.json().catch(() => ({}))
            patch.ultimo_erro = `Número ok, mas não consegui assinar o app no WABA: ${e?.error?.message ?? s.status}`
          }
        }
      }
    }
    const { data } = await db.from('wa_canais').update(patch).eq('id', c.id).select('*').single()
    return data
  }
})
