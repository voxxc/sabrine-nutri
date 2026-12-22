import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { admin, corsHeaders, json, quemChama, URL_PUBLICA } from '../_shared/wa.ts'

// Google Ads do CRM (modelo do CRM Solvenza). Conexão pela tela de login do Google:
//  1. A administração cola o Client ID + Client Secret do cliente OAuth (Google Cloud da clínica)
//     e o ID da conta de anúncios (10 dígitos) → salvar.
//  2. "Conectar Google Ads" → url_login devolve a tela do Google.
//  3. O Google volta para ESTA função (GET ?code&state) → trocamos por um refresh token e voltamos
//     para Configurações › Integrações › Google Ads. Na hora já traz os últimos 90 dias.
//  4. De hora em hora o cron da VPS chama sincronizar_tudo (últimos 3 dias, que o Google ainda corrige).
// Ações: estado · sincronizar · sincronizar_periodo {de, ate} · salvar · url_login · testar · desconectar
// Segredos (client secret, refresh token) ficam em gads_segredos e nunca voltam ao navegador.

const SITE = (Deno.env.get('NP_SITE_URL') ?? URL_PUBLICA).replace(/\/+$/, '')
const REDIRECT_URI = `${URL_PUBLICA}/functions/v1/google-ads`
const ESCOPO = 'https://www.googleapis.com/auth/adwords'
const ADS_API = 'https://googleads.googleapis.com/v25'
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

const K = {
  clientId: 'client_id', clientSecret: 'client_secret', conta: 'customer_id', refresh: 'refresh_token',
  conectadoEm: 'conectado_em', conectadoPor: 'conectado_por', state: 'oauth_state',
  ultimoSync: 'ultimo_sync', erroSync: 'erro_sync', desde: 'dados_desde', desconectadoEm: 'desconectado_em',
}
const ler = async (db: SupabaseClient, nome: string) => ((await db.from('gads_segredos').select('valor').eq('nome', nome).maybeSingle()).data?.valor ?? '').trim()
const gravar = async (db: SupabaseClient, nome: string, valor: string) => {
  const { error } = await db.from('gads_segredos').upsert({ nome, valor, updated_at: new Date().toISOString() })
  if (error) throw new Error(error.message)
}
const apagar = (db: SupabaseClient, nomes: string[]) => db.from('gads_segredos').delete().in('nome', nomes)
const digitos = (s: unknown) => String(s ?? '').replace(/\D/g, '')
const diaBR = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)

function voltar(ok: boolean, msg: string) {
  const u = new URL(`${SITE}/crm/config/integracoes`)
  u.searchParams.set('aba', 'google'); u.searchParams.set('google_ads', ok ? 'ok' : 'erro')
  if (msg) u.searchParams.set('msg', msg.slice(0, 300))
  return new Response(null, { status: 302, headers: { Location: u.toString() } })
}

function erroGoogle(corpo: string, status: number): string {
  try {
    const j = JSON.parse(corpo)
    const ads = j?.error?.details?.[0]?.errors?.[0]
    if (ads?.message) { const c = ads.errorCode ? Object.values(ads.errorCode)[0] : ''; return `${ads.message}${c ? ` (${c})` : ''}` }
    if (j?.error_description) return `${j.error_description} (${j.error ?? status})`
    if (j?.error?.message) return `${j.error.message} (${j.error.status ?? status})`
    if (typeof j?.error === 'string') return `${j.error} (${status})`
  } catch { /* texto cru */ }
  return `Falha HTTP ${status}: ${corpo.slice(0, 200)}`
}

async function tokenDeAcesso(db: SupabaseClient) {
  const [cid, secret, refresh] = await Promise.all([ler(db, K.clientId), ler(db, K.clientSecret), ler(db, K.refresh)])
  if (!cid || !secret) throw new Error('Salve o Client ID e o Client Secret primeiro.')
  if (!refresh) throw new Error('Conta do Google ainda não conectada: clique em "Conectar Google Ads".')
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: cid, client_secret: secret, refresh_token: refresh, grant_type: 'refresh_token' }) })
  const corpo = await r.text()
  if (!r.ok) throw new Error(`O Google recusou a autorização: ${erroGoogle(corpo, r.status)}`)
  const t = JSON.parse(corpo)?.access_token
  if (!t) throw new Error('O Google não devolveu o token de acesso.')
  return t as string
}

