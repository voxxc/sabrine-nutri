import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { admin, assinaturaMeta, iguais } from '../_shared/wa.ts'
import { CAMPOS_LEAD, graph, processarLead, tokenDaPagina } from '../_shared/meta.ts'

// Webhook do Lead Ads. Cadastrar no app da Meta › Webhooks › objeto "Page", campo "leadgen":
//   URL de retorno: https://<site>/functions/v1/meta-leads-webhook   Verify token: o da conexão
// GET  → verificação (hub.challenge)
// POST → { entry: [{ changes: [{ field: 'leadgen', value: { leadgen_id, page_id, form_id, ... } }] }] }
//        assinatura X-Hub-Signature-256 conferida com o App Secret da conexão da Página.

serve(async (req) => {
  const db = admin()
  const url = new URL(req.url)

  if (req.method === 'GET') {
    const token = url.searchParams.get('hub.verify_token') ?? ''
    if (url.searchParams.get('hub.mode') === 'subscribe' && token) {
      const { data } = await db.from('meta_conexoes').select('id').eq('verify_token', token).maybeSingle()
      if (data) return new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 })
    }
    return new Response('token inválido', { status: 403 })
  }
  if (req.method !== 'POST') return new Response('método não suportado', { status: 405 })

  const corpo = await req.text()
  let ev: any
  try { ev = JSON.parse(corpo) } catch { return new Response('json inválido', { status: 400 }) }
  const assinatura = (req.headers.get('x-hub-signature-256') ?? '').replace(/^sha256=/, '')

  for (const entrada of ev?.entry ?? []) {
    for (const mudanca of entrada?.changes ?? []) {
      if (mudanca?.field !== 'leadgen') continue
      const v = mudanca.value ?? {}
      const pageId = String(v.page_id ?? entrada.id ?? '')
      const { data: c } = await db.from('meta_conexoes').select('*').eq('page_id', pageId).maybeSingle()
      if (!c) { console.error('leadgen de página sem conexão', pageId); continue }
      const { data: seg } = await db.from('meta_segredos').select('app_secret, token').eq('conexao_id', c.id).maybeSingle()
      if (!seg?.app_secret || !iguais(assinatura, await assinaturaMeta(seg.app_secret, corpo))) {
        console.error('meta-leads-webhook: assinatura inválida', c.id)
        return new Response('assinatura inválida', { status: 401 })
      }
      try {
        if (!seg.token) throw new Error('conexão sem token')
        const { token } = await tokenDaPagina(c.page_id, seg.token)
        const lead = await graph(`${v.leadgen_id}?fields=${CAMPOS_LEAD}`, token)
        let formNome: string | null = null
        if (lead.form_id) formNome = (await graph(`${lead.form_id}?fields=name`, token).catch(() => null))?.name ?? null
        await processarLead(db, c, lead, 'webhook', formNome)
      } catch (e) {
        // guarda o aviso para não perder o lead: o "Sincronizar" pega depois
        console.error('leadgen', v.leadgen_id, (e as Error).message)
        await db.from('meta_leads').insert({
          conexao_id: c.id, leadgen_id: String(v.leadgen_id), form_id: v.form_id ?? null, ad_id: v.ad_id ?? null,
          recebido_por: 'webhook', erro: (e as Error).message.slice(0, 300),
          criado_em_meta: v.created_time ? new Date(Number(v.created_time) * 1000).toISOString() : null,
        }).then(() => {}, () => {})
        await db.from('meta_conexoes').update({ status: 'erro', ultimo_erro: `Lead recebido mas não consegui ler: ${(e as Error).message}` }).eq('id', c.id)
      }
    }
  }
  return new Response('ok')
})