async function gaql(at: string, conta: string, query: string): Promise<any[]> {
  const out: any[] = []; let pageToken: string | undefined
  for (let i = 0; i < 50; i++) {
    const r = await fetch(`${ADS_API}/customers/${conta}/googleAds:search`, { method: 'POST', headers: { Authorization: `Bearer ${at}`, 'Content-Type': 'application/json' }, body: JSON.stringify(pageToken ? { query, pageToken } : { query }) })
    const corpo = await r.text()
    if (!r.ok) throw new Error(erroGoogle(corpo, r.status))
    const j = JSON.parse(corpo); out.push(...(j?.results ?? [])); pageToken = j?.nextPageToken
    if (!pageToken) break
  }
  return out
}

type Ctx = { db: SupabaseClient; conta: string; at: string; de: string; ate: string; agora: string }
const dinheiro = (micros: unknown) => Math.round(Number(micros ?? 0) / 10_000) / 100
const metricas = (m: any) => ({ cost: dinheiro(m?.costMicros), impressions: Number(m?.impressions ?? 0), clicks: Number(m?.clicks ?? 0), conversions: Math.round(Number(m?.conversions ?? 0) * 100) / 100 })

/** Estado atual (sem data): regrava tudo e apaga o que o Google não devolveu mais. */
async function trocarEntidades(ctx: Ctx, tabela: string, linhas: Record<string, unknown>[], conflito: string) {
  for (let i = 0; i < linhas.length; i += 500) {
    const { error } = await ctx.db.from(tabela).upsert(linhas.slice(i, i + 500), { onConflict: conflito })
    if (error) throw new Error(`gravar ${tabela}: ${error.message}`)
  }
  const { error } = await ctx.db.from(tabela).delete().eq('customer_id', ctx.conta).lt('updated_at', ctx.agora)
  if (error) throw new Error(`limpar ${tabela}: ${error.message}`)
  return linhas.length
}
/** Números por dia: soma repetidos da mesma chave, apaga o período e reinsere. */
async function trocarPeriodo(ctx: Ctx, tabela: string, linhas: Record<string, any>[], chave: string[]) {
  const agg = new Map<string, Record<string, any>>()
  for (const r of linhas) {
    const k = chave.map((c) => r[c]).join('\u0001'); const a = agg.get(k)
    if (!a) { agg.set(k, { ...r }); continue }
    a.cost = Math.round((a.cost + r.cost) * 100) / 100; a.impressions += r.impressions; a.clicks += r.clicks
    a.conversions = Math.round((a.conversions + r.conversions) * 100) / 100
  }
  const { error: e1 } = await ctx.db.from(tabela).delete().eq('customer_id', ctx.conta).gte('date', ctx.de).lte('date', ctx.ate)
  if (e1) throw new Error(`limpar ${tabela}: ${e1.message}`)
  const lista = [...agg.values()]
  for (let i = 0; i < lista.length; i += 500) {
    const { error } = await ctx.db.from(tabela).insert(lista.slice(i, i + 500))
    if (error) throw new Error(`gravar ${tabela}: ${error.message}`)
  }
  return lista.length
}
const periodo = (ctx: Ctx) => `segments.date BETWEEN '${ctx.de}' AND '${ctx.ate}'`

const partes: Record<string, (ctx: Ctx) => Promise<number>> = {
  grupos: async (ctx) => trocarEntidades(ctx, 'gads_grupos', (await gaql(ctx.at, ctx.conta,
    "SELECT campaign.id, ad_group.id, ad_group.name, ad_group.status, ad_group.type, ad_group.cpc_bid_micros FROM ad_group WHERE ad_group.status != 'REMOVED' AND campaign.status != 'REMOVED'"))
    .map((r) => ({ customer_id: ctx.conta, ad_group_id: String(r.adGroup.id), campaign_id: String(r.campaign.id), name: r.adGroup.name ?? null, status: r.adGroup.status ?? null, type: r.adGroup.type ?? null, cpc_bid: r.adGroup.cpcBidMicros != null ? dinheiro(r.adGroup.cpcBidMicros) : null, updated_at: ctx.agora })),
    'customer_id,ad_group_id'),
  anuncios: async (ctx) => trocarEntidades(ctx, 'gads_anuncios', (await gaql(ctx.at, ctx.conta,
    'SELECT campaign.id, ad_group.id, ad_group_ad.ad.id, ad_group_ad.ad.type, ad_group_ad.ad.name, ad_group_ad.ad.final_urls, ' +
    'ad_group_ad.ad.responsive_search_ad.headlines, ad_group_ad.ad.responsive_search_ad.descriptions, ad_group_ad.ad.responsive_search_ad.path1, ad_group_ad.ad.responsive_search_ad.path2, ' +
    'ad_group_ad.status, ad_group_ad.ad_strength, ad_group_ad.policy_summary.approval_status, ad_group_ad.policy_summary.review_status, ad_group_ad.policy_summary.policy_topic_entries, ' +
    "ad_group_ad.primary_status, ad_group_ad.primary_status_reasons FROM ad_group_ad WHERE ad_group_ad.status != 'REMOVED' AND campaign.status != 'REMOVED'"))
    .map((r) => {
      const aga = r.adGroupAd ?? {}, ad = aga.ad ?? {}, rsa = ad.responsiveSearchAd ?? {}, pol = aga.policySummary ?? {}
      const txt = (l: any[] | undefined) => (l ?? []).map((a) => ({ text: a.text ?? '', pinned: a.pinnedField ?? null }))
      return {
        customer_id: ctx.conta, ad_group_id: String(r.adGroup.id), ad_id: String(ad.id), campaign_id: String(r.campaign.id), type: ad.type ?? null, name: ad.name ?? null,
        final_urls: ad.finalUrls ?? [], headlines: txt(rsa.headlines), descriptions: txt(rsa.descriptions), path1: rsa.path1 ?? null, path2: rsa.path2 ?? null,
        status: aga.status ?? null, ad_strength: aga.adStrength ?? null, approval_status: pol.approvalStatus ?? null, review_status: pol.reviewStatus ?? null,
        policy_topics: (pol.policyTopicEntries ?? []).map((e: any) => ({ topic: e.topic ?? null, type: e.type ?? null })),
        primary_status: aga.primaryStatus ?? null, primary_reasons: aga.primaryStatusReasons ?? [], updated_at: ctx.agora,
      }
    }), 'customer_id,ad_group_id,ad_id'),
  anuncios_dia: async (ctx) => trocarPeriodo(ctx, 'gads_anuncios_dia', (await gaql(ctx.at, ctx.conta,
    `SELECT segments.date, campaign.id, ad_group.id, ad_group_ad.ad.id, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM ad_group_ad WHERE ${periodo(ctx)}`))
    .map((r) => ({ customer_id: ctx.conta, campaign_id: String(r.campaign.id), ad_group_id: String(r.adGroup.id), ad_id: String(r.adGroupAd.ad.id), date: r.segments.date, ...metricas(r.metrics) })),
    ['ad_group_id', 'ad_id', 'date']),
  palavras: async (ctx) => trocarEntidades(ctx, 'gads_palavras', (await gaql(ctx.at, ctx.conta,
    'SELECT campaign.id, ad_group.id, ad_group_criterion.criterion_id, ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, ' +
    'ad_group_criterion.negative, ad_group_criterion.status, ad_group_criterion.approval_status, ad_group_criterion.quality_info.quality_score, ' +
    'ad_group_criterion.position_estimates.first_page_cpc_micros, ad_group_criterion.primary_status, ad_group_criterion.primary_status_reasons ' +
    "FROM ad_group_criterion WHERE ad_group_criterion.type = 'KEYWORD' AND ad_group_criterion.status != 'REMOVED' AND campaign.status != 'REMOVED'"))
    .map((r) => {
      const c = r.adGroupCriterion ?? {}
      return {
        customer_id: ctx.conta, ad_group_id: String(r.adGroup.id), criterion_id: String(c.criterionId), campaign_id: String(r.campaign.id),
        text: c.keyword?.text ?? null, match_type: c.keyword?.matchType ?? null, negative: !!c.negative, status: c.status ?? null, approval_status: c.approvalStatus ?? null,
        quality_score: c.qualityInfo?.qualityScore ?? null, first_page_cpc: c.positionEstimates?.firstPageCpcMicros != null ? dinheiro(c.positionEstimates.firstPageCpcMicros) : null,
        primary_status: c.primaryStatus ?? null, primary_reasons: c.primaryStatusReasons ?? [], updated_at: ctx.agora,
      }
    }), 'customer_id,ad_group_id,criterion_id'),
  palavras_dia: async (ctx) => trocarPeriodo(ctx, 'gads_palavras_dia', (await gaql(ctx.at, ctx.conta,
    `SELECT segments.date, campaign.id, ad_group.id, ad_group_criterion.criterion_id, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM keyword_view WHERE ${periodo(ctx)}`))
    .map((r) => ({ customer_id: ctx.conta, campaign_id: String(r.campaign.id), ad_group_id: String(r.adGroup.id), criterion_id: String(r.adGroupCriterion.criterionId), date: r.segments.date, ...metricas(r.metrics) })),
    ['ad_group_id', 'criterion_id', 'date']),
  termos: async (ctx) => trocarPeriodo(ctx, 'gads_termos', (await gaql(ctx.at, ctx.conta,
    `SELECT segments.date, campaign.id, ad_group.id, search_term_view.search_term, search_term_view.status, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM search_term_view WHERE ${periodo(ctx)}`))
    .map((r) => ({ customer_id: ctx.conta, campaign_id: String(r.campaign.id), ad_group_id: String(r.adGroup.id), search_term: String(r.searchTermView?.searchTerm ?? ''), status: r.searchTermView?.status ?? null, date: r.segments.date, ...metricas(r.metrics) })),
    ['ad_group_id', 'search_term', 'date']),
  dispositivos: async (ctx) => trocarPeriodo(ctx, 'gads_dispositivos', (await gaql(ctx.at, ctx.conta,
    `SELECT segments.date, segments.device, campaign.id, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM campaign WHERE ${periodo(ctx)}`))
    .map((r) => ({ customer_id: ctx.conta, campaign_id: String(r.campaign.id), device: String(r.segments.device ?? 'UNKNOWN'), date: r.segments.date, ...metricas(r.metrics) })),
    ['campaign_id', 'device', 'date']),
  conversoes: async (ctx) => trocarEntidades(ctx, 'gads_conversoes', (await gaql(ctx.at, ctx.conta,
    "SELECT conversion_action.id, conversion_action.name, conversion_action.status, conversion_action.type, conversion_action.category, conversion_action.primary_for_goal FROM conversion_action WHERE conversion_action.status != 'REMOVED'"))
    .map((r) => { const c = r.conversionAction ?? {}; return { customer_id: ctx.conta, conversion_action_id: String(c.id), name: c.name ?? null, status: c.status ?? null, type: c.type ?? null, category: c.category ?? null, primary_for_goal: c.primaryForGoal ?? null, updated_at: ctx.agora } }),
    'customer_id,conversion_action_id'),
  recursos: async (ctx) => {
    const campos = 'asset.id, asset.type, asset.sitelink_asset.link_text, asset.sitelink_asset.description1, asset.sitelink_asset.description2, asset.callout_asset.callout_text, asset.final_urls'
    const tipos = "asset.type IN ('SITELINK', 'CALLOUT')"
    const [conta, camp, grupo] = await Promise.all([
      gaql(ctx.at, ctx.conta, `SELECT ${campos}, customer_asset.status FROM customer_asset WHERE ${tipos} AND customer_asset.status != 'REMOVED'`),
      gaql(ctx.at, ctx.conta, `SELECT campaign.id, ${campos}, campaign_asset.status FROM campaign_asset WHERE ${tipos} AND campaign_asset.status != 'REMOVED' AND campaign.status != 'REMOVED'`),
      gaql(ctx.at, ctx.conta, `SELECT campaign.id, ad_group.id, ${campos}, ad_group_asset.status FROM ad_group_asset WHERE ${tipos} AND ad_group_asset.status != 'REMOVED' AND campaign.status != 'REMOVED'`),
    ])
    const linha = (r: any, level: string, dono: string, campanha: string | null, status: string | null) => {
      const a = r.asset ?? {}, sl = a.sitelinkAsset ?? {}
      return { customer_id: ctx.conta, level, owner_id: dono, campaign_id: campanha, asset_id: String(a.id), type: String(a.type ?? ''), text: a.type === 'CALLOUT' ? (a.calloutAsset?.calloutText ?? null) : (sl.linkText ?? null), desc1: sl.description1 ?? null, desc2: sl.description2 ?? null, final_url: (a.finalUrls ?? [])[0] ?? null, status, updated_at: ctx.agora }
    }
    return trocarEntidades(ctx, 'gads_recursos', [
      ...conta.map((r) => linha(r, 'account', '', null, r.customerAsset?.status ?? null)),
      ...camp.map((r) => linha(r, 'campaign', String(r.campaign.id), String(r.campaign.id), r.campaignAsset?.status ?? null)),
      ...grupo.map((r) => linha(r, 'ad_group', String(r.adGroup.id), String(r.campaign.id), r.adGroupAsset?.status ?? null)),
    ], 'customer_id,level,owner_id,asset_id')
  },
}

async function sincronizar(db: SupabaseClient, dias: number, faixa?: { de: string; ate: string }) {
  const conta = await ler(db, K.conta)
  if (!conta) throw new Error('ID da conta de anúncios não configurado.')
  const at = await tokenDeAcesso(db)
  const ate = faixa?.ate ?? diaBR(new Date())
  const de = faixa?.de ?? diaBR(new Date(Date.now() - (dias - 1) * 86_400_000))
  const [camps, linhas] = await Promise.all([
    gaql(at, conta, "SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type FROM campaign WHERE campaign.status != 'REMOVED'"),
    gaql(at, conta, `SELECT segments.date, campaign.id, campaign.name, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM campaign WHERE segments.date BETWEEN '${de}' AND '${ate}'`),
  ])
  const mapa = new Map<string, { name: string | null; status: string; channel: string | null }>()
  for (const r of camps) mapa.set(String(r.campaign.id), { name: r.campaign.name ?? null, status: r.campaign.status ?? 'UNKNOWN', channel: r.campaign.advertisingChannelType ?? null })
  for (const r of linhas) { const id = String(r.campaign.id); if (!mapa.has(id)) mapa.set(id, { name: r.campaign.name ?? null, status: 'REMOVED', channel: null }) }
  const agora = new Date().toISOString()
  if (mapa.size) {
    // a escolha "oculta" da equipe não é sobrescrita; campanha que aparece pela 1ª vez já removida entra oculta
    const { data: ja } = await db.from('gads_campanhas').select('campaign_id').eq('customer_id', conta)
    const conhecidas = new Set((ja ?? []).map((r: any) => r.campaign_id))
    const linha = (id: string, c: { name: string | null; status: string; channel: string | null }) => ({ customer_id: conta, campaign_id: id, name: c.name, status: c.status, channel: c.channel, updated_at: agora })
    const velhas = [...mapa].filter(([id]) => conhecidas.has(id)).map(([id, c]) => linha(id, c))
    const novas = [...mapa].filter(([id]) => !conhecidas.has(id)).map(([id, c]) => ({ ...linha(id, c), hidden: c.status === 'REMOVED' }))
    for (const lote of [velhas, novas]) if (lote.length) { const { error } = await db.from('gads_campanhas').upsert(lote, { onConflict: 'customer_id,campaign_id' }); if (error) throw new Error(`gravar campanhas: ${error.message}`) }
  }
  const ctx: Ctx = { db, conta, at, de, ate, agora }
  await trocarPeriodo(ctx, 'gads_diario', linhas.map((r) => ({ customer_id: conta, campaign_id: String(r.campaign.id), campaign_name: r.campaign.name ?? null, date: r.segments.date, ...metricas(r.metrics), synced_at: agora })), ['campaign_id', 'date'])
  const detalhe: Record<string, number> = {}; const falhas: string[] = []
  for (const [nome, fn] of Object.entries(partes)) {
    try { detalhe[nome] = await fn(ctx) } catch (e) { falhas.push(`${nome}: ${e instanceof Error ? e.message : e}`) }
  }
  if (falhas.length) throw new Error(`Parte do detalhe falhou: ${falhas.join(' | ')}`)
  return { de, ate, campanhas: mapa.size, linhas: linhas.length, ...detalhe }
}

async function sincronizarERegistrar(db: SupabaseClient, dias: number, faixa?: { de: string; ate: string }) {
  try {
    const r = await sincronizar(db, dias, faixa)
    const desde = await ler(db, K.desde)
    if (!desde || r.de < desde) await gravar(db, K.desde, r.de)
    await gravar(db, K.ultimoSync, new Date().toISOString())
    await apagar(db, [K.erroSync, K.desconectadoEm])
    return { ok: true as const, ...r }
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Falha ao sincronizar.'
    await gravar(db, K.erroSync, `${new Date().toISOString()}|${msg}`).catch(() => null)
    if (/invalid_grant|expired or revoked|invalid_client|unauthorized_client/i.test(msg) && !(await ler(db, K.desconectadoEm))) await gravar(db, K.desconectadoEm, new Date().toISOString())
    return { ok: false as const, error: msg }
  }
}

async function retornoDoGoogle(db: SupabaseClient, url: URL): Promise<Response> {
  const code = url.searchParams.get('code') ?? '', state = url.searchParams.get('state') ?? '', erro = url.searchParams.get('error')
  if (!state) return voltar(false, 'Retorno do Google sem identificação do pedido.')
  const salvo = await ler(db, K.state)
  if (!salvo || !salvo.startsWith(`${state}|`)) return voltar(false, 'Pedido de conexão não encontrado ou já usado. Tente conectar de novo.')
  const [, quem, exp] = salvo.split('|')
  await apagar(db, [K.state])
  if (Date.now() > Number(exp)) return voltar(false, 'O pedido de conexão expirou. Tente de novo.')
  if (erro) return voltar(false, erro === 'access_denied' ? 'Autorização cancelada no Google.' : `Google: ${erro}`)
  if (!code) return voltar(false, 'O Google não devolveu o código de autorização.')
  const [cid, secret] = await Promise.all([ler(db, K.clientId), ler(db, K.clientSecret)])
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code, client_id: cid, client_secret: secret, redirect_uri: REDIRECT_URI, grant_type: 'authorization_code' }) })
  const corpo = await r.text()
  if (!r.ok) return voltar(false, `A troca do código falhou: ${erroGoogle(corpo, r.status)}`)
  const tok = JSON.parse(corpo)
  if (!String(tok?.scope ?? '').includes(ESCOPO)) return voltar(false, 'A permissão do Google Ads não foi concedida. Conecte de novo e marque a permissão.')
  if (!tok?.refresh_token) return voltar(false, 'O Google não devolveu o token permanente. Remova o acesso do app na sua Conta Google e conecte de novo.')
  await gravar(db, K.refresh, tok.refresh_token)
  await gravar(db, K.conectadoEm, new Date().toISOString())
  if (quem) await gravar(db, K.conectadoPor, quem)
  await apagar(db, [K.desconectadoEm])
  // primeira vez: 90 dias; reconexão: desde o último sync bom (−3 dias), no mínimo 30
  const ultimo = await ler(db, K.ultimoSync)
  const dias = ultimo ? Math.min(400, Math.max(30, Math.ceil((Date.now() - new Date(ultimo).getTime()) / 86_400_000) + 3)) : 90
  await sincronizarERegistrar(db, dias)
  return voltar(true, '')
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: { ...corsHeaders, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' } })
  const db = admin()
  if (req.method === 'GET') {
    try { return await retornoDoGoogle(db, new URL(req.url)) } catch (e) { return voltar(false, e instanceof Error ? e.message : 'Falha na conexão.') }
  }
  const bearer = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  const body = await req.json().catch(() => ({}))
  const acao = String(body.action ?? '')

  // cron da VPS (chave de serviço): últimos 3 dias
  if (bearer && bearer === SERVICE_ROLE) {
    if (acao !== 'sincronizar_tudo') return json({ error: 'Ação desconhecida.' }, 400)
    if (!(await ler(db, K.refresh))) return json({ ok: true, conectado: false })
    return json(await sincronizarERegistrar(db, Math.min(90, Math.max(1, Number(body.dias ?? 3) || 3))))
  }

  const eu = await quemChama(db, req)
  if (!eu?.crm) return json({ error: 'Faça login com uma conta da equipe.' }, 401)
  if (eu.papel === 'atendente') return json({ error: 'O Google Ads é da administração e das profissionais.' }, 403)

  try {
    if (acao === 'estado') {
      const v = Object.fromEntries(await Promise.all(Object.entries(K).map(async ([k, n]) => [k, await ler(db, n)])))
      let por: string | null = null
      if (v.conectadoPor) { const { data: p } = await db.from('np_perfis').select('nome').eq('user_id', v.conectadoPor).maybeSingle(); por = p?.nome ?? null }
      return json({
        clientId: v.clientId, temSecret: !!v.clientSecret, conta: v.conta, conectado: !!v.refresh, conectadoEm: v.conectadoEm || null, conectadoPor: por,
        redirectUri: REDIRECT_URI, ultimoSync: v.ultimoSync || null, dadosDesde: v.desde || null,
        desconectadoEm: v.refresh ? (v.desconectadoEm || null) : null,
        erroSync: v.erroSync && (!v.ultimoSync || v.erroSync.split('|')[0] > v.ultimoSync) ? v.erroSync.split('|').slice(1).join('|') : null,
      })
    }
    if (acao === 'sincronizar') {
      const { count } = await db.from('gads_diario').select('date', { count: 'exact', head: true })
      return json(await sincronizarERegistrar(db, count ? 30 : 90))
    }
    if (acao === 'sincronizar_periodo') {
      const de = String(body.de ?? ''), ate = String(body.ate ?? ''), hoje = diaBR(new Date())
      const ok = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(`${d}T00:00:00Z`))
      if (!ok(de) || !ok(ate)) return json({ ok: false, error: 'Datas inválidas.' })
      if (de > ate) return json({ ok: false, error: 'A data inicial é depois da final.' })
      if (ate > hoje) return json({ ok: false, error: 'A data final não pode ser no futuro.' })
      if ((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000 + 1 > 400) return json({ ok: false, error: 'Período longo demais: até 400 dias por vez.' })
      return json(await sincronizarERegistrar(db, 0, { de, ate }))
    }

    if (!eu.admin) return json({ error: 'Só a administração configura o Google Ads.' }, 403)

    if (acao === 'salvar') {
      const cid = String(body.clientId ?? '').trim(), secret = String(body.clientSecret ?? '').trim(), conta = digitos(body.conta)
      if (!cid.endsWith('.apps.googleusercontent.com')) return json({ error: 'Client ID inválido: ele termina em .apps.googleusercontent.com.' }, 400)
      if (conta.length !== 10) return json({ error: 'ID da conta de anúncios inválido: são 10 dígitos (ex.: 123-456-7890).' }, 400)
      const antigo = await ler(db, K.clientId)
      if (!secret && !(await ler(db, K.clientSecret))) return json({ error: 'Informe o Client Secret.' }, 400)
      await gravar(db, K.clientId, cid)
      if (secret) await gravar(db, K.clientSecret, secret)
      await gravar(db, K.conta, conta)
      if (antigo && antigo !== cid) await apagar(db, [K.refresh, K.conectadoEm, K.conectadoPor]) // autorização era do cliente antigo
      return json({ ok: true })
    }
    if (acao === 'url_login') {
      const cid = await ler(db, K.clientId)
      if (!cid || !(await ler(db, K.clientSecret))) return json({ error: 'Salve o Client ID e o Client Secret primeiro.' }, 400)
      const nonce = crypto.randomUUID().replace(/-/g, '')
      await gravar(db, K.state, `${nonce}|${eu.id}|${Date.now() + 15 * 60_000}`)
      const u = new URL('https://accounts.google.com/o/oauth2/v2/auth')
      u.searchParams.set('client_id', cid); u.searchParams.set('redirect_uri', REDIRECT_URI); u.searchParams.set('response_type', 'code')
      u.searchParams.set('scope', ESCOPO); u.searchParams.set('access_type', 'offline'); u.searchParams.set('prompt', 'consent'); u.searchParams.set('state', nonce)
      return json({ url: u.toString() })
    }
    if (acao === 'testar') {
      const conta = await ler(db, K.conta)
      if (!conta) return json({ ok: false, error: 'Salve o ID da conta de anúncios primeiro.' })
      const at = await tokenDeAcesso(db)
      const r = await fetch(`${ADS_API}/customers/${conta}/googleAds:search`, { method: 'POST', headers: { Authorization: `Bearer ${at}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone FROM customer LIMIT 1' }) })
      const corpo = await r.text()
      if (!r.ok) return json({ ok: false, error: erroGoogle(corpo, r.status) })
      const c = JSON.parse(corpo)?.results?.[0]?.customer ?? {}
      return json({ ok: true, nome: c.descriptiveName ?? null, id: c.id ?? conta, moeda: c.currencyCode ?? null, fuso: c.timeZone ?? null })
    }
    if (acao === 'desconectar') {
      const refresh = await ler(db, K.refresh)
      if (refresh) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refresh)}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }).catch(() => null)
      await apagar(db, [K.refresh, K.conectadoEm, K.conectadoPor])
      return json({ ok: true })
    }
    return json({ error: 'Ação desconhecida.' }, 400)
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : 'Erro inesperado.' })
  }
})
