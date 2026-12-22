import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { admin, corsHeaders, json, quemChama, GRAPH } from '../_shared/wa.ts'
import { chamarIa, registrarUso } from '../_shared/ia.ts'

// Meta Ads do CRM (modelo do CRM Solvenza): todas as abas leem daqui.
//  conexoes                                   contas com conta de anúncios (act_…) e token
//  campanhas   {conexao_id, periodo}          campanhas + métricas + leads que entraram no CRM e consultas
//  visao       {conexao_id, periodo, campanha} totais, série por dia, funil + diagnóstico, resultado real (lead → consulta)
//  criativos   {conexao_id, periodo, campanha} ranking dos anúncios (nota, veredito, vídeo) + o que os leads viraram no funil
//  previa      {conexao_id, ad_id}            prévia oficial do anúncio (iframe da Meta)
//  leads_anuncio {conexao_id, periodo, ad_id} leads de um anúncio com a etapa atual no funil
//  publicos    {conexao_id, periodo, campanha} idade/gênero e plataforma
//  horarios    {conexao_id, periodo, campanha} por hora do dia e por dia da semana
//  analise     {conexao_id, periodo, campanha} IA lê tudo e devolve o que escalar/pausar (fica no histórico)
//  status_campanha {conexao_id, campanha_id, status}  (admin) ativar/pausar
//  ga4 {dias} · ga4_salvar {property_id, json} · ga4_apagar   (aba GTM — Google Analytics 4)
// Períodos: today, last_7d, last_30d, last_90d, this_month, last_month ou custom:AAAA-MM-DD:AAAA-MM-DD.

const num = (v: unknown) => (v == null || v === '' ? 0 : Number(v) || 0)
type Rq = { aviso?: string }
const LIMITE = 'A Meta limitou as consultas desta conta por alguns minutos.'

class ErroMeta extends Error { constructor(msg: string, public limite = false) { super(msg) } }

async function graphGet(caminho: string, params: Record<string, string>, token: string) {
  const qs = new URLSearchParams({ ...params, access_token: token })
  const r = await fetch(`${GRAPH}/${caminho}?${qs}`)
  const d = await r.json().catch(() => ({}))
  if (!r.ok || d?.error) {
    const cod = Number(d?.error?.code ?? 0)
    const limite = [4, 17, 32, 613, 80000, 80004].includes(cod)
    const msg = cod === 190 ? 'token da Meta inválido ou vencido'
      : cod === 10 || cod === 200 || cod === 3 ? 'falta permissão no token (ads_read)'
      : cod === 100 ? 'conta ou anúncio não encontrado (confira a conta de anúncios act_…)'
      : limite ? LIMITE : `a Meta recusou o pedido (código ${r.status})`
    throw new ErroMeta(msg, limite)
  }
  return d
}

/** Leitura com cache (tabela meta_api_cache). Vencida e a Meta falhou → devolve a guardada com aviso. */
async function lerCache(db: SupabaseClient, rq: Rq, ttlMin: number, conexaoId: string, caminho: string, params: Record<string, string>, token: string) {
  const chave = `${conexaoId}:${caminho}?${new URLSearchParams(Object.entries(params).sort(([a], [b]) => a.localeCompare(b)))}`
  const { data: c } = await db.from('meta_api_cache').select('payload, buscado_em').eq('chave', chave).maybeSingle()
  if (c && Date.now() - new Date(c.buscado_em).getTime() < ttlMin * 60_000) return c.payload
  try {
    const d = await graphGet(caminho, params, token)
    const { paging: _p, ...sem } = d // paging.next leva o token: não guarda
    await db.from('meta_api_cache').upsert({ chave, payload: sem, buscado_em: new Date().toISOString() })
    return sem
  } catch (e) {
    if (c) {
      rq.aviso = `${e instanceof ErroMeta && e.limite ? LIMITE : 'A Meta não respondeu agora.'} Mostrando os dados salvos às ${new Date(c.buscado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}.`
      return c.payload
    }
    throw e
  }
}

/** Todas as páginas de uma lista (até `max` páginas). */
async function todas(caminho: string, params: Record<string, string>, token: string, max = 15) {
  const out: any[] = []
  let d = await graphGet(caminho, params, token)
  for (let i = 0; ; i++) {
    out.push(...(d.data ?? []))
    const prox = d.paging?.next as string | undefined
    if (!prox || i >= max) break
    const r = await fetch(prox); d = await r.json().catch(() => ({}))
    if (!r.ok || d?.error) break
  }
  return out
}

const datas = (periodo: string): Record<string, string> => {
  if (periodo.startsWith('custom:')) {
    const [, since, until] = periodo.split(':')
    if (/^\d{4}-\d{2}-\d{2}$/.test(since ?? '') && /^\d{4}-\d{2}-\d{2}$/.test(until ?? '')) return { time_range: JSON.stringify({ since, until }) }
  }
  return { date_preset: ['today', 'last_7d', 'last_30d', 'last_90d', 'this_month', 'last_month'].includes(periodo) ? periodo : 'last_30d' }
}
/** Janela [desde, ate) do período, no horário de Brasília (para filtrar leads e consultas do CRM). */
function janela(periodo: string): { desde: Date; ate: Date | null } {
  const sp = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d, 3)) // 00:00 em SP = 03:00 UTC
  const agora = new Date(Date.now() - 3 * 3600_000)
  const y = agora.getUTCFullYear(), m = agora.getUTCMonth(), d = agora.getUTCDate()
  if (periodo.startsWith('custom:')) {
    const [, a, b] = periodo.split(':')
    if (a && b) { const [ya, ma, da] = a.split('-').map(Number); const [yb, mb, db] = b.split('-').map(Number); return { desde: sp(ya, ma - 1, da), ate: sp(yb, mb - 1, db + 1) } }
  }
  if (periodo === 'today') return { desde: sp(y, m, d), ate: null }
  if (periodo === 'last_7d') return { desde: sp(y, m, d - 7), ate: sp(y, m, d) }
  if (periodo === 'last_90d') return { desde: sp(y, m, d - 90), ate: sp(y, m, d) }
  if (periodo === 'this_month') return { desde: sp(y, m, 1), ate: null }
  if (periodo === 'last_month') return { desde: sp(y, m - 1, 1), ate: sp(y, m, 1) }
  return { desde: sp(y, m, d - 30), ate: sp(y, m, d) }
}

/** Leads sem contagem dupla (a Meta repete o mesmo lead em vários action_type). */
function leadsDe(actions?: { action_type: string; value: string }[]): number {
  if (!Array.isArray(actions)) return 0
  const m: Record<string, number> = {}; for (const a of actions) m[a.action_type] = num(a.value)
  for (const t of ['onsite_conversion.lead_grouped', 'leadgen.other', 'offsite_complete_registration_add_meta_leads', 'lead']) if (m[t] != null) return m[t]
  const v = actions.filter((a) => /lead/i.test(a.action_type)).map((a) => num(a.value))
  return v.length ? Math.max(...v) : 0
}
const acao = (actions: any, tipos: string[]) => {
  if (!Array.isArray(actions)) return 0
  const m: Record<string, number> = {}; for (const a of actions) m[a.action_type] = num(a.value)
  for (const t of tipos) if (m[t] != null) return m[t]
  return 0
}
const primeiro = (arr: any) => (Array.isArray(arr) && arr.length ? num(arr[0]?.value) : 0)
const mediana = (a: number[]) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] }

/** Funil Atenção → Interesse → Ação → Negócio + onde está o gargalo. */
function funil(tr: any, base: { impressions: number; clicks: number; leads: number; spend: number }) {
  const spend = num(tr?.spend) || base.spend
  const impressions = num(tr?.impressions) || base.impressions
  const reach = num(tr?.reach)
  const frequency = num(tr?.frequency) || (reach > 0 ? impressions / reach : 0)
  const cpm = num(tr?.cpm) || (impressions > 0 ? (spend / impressions) * 1000 : 0)
  const linkClicks = num(tr?.inline_link_clicks) || num(tr?.clicks) || base.clicks
  const cpc = linkClicks > 0 ? spend / linkClicks : 0
  const engagement = acao(tr?.actions, ['post_engagement', 'page_engagement'])
  const lpv = acao(tr?.actions, ['landing_page_view'])
  const conversas = acao(tr?.actions, ['onsite_conversion.messaging_conversation_started_7d'])
  const leads = leadsDe(tr?.actions) || base.leads
  const ctr = impressions > 0 ? (linkClicks / impressions) * 100 : 0
  const cpl = leads > 0 ? spend / leads : null
  const br = (v: number, c = 2) => v.toFixed(c).replace('.', ',')
  const diag: { nivel: 'ok' | 'atencao' | 'ruim'; titulo: string; texto: string }[] = []
  if (ctr && ctr < 0.8) diag.push({ nivel: 'ruim', titulo: 'Criativo pouco chamativo', texto: `CTR de link ${br(ctr)}%: muita gente vê e não clica. Teste novos criativos e novas aberturas de vídeo.` })
  else if (ctr && ctr < 1.5) diag.push({ nivel: 'atencao', titulo: 'CTR mediano', texto: `CTR ${br(ctr)}%. Dá para melhorar o gancho do criativo.` })
  if (frequency >= 3.5) diag.push({ nivel: 'ruim', titulo: 'Público saturado', texto: `Frequência ${br(frequency, 1)}: as mesmas pessoas já viram demais. Amplie o público ou renove o criativo.` })
  else if (frequency >= 2.5) diag.push({ nivel: 'atencao', titulo: 'Frequência subindo', texto: `Frequência ${br(frequency, 1)}: de olho no cansaço do anúncio.` })
  if (lpv > 0 && linkClicks > 0 && lpv / linkClicks < 0.5) diag.push({ nivel: 'ruim', titulo: 'Perda entre o clique e a página', texto: `Só ${Math.round((lpv / linkClicks) * 100)}% dos cliques viram visita: página lenta ou link com problema.` })
  const b = lpv > 0 ? lpv : linkClicks
  if (b > 0 && leads > 0 && leads / b < 0.05) diag.push({ nivel: 'atencao', titulo: 'Poucos leads para tanto tráfego', texto: `Conversão em lead baixa (${br((leads / b) * 100, 1)}%): revise a oferta e o formulário.` })
  if (!diag.length) diag.push({ nivel: 'ok', titulo: 'Funil saudável', texto: 'Sem gargalo forte no período. Foque em escalar os criativos que mais trazem leads.' })
  return { atencao: { impressions, reach, frequency, cpm }, interesse: { linkClicks, ctr, cpc, engagement }, acao: { lpv, conversas }, negocio: { leads, cpl }, diagnostico: diag }
}

const filtroCampanha = (campanha: string): Record<string, string> =>
  campanha && campanha !== 'todas' ? { filtering: JSON.stringify([{ field: 'campaign.id', operator: 'IN', value: [campanha] }]) } : {}

/** Leads do CRM no período (+ quem marcou consulta e a etapa atual do funil). */
async function leadsDoCrm(db: SupabaseClient, conexaoId: string, periodo: string, extra: { campanha?: string; ad?: string } = {}) {
  const { desde, ate } = janela(periodo)
  let q = db.from('meta_leads').select('id, contato_id, campanha_id, campanha_nome, ad_id, ad_nome, nome, telefone, email, respostas, created_at, criado_em_meta, recebido_por')
    .eq('conexao_id', conexaoId).neq('recebido_por', 'teste').gte('created_at', desde.toISOString()).limit(5000)
  if (ate) q = q.lt('created_at', ate.toISOString())
  if (extra.campanha && extra.campanha !== 'todas') q = q.eq('campanha_id', extra.campanha)
  if (extra.ad) q = q.eq('ad_id', extra.ad)
  const { data: leads } = await q
  const ids = [...new Set((leads ?? []).map((l: any) => l.contato_id).filter(Boolean))] as string[]
  const comConsulta = new Set<string>(); const contatos: Record<string, any> = {}
  for (let i = 0; i < ids.length; i += 300) {
    const parte = ids.slice(i, i + 300)
    const [{ data: cs }, { data: ct }] = await Promise.all([
      db.from('crm_consultas').select('contato_id').in('contato_id', parte).neq('status', 'cancelada'),
      db.from('crm_contatos').select('id, nome, crianca_nome, cidade, etapa_id').in('id', parte),
    ])
    for (const c of cs ?? []) comConsulta.add(c.contato_id)
    for (const c of ct ?? []) contatos[c.id] = c
  }
  const { data: etapas } = await db.from('crm_etapas').select('id, nome, cor, ordem, tipo')
  const etapa = Object.fromEntries((etapas ?? []).map((e: any) => [e.id, e]))
  return { leads: leads ?? [], comConsulta, contatos, etapa }
}

async function conexaoDe(db: SupabaseClient, id: string) {
  const { data: c } = await db.from('meta_conexoes').select('id, nome, ad_account_id, page_id').eq('id', id).maybeSingle()
  if (!c) throw new ErroMeta('Conta da Meta não encontrada.')
  const { data: s } = await db.from('meta_segredos').select('token').eq('conexao_id', c.id).maybeSingle()
  if (!c.ad_account_id || !s?.token) throw new ErroMeta('Esta conexão ainda não tem a conta de anúncios (act_…) e o token. A administração completa em Configurações › Integrações.')
  return { c, token: s.token as string, act: `act_${String(c.ad_account_id).replace(/^act_/, '')}` }
}

// ------------------------------------------------------------------ GA4 (aba GTM)
const b64url = (b: Uint8Array | string) => btoa(typeof b === 'string' ? b : String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
async function tokenGoogle(email: string, pem: string) {
  const agora = Math.floor(Date.now() / 1000)
  const entrada = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify({ iss: email, scope: 'https://www.googleapis.com/auth/analytics.readonly', aud: 'https://oauth2.googleapis.com/token', iat: agora, exp: agora + 3600 }))}`
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (ch) => ch.charCodeAt(0))
  const chave = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const assinatura = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', chave, new TextEncoder().encode(entrada)))
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${entrada}.${b64url(assinatura)}` }) })
  const d = await r.json().catch(() => ({}))
  if (!r.ok || !d.access_token) throw new Error(`O Google recusou a conta de serviço (${d.error_description || d.error || r.status}).`)
  return d.access_token as string
}
async function relatorioGa4(cfg: { property_id: string; client_email: string; private_key: string }, dias: number) {
  const token = await tokenGoogle(cfg.client_email, cfg.private_key)
  const run = async (body: unknown) => {
    const r = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${cfg.property_id}:runReport`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(d?.error?.status === 'PERMISSION_DENIED' ? 'A conta de serviço não tem acesso a esta propriedade do GA4 (adicione o e-mail dela como Leitor).' : (d?.error?.message ?? `Erro do GA4 (${r.status})`))
    return d as { rows?: { dimensionValues: { value: string }[]; metricValues: { value: string }[] }[] }
  }
  const dateRanges = [{ startDate: `${dias}daysAgo`, endDate: 'today' }]
  const n = (v?: string) => Number(v ?? 0) || 0
  const [porDia, canais, campanhas, paginas] = await Promise.all([
    run({ dateRanges, dimensions: [{ name: 'date' }], metrics: ['activeUsers', 'sessions', 'screenPageViews', 'conversions', 'userEngagementDuration', 'engagedSessions'].map((name) => ({ name })), orderBys: [{ dimension: { dimensionName: 'date' } }], keepEmptyRows: true, limit: 400 }),
    run({ dateRanges, dimensions: [{ name: 'sessionDefaultChannelGroup' }], metrics: [{ name: 'sessions' }, { name: 'conversions' }], orderBys: [{ metric: { metricName: 'sessions' }, desc: true }], limit: 10 }),
    run({ dateRanges, dimensions: [{ name: 'sessionCampaignName' }], metrics: [{ name: 'sessions' }, { name: 'conversions' }], orderBys: [{ metric: { metricName: 'sessions' }, desc: true }], limit: 10 }),
    run({ dateRanges, dimensions: [{ name: 'pagePath' }], metrics: [{ name: 'screenPageViews' }], orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }], limit: 10 }),
  ])
  let usuarios = 0, sessoes = 0, visualizacoes = 0, conversoes = 0, duracao = 0, engajadas = 0
  const serie = (porDia.rows ?? []).map((r) => {
    const d = r.dimensionValues[0]?.value ?? ''
    const v = r.metricValues.map((m) => n(m.value))
    usuarios += v[0]; sessoes += v[1]; visualizacoes += v[2]; conversoes += v[3]; duracao += v[4]; engajadas += v[5]
    return { data: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, usuarios: v[0], sessoes: v[1] }
  }).sort((a, b) => a.data.localeCompare(b.data))
  const lista = (x: typeof canais, vazio: string) => (x.rows ?? []).map((r) => ({ rotulo: r.dimensionValues[0]?.value || vazio, sessoes: n(r.metricValues[0]?.value), conversoes: n(r.metricValues[1]?.value) }))
  return {
    kpis: { usuarios, sessoes, visualizacoes, conversoes, engajamento: sessoes ? engajadas / sessoes : 0, duracao_media: sessoes ? duracao / sessoes : 0 },
    serie,
    canais: lista(canais, '(outros)'),
    campanhas: lista(campanhas, '(sem campanha)').filter((c) => c.rotulo !== '(not set)'),
    paginas: (paginas.rows ?? []).map((r) => ({ caminho: r.dimensionValues[0]?.value ?? '', visualizacoes: n(r.metricValues[0]?.value) })),
  }
}

// ------------------------------------------------------------------ servidor
serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const db = admin()
  const rq: Rq = {}
  try {
    const eu = await quemChama(db, req)
    if (!eu?.crm) return json({ error: 'Faça login com uma conta da equipe.' }, 401)
    if (eu.papel === 'atendente') return json({ error: 'O Meta Ads é da administração e das profissionais.' }, 403)
    const body = await req.json().catch(() => ({}))
    const a = String(body.action ?? '')
    const periodo = String(body.periodo ?? 'last_30d')
    const campanha = String(body.campanha ?? 'todas')

    if (a === 'conexoes') {
      const { data: cs } = await db.from('meta_conexoes').select('id, nome, ad_account_id, status, ultimo_erro').order('created_at')
      const { data: ss } = await db.from('meta_segredos').select('conexao_id, token')
      const com = new Set((ss ?? []).filter((s: any) => s.token).map((s: any) => s.conexao_id))
      return json({ conexoes: (cs ?? []).map((c: any) => ({ ...c, tem_token: com.has(c.id) })) })
    }

    // ---------------------------------------------- GA4
    if (a === 'ga4') {
      const { data: k } = await db.from('crm_chaves').select('valor').eq('nome', 'ga4').maybeSingle()
      if (!k?.valor) return json({ configurado: false })
      const dias = [7, 14, 30, 90].includes(Number(body.dias)) ? Number(body.dias) : 30
      let cfg: any; try { cfg = JSON.parse(k.valor) } catch { return json({ configurado: true, error: 'Configuração do GA4 inválida: salve de novo.' }) }
      const { data: c } = await db.from('meta_api_cache').select('payload, buscado_em').eq('chave', `ga4:${dias}`).maybeSingle()
      if (c && Date.now() - new Date(c.buscado_em).getTime() < 30 * 60_000) return json({ configurado: true, relatorio: c.payload, propriedade: cfg.property_id })
      try {
        const relatorio = await relatorioGa4(cfg, dias)
        await db.from('meta_api_cache').upsert({ chave: `ga4:${dias}`, payload: relatorio, buscado_em: new Date().toISOString() })
        return json({ configurado: true, relatorio, propriedade: cfg.property_id })
      } catch (e) {
        if (c) return json({ configurado: true, relatorio: c.payload, propriedade: cfg.property_id, warning: 'O Google não respondeu agora; mostrando os dados salvos.' })
        return json({ configurado: true, propriedade: cfg.property_id, error: e instanceof Error ? e.message : String(e) })
      }
    }

    // ---------------------------------------------- campanhas (aba Campanhas e lista do filtro)
    if (a === 'campanhas') {
      const { c, token, act } = await conexaoDe(db, String(body.conexao_id ?? ''))
      const [lista, ins] = await Promise.all([
        lerCache(db, rq, 15, c.id, `${act}/campaigns`, { fields: 'id,name,status,effective_status,objective,daily_budget,lifetime_budget', limit: '300' }, token),
        lerCache(db, rq, 15, c.id, `${act}/insights`, { level: 'campaign', ...datas(periodo), fields: 'campaign_id,spend,impressions,reach,clicks,ctr,cpc,cpm,frequency,actions', limit: '300' }, token),
      ])
      const porId: Record<string, any> = {}; for (const r of ins.data ?? []) porId[r.campaign_id] = r
      const crmL = await leadsDoCrm(db, c.id, periodo)
      const crmPor: Record<string, { leads: number; consultas: number }> = {}
      for (const l of crmL.leads as any[]) { if (!l.campanha_id) continue; const x = (crmPor[l.campanha_id] ??= { leads: 0, consultas: 0 }); x.leads++; if (l.contato_id && crmL.comConsulta.has(l.contato_id)) x.consultas++ }
      const campanhas = (lista.data ?? []).map((k: any) => {
        const m = porId[k.id]; const spend = num(m?.spend); const leads = leadsDe(m?.actions)
        return {
          id: k.id, nome: k.name ?? '', status: k.effective_status ?? k.status ?? '', objetivo: k.objective ?? null,
          orcamento_dia: k.daily_budget ? num(k.daily_budget) / 100 : null,
          spend, impressions: num(m?.impressions), reach: num(m?.reach), clicks: num(m?.clicks), ctr: num(m?.ctr), cpc: num(m?.cpc), cpm: num(m?.cpm), frequency: num(m?.frequency),
          leads, cpl: leads > 0 ? spend / leads : null,
          leads_crm: crmPor[k.id]?.leads ?? 0, consultas: crmPor[k.id]?.consultas ?? 0,
        }
      }).sort((x: any, y: any) => y.spend - x.spend || x.nome.localeCompare(y.nome))
      return json({ campanhas, warning: rq.aviso })
    }

    // ---------------------------------------------- visão geral
    if (a === 'visao') {
      const { c, token, act } = await conexaoDe(db, String(body.conexao_id ?? ''))
      const fc = filtroCampanha(campanha)
      const [dia, tot] = await Promise.all([
        lerCache(db, rq, 15, c.id, `${act}/insights`, { level: 'account', ...datas(periodo), time_increment: '1', fields: 'spend,impressions,clicks,reach,actions', limit: '500', ...fc }, token),
        lerCache(db, rq, 15, c.id, `${act}/insights`, { level: 'account', ...datas(periodo), fields: 'spend,impressions,reach,frequency,clicks,cpm,inline_link_clicks,actions', limit: '1', ...fc }, token),
      ])
      const serie = (dia.data ?? []).map((r: any) => ({ data: r.date_start, spend: num(r.spend), impressions: num(r.impressions), clicks: num(r.clicks), leads: leadsDe(r.actions) }))
      const t = serie.reduce((s: any, x: any) => ({ spend: s.spend + x.spend, impressions: s.impressions + x.impressions, clicks: s.clicks + x.clicks, leads: s.leads + x.leads }), { spend: 0, impressions: 0, clicks: 0, leads: 0 })
      const totais = { ...t, cpl: t.leads > 0 ? t.spend / t.leads : null, ctr: t.impressions > 0 ? (t.clicks / t.impressions) * 100 : 0, cpc: t.clicks > 0 ? t.spend / t.clicks : null }
      // resultado real: o que os leads viraram no CRM
      const crmL = await leadsDoCrm(db, c.id, periodo, { campanha })
      const porCamp: Record<string, any> = {}, porAd: Record<string, any> = {}
      for (const l of crmL.leads as any[]) {
        const conv = l.contato_id && crmL.comConsulta.has(l.contato_id) ? 1 : 0
        if (l.campanha_id) { const x = (porCamp[l.campanha_id] ??= { id: l.campanha_id, nome: l.campanha_nome ?? l.campanha_id, leads: 0, consultas: 0 }); x.leads++; x.consultas += conv }
        if (l.ad_id) { const x = (porAd[l.ad_id] ??= { id: l.ad_id, nome: l.ad_nome ?? l.ad_id, leads: 0, consultas: 0 }); x.leads++; x.consultas += conv }
      }
      let gastoCamp: Record<string, number> = {}, gastoAd: Record<string, number> = {}
      try {
        const [ic, ia] = await Promise.all([
          lerCache(db, rq, 15, c.id, `${act}/insights`, { level: 'campaign', ...datas(periodo), fields: 'campaign_id,spend', limit: '300', ...fc }, token),
          lerCache(db, rq, 15, c.id, `${act}/insights`, { level: 'ad', ...datas(periodo), fields: 'ad_id,spend', limit: '500', ...fc }, token),
        ])
        gastoCamp = Object.fromEntries((ic.data ?? []).map((r: any) => [r.campaign_id, num(r.spend)]))
        gastoAd = Object.fromEntries((ia.data ?? []).map((r: any) => [r.ad_id, num(r.spend)]))
      } catch { /* sem gasto por linha: a tabela mostra só leads e consultas */ }
      const linha = (x: any, g: Record<string, number>) => ({ ...x, spend: g[x.id] ?? 0, custo_consulta: x.consultas > 0 && g[x.id] ? g[x.id] / x.consultas : null, taxa: x.leads > 0 ? (x.consultas / x.leads) * 100 : 0 })
      const ordem = (p: any, q: any) => q.consultas - p.consultas || q.leads - p.leads
      const consultas = (crmL.leads as any[]).filter((l) => l.contato_id && crmL.comConsulta.has(l.contato_id)).length
      const resultado = {
        leads: crmL.leads.length, consultas, spend: t.spend,
        custo_consulta: consultas > 0 ? t.spend / consultas : null, taxa: crmL.leads.length > 0 ? (consultas / crmL.leads.length) * 100 : 0,
        campanhas: Object.values(porCamp).map((x) => linha(x, gastoCamp)).sort(ordem),
        anuncios: Object.values(porAd).map((x) => linha(x, gastoAd)).sort(ordem),
      }
      return json({ totais, serie, funil: funil(tot.data?.[0], t), resultado, warning: rq.aviso })
    }

    // ---------------------------------------------- criativos
    if (a === 'criativos') {
      const { c, token, act } = await conexaoDe(db, String(body.conexao_id ?? ''))
      const fc = filtroCampanha(campanha)
      const chave = `${c.id}:criativos:${periodo}:${campanha}`
      const { data: guardado } = await db.from('meta_api_cache').select('payload, buscado_em').eq('chave', chave).maybeSingle()
      let anuncios: any[]
      if (guardado && !body.forcar && Date.now() - new Date(guardado.buscado_em).getTime() < 15 * 60_000) anuncios = guardado.payload.anuncios
      else {
        try {
          const vf = 'ad_id,ad_name,reach,frequency,impressions,clicks,ctr,spend,inline_link_clicks,actions,video_play_actions,video_thruplay_watched_actions,video_avg_time_watched_actions,video_p25_watched_actions,video_p50_watched_actions,video_p75_watched_actions,video_p95_watched_actions,video_p100_watched_actions'
          const [ins, ads] = await Promise.all([
            todas(`${act}/insights`, { level: 'ad', ...datas(periodo), fields: vf, limit: '200', ...fc }, token),
            todas(`${act}/ads`, { fields: 'id,name,effective_status,created_time,campaign_id,creative{thumbnail_url,image_url,video_id,object_type,object_story_spec}', limit: '200', ...fc }, token),
          ])
          const adMap: Record<string, any> = Object.fromEntries(ads.map((x: any) => [x.id, x]))
          const imagem = (cr: any) => { const s = cr?.object_story_spec ?? {}; return cr?.image_url ?? s.link_data?.picture ?? s.photo_data?.url ?? s.video_data?.image_url ?? cr?.thumbnail_url ?? null }
          const brutos = ins.filter((m: any) => num(m.impressions) > 0).map((m: any) => {
            const ad = adMap[m.ad_id] ?? {}; const cr = ad.creative ?? {}
            const spend = num(m.spend), leads = leadsDe(m.actions), freq = num(m.frequency), impressions = num(m.impressions)
            const plays = acao(m.actions, ['video_view']) || primeiro(m.video_play_actions)
            const p25 = primeiro(m.video_p25_watched_actions), p50 = primeiro(m.video_p50_watched_actions), p75 = primeiro(m.video_p75_watched_actions), p95 = primeiro(m.video_p95_watched_actions), p100 = primeiro(m.video_p100_watched_actions)
            const ehVideo = adMap[m.ad_id] ? !!(cr.object_story_spec?.video_data?.video_id ?? cr.video_id) || cr.object_type === 'VIDEO' : plays > 0
            const base = plays || p25 || 1
            const r = (v: number) => Math.max(0, Math.min(100, Math.round((v / base) * 100)))
            return {
              ad_id: m.ad_id, nome: m.ad_name ?? ad.name ?? null, status: ad.effective_status ?? '', campanha_id: ad.campaign_id ?? null,
              imagem: imagem(cr), miniatura: cr.thumbnail_url ?? imagem(cr),
              reach: num(m.reach), impressions, clicks: num(m.clicks), ctr: num(m.ctr), frequency: freq, spend, leads, cpl: leads > 0 ? spend / leads : null,
              cansaco: freq >= 3.5 ? 'alto' : freq >= 2.5 ? 'medio' : 'baixo', video: ehVideo ? {
                plays, thruplay: primeiro(m.video_thruplay_watched_actions), tempo_medio: primeiro(m.video_avg_time_watched_actions),
                gancho: impressions > 0 ? (plays / impressions) * 100 : 0, retencao_fim: plays > 0 ? (p100 / plays) * 100 : 0,
                curva: [{ rot: 'Início', pct: 100 }, { rot: '25%', pct: r(p25) }, { rot: '50%', pct: r(p50) }, { rot: '75%', pct: r(p75) }, { rot: '95%', pct: r(p95) }, { rot: 'Fim', pct: r(p100) }],
              } : null,
            }
          })
          // nota 0–100 relativa à conta: CTR e CPL contra a mediana + gancho (vídeo) − cansaço
          const mCpl = mediana(brutos.filter((x: any) => x.cpl != null).map((x: any) => x.cpl)), mCtr = mediana(brutos.map((x: any) => x.ctr).filter((v: number) => v > 0))
          anuncios = brutos.map((x: any) => {
            const sCtr = mCtr > 0 ? Math.min(2, x.ctr / mCtr) * 50 : x.ctr >= 1 ? 70 : 40
            const sCpl = x.cpl != null && mCpl > 0 ? Math.min(2, mCpl / x.cpl) * 50 : x.leads === 0 && x.spend >= (mCpl || 20) ? 10 : 45
            let nota = 0.5 * sCtr + 0.5 * sCpl
            if (x.video) nota = 0.7 * nota + 0.3 * Math.min(1, x.video.gancho / 25) * 100
            if (x.frequency >= 3.5) nota *= 0.85; else if (x.frequency >= 2.5) nota *= 0.93
            nota = Math.max(0, Math.min(100, Math.round(nota)))
            return { ...x, nota, veredito: x.frequency >= 3.5 ? 'renovar' : nota >= 70 ? 'escalar' : nota >= 45 ? 'manter' : 'ajustar' }
          }).sort((p: any, q: any) => q.nota - p.nota || q.leads - p.leads)
          // no ar e sem veiculação ainda (campanha nova aparece aqui também)
          const comVeic = new Set(anuncios.map((x: any) => x.ad_id))
          const NO_AR = new Set(['ACTIVE', 'PENDING_REVIEW', 'IN_PROCESS', 'PREAPPROVED', 'WITH_ISSUES'])
          if (periodo !== 'last_month') for (const ad of ads) if (!comVeic.has(ad.id) && NO_AR.has(ad.effective_status)) anuncios.push({
            ad_id: ad.id, nome: ad.name, status: ad.effective_status, campanha_id: ad.campaign_id ?? null, imagem: imagem(ad.creative), miniatura: ad.creative?.thumbnail_url ?? imagem(ad.creative),
            reach: 0, impressions: 0, clicks: 0, ctr: 0, frequency: 0, spend: 0, leads: 0, cpl: null, cansaco: 'baixo', video: null, nota: 0, veredito: 'aguardando', pendente: true,
          })
          await db.from('meta_api_cache').upsert({ chave, payload: { anuncios }, buscado_em: new Date().toISOString() })
        } catch (e) {
          if (!guardado) throw e
          anuncios = guardado.payload.anuncios
          rq.aviso = `${e instanceof ErroMeta && e.limite ? LIMITE : 'A Meta não respondeu agora.'} Mostrando os dados salvos às ${new Date(guardado.buscado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}.`
        }
      }
      // o que os leads de cada anúncio viraram no funil do CRM
      const crmL = await leadsDoCrm(db, c.id, periodo, { campanha })
      const porAd: Record<string, { leads: number; consultas: number; etapas: Record<string, number> }> = {}
      const etapasVistas: Record<string, { id: string; nome: string; cor: string | null; posicao: number }> = {}
      for (const l of crmL.leads as any[]) {
        if (!l.ad_id) continue
        const x = (porAd[l.ad_id] ??= { leads: 0, consultas: 0, etapas: {} }); x.leads++
        if (l.contato_id && crmL.comConsulta.has(l.contato_id)) x.consultas++
        const et = l.contato_id ? crmL.etapa[crmL.contatos[l.contato_id]?.etapa_id] : null
        const k = et?.id ?? 'sem'
        etapasVistas[k] ??= et ? { id: et.id, nome: et.nome, cor: et.cor, posicao: et.ordem } : { id: 'sem', nome: 'Sem contato', cor: null, posicao: 999 }
        x.etapas[k] = (x.etapas[k] ?? 0) + 1
      }
      return json({ anuncios, crm: porAd, etapas: Object.values(etapasVistas).sort((p, q) => p.posicao - q.posicao), warning: rq.aviso })
    }

    if (a === 'previa') {
      const { c, token } = await conexaoDe(db, String(body.conexao_id ?? ''))
      const adId = String(body.ad_id ?? '').replace(/\D/g, '')
      if (!adId) return json({ src: null })
      for (const f of ['MOBILE_FEED_STANDARD', 'INSTAGRAM_STANDARD', 'INSTAGRAM_STORY', 'DESKTOP_FEED_STANDARD']) {
        try {
          const r = await lerCache(db, rq, 24 * 60, c.id, `${adId}/previews`, { ad_format: f }, token)
          const m = /src="([^"]+)"/.exec(String(r?.data?.[0]?.body ?? ''))
          if (m) return json({ src: m[1].replace(/&amp;/g, '&') })
        } catch (e) { if (e instanceof ErroMeta && e.limite) return json({ src: null, nota: `${LIMITE} Tente de novo em alguns minutos.` }) }
      }
      return json({ src: null })
    }

    if (a === 'leads_anuncio') {
      const { c } = await conexaoDe(db, String(body.conexao_id ?? ''))
      const crmL = await leadsDoCrm(db, c.id, periodo, { campanha, ad: String(body.ad_id ?? '') })
      const leads = (crmL.leads as any[]).map((l) => {
        const ct = l.contato_id ? crmL.contatos[l.contato_id] : null
        const et = ct ? crmL.etapa[ct.etapa_id] : null
        return {
          id: l.id, contato_id: l.contato_id, nome: l.nome ?? ct?.nome ?? 'Lead', crianca: ct?.crianca_nome ?? null, cidade: ct?.cidade ?? null,
          telefone: l.telefone, respostas: l.respostas ?? [], etapa: et?.nome ?? 'Sem contato', etapa_cor: et?.cor ?? null,
          consulta: !!(l.contato_id && crmL.comConsulta.has(l.contato_id)), em: l.criado_em_meta ?? l.created_at,
        }
      }).sort((p, q) => String(q.em).localeCompare(String(p.em)))
      return json({ leads })
    }

    if (a === 'publicos') {
      const { c, token, act } = await conexaoDe(db, String(body.conexao_id ?? ''))
      const fc = filtroCampanha(campanha)
      const quebra = (b: string) => lerCache(db, rq, 60, c.id, `${act}/insights`, { level: 'account', ...datas(periodo), breakdowns: b, fields: 'spend,impressions,reach,clicks,actions', limit: '500', ...fc }, token).then((r) => r.data ?? [])
      const [ag, pf, rg] = await Promise.all([quebra('age,gender'), quebra('publisher_platform'), quebra('region').catch(() => [])])
      const genero = (g: string) => (g === 'male' ? 'Homens' : g === 'female' ? 'Mulheres' : 'Outros')
      const linha = (r: any) => { const spend = num(r.spend), leads = leadsDe(r.actions); return { leads, spend, reach: num(r.reach), impressions: num(r.impressions), clicks: num(r.clicks), cpl: leads > 0 ? spend / leads : null } }
      return json({
        idade_genero: ag.map((r: any) => ({ idade: r.age, genero: genero(r.gender), ...linha(r) })),
        plataforma: pf.map((r: any) => ({ plataforma: r.publisher_platform ?? '?', ...linha(r) })).sort((p: any, q: any) => q.reach - p.reach),
        regiao: rg.map((r: any) => ({ regiao: r.region ?? '?', ...linha(r) })).sort((p: any, q: any) => q.leads - p.leads || q.reach - p.reach).slice(0, 12),
        warning: rq.aviso,
      })
    }

    if (a === 'horarios') {
      const { c, token, act } = await conexaoDe(db, String(body.conexao_id ?? ''))
      const fc = filtroCampanha(campanha)
      const [hr, dd] = await Promise.all([
        lerCache(db, rq, 6 * 60, c.id, `${act}/insights`, { level: 'account', ...datas(periodo), breakdowns: 'hourly_stats_aggregated_by_audience_time_zone', fields: 'impressions,clicks,actions', limit: '1000', ...fc }, token),
        lerCache(db, rq, 6 * 60, c.id, `${act}/insights`, { level: 'account', ...datas(periodo), time_increment: '1', fields: 'impressions,clicks,actions', limit: '500', ...fc }, token),
      ])
      const H = Array.from({ length: 24 }, (_, h) => ({ hora: h, impressions: 0, clicks: 0, leads: 0 }))
      for (const r of hr.data ?? []) { const h = parseInt(String(r.hourly_stats_aggregated_by_audience_time_zone ?? '').slice(0, 2), 10); if (h >= 0 && h <= 23) { H[h].impressions += num(r.impressions); H[h].clicks += num(r.clicks); H[h].leads += leadsDe(r.actions) } }
      const W = Array.from({ length: 7 }, (_, d) => ({ dia: d, impressions: 0, clicks: 0, leads: 0 }))
      for (const r of dd.data ?? []) { const d = new Date(`${r.date_start}T12:00:00`).getDay(); W[d].impressions += num(r.impressions); W[d].clicks += num(r.clicks); W[d].leads += leadsDe(r.actions) }
      const ctr = (x: any) => ({ ...x, ctr: x.impressions > 0 ? (x.clicks / x.impressions) * 100 : 0 })
      return json({ porHora: H.map(ctr), porDia: W.map(ctr), warning: rq.aviso })
    }

    if (a === 'analise') {
      const { c, token, act } = await conexaoDe(db, String(body.conexao_id ?? ''))
      const fc = filtroCampanha(campanha)
      // mesmas consultas das outras abas (aproveita o cache); o que falhar fica de fora, sem derrubar a análise
      const ok = (r: PromiseSettledResult<any>) => (r.status === 'fulfilled' ? r.value?.data ?? [] : [])
      const crCache = await db.from('meta_api_cache').select('payload').eq('chave', `${c.id}:criativos:${periodo}:${campanha}`).maybeSingle()
      const [rLista, rIns, rAd, rAg, rPf] = await Promise.allSettled([
        lerCache(db, rq, 15, c.id, `${act}/campaigns`, { fields: 'id,name,status,effective_status,objective,daily_budget,lifetime_budget', limit: '300' }, token),
        lerCache(db, rq, 15, c.id, `${act}/insights`, { level: 'campaign', ...datas(periodo), fields: 'campaign_id,spend,impressions,reach,clicks,ctr,cpc,cpm,frequency,actions', limit: '300' }, token),
        crCache.data ? Promise.resolve(null) : lerCache(db, rq, 15, c.id, `${act}/insights`, { level: 'ad', ...datas(periodo), fields: 'ad_name,spend,ctr,frequency,reach,actions', limit: '200', ...fc }, token),
        lerCache(db, rq, 60, c.id, `${act}/insights`, { level: 'account', ...datas(periodo), breakdowns: 'age,gender', fields: 'spend,impressions,reach,clicks,actions', limit: '500', ...fc }, token),
        lerCache(db, rq, 60, c.id, `${act}/insights`, { level: 'account', ...datas(periodo), breakdowns: 'publisher_platform', fields: 'spend,impressions,reach,clicks,actions', limit: '500', ...fc }, token),
      ])
      const nomes = Object.fromEntries(ok(rLista).map((k: any) => [k.id, k.name]))
      const cps = { data: ok(rIns).filter((r: any) => campanha === 'todas' || r.campaign_id === campanha).map((r: any) => ({ ...r, campaign_name: nomes[r.campaign_id] ?? r.campaign_id })) }
      const adIns = { data: crCache.data ? (crCache.data.payload?.anuncios ?? []).filter((x: any) => !x.pendente).map((x: any) => ({ ad_name: x.nome, spend: x.spend, ctr: x.ctr, frequency: x.frequency, reach: x.reach, actions: [{ action_type: 'lead', value: String(x.leads) }] })) : ok(rAd) }
      const ag = { data: ok(rAg) }, pf = { data: ok(rPf) }
      if (!cps.data.length && !adIns.data.length && !ag.data.length) {
        const erro = [rLista, rIns, rAg].find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined
        throw erro?.reason ?? new ErroMeta('Sem dados da Meta no período para analisar.')
      }
      const crmL = await leadsDoCrm(db, c.id, periodo, { campanha })
      const crmPor: Record<string, { l: number; c: number }> = {}
      for (const l of crmL.leads as any[]) if (l.campanha_id) { const x = (crmPor[l.campanha_id] ??= { l: 0, c: 0 }); x.l++; if (l.contato_id && crmL.comConsulta.has(l.contato_id)) x.c++ }
      const brl = (v: number) => `R$${v.toFixed(2)}`
      const g = (x: string) => (x === 'male' ? 'H' : x === 'female' ? 'M' : '?')
      const linhasC = (cps.data ?? []).map((r: any) => { const l = leadsDe(r.actions); const s = num(r.spend); return `- ${r.campaign_name}: gasto ${brl(s)}, leads ${l}, CPL ${l ? brl(s / l) : '—'}, CTR ${num(r.ctr).toFixed(2)}%, leads no CRM ${crmPor[r.campaign_id]?.l ?? 0}, consultas marcadas ${crmPor[r.campaign_id]?.c ?? 0}` })
      const linhasA = (adIns.data ?? []).map((r: any) => ({ n: r.ad_name, l: leadsDe(r.actions), s: num(r.spend), ctr: num(r.ctr), f: num(r.frequency) })).filter((x: any) => x.s > 0).sort((p: any, q: any) => q.l - p.l).slice(0, 12)
        .map((x: any) => `- "${x.n}": leads ${x.l}, CPL ${x.l ? brl(x.s / x.l) : '—'}, CTR ${x.ctr.toFixed(2)}%, frequência ${x.f.toFixed(1)}${x.f >= 3 ? ' (CANSAÇO)' : ''}`)
      const linhasG = (ag.data ?? []).map((r: any) => `- ${r.age}/${g(r.gender)}: leads ${leadsDe(r.actions)}, gasto ${brl(num(r.spend))}`)
      const linhasP = (pf.data ?? []).map((r: any) => `- ${r.publisher_platform}: leads ${leadsDe(r.actions)}, alcance ${Math.round(num(r.reach))}, gasto ${brl(num(r.spend))}`)
      const nomeCamp = campanha !== 'todas' ? (cps.data?.[0]?.campaign_name ?? campanha) : null
      const prompt = `Período: ${periodo}.${nomeCamp ? ` FOCO SÓ na campanha "${nomeCamp}".` : ''} Conta de anúncios (Meta Ads) da Sabrine Zambiazi, nutricionista infantil (seletividade alimentar, introdução alimentar, alimentação saudável). Os anúncios captam famílias (mães e pais) por formulário e WhatsApp; o objetivo final é a família marcar a primeira consulta.\n\n## Campanhas\n${linhasC.join('\n') || '—'}\n\n## Anúncios (mais leads primeiro)\n${linhasA.join('\n') || '—'}\n\n## Idade/gênero\n${linhasG.join('\n') || '—'}\n\n## Plataforma\n${linhasP.join('\n') || '—'}\n\nResponda em Markdown, português do Brasil, objetivo e prático, com estas seções:\n### Resumo\n(2 a 3 linhas)\n### Escalar\n(o que merece mais verba: cite nomes e os números)\n### Pausar ou ajustar\n(o que está caro ou cansado)\n### Público\n(onde converte melhor e mais barato)\n### Ações da semana\n(3 a 5 itens)\nNão invente números: use só os fornecidos.`
      const r = await chamarIa(db, 'Você é um analista de tráfego pago brasileiro, experiente em clínicas e saúde. Analise as métricas e responda em português do Brasil, com clareza e sem inventar números.', [{ papel: 'user', texto: prompt }], { max: 1800, temp: 0.4 })
      await registrarUso(db, r, 'analise_anuncios', eu.id)
      const { data: salvo } = await db.from('meta_analises').insert({ conexao_id: c.id, periodo, campanha_id: campanha !== 'todas' ? campanha : null, campanha_nome: nomeCamp, texto: r.texto, autor: eu.nome, criado_por: eu.id }).select('*').single()
      return json({ texto: r.texto, analise: salvo, warning: rq.aviso })
    }

    if (!eu.admin) return json({ error: 'Só a administração altera campanhas e configura o GA4.' }, 403)

    if (a === 'status_campanha') {
      const { c, token } = await conexaoDe(db, String(body.conexao_id ?? ''))
      const status = String(body.status ?? '').toUpperCase()
      if (status !== 'ACTIVE' && status !== 'PAUSED') return json({ error: 'Situação inválida.' }, 400)
      const id = String(body.campanha_id ?? '').replace(/\D/g, '')
      const r = await fetch(`${GRAPH}/${id}`, { method: 'POST', body: new URLSearchParams({ status, access_token: token }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || d?.error) return json({ error: Number(d?.error?.code) === 200 || Number(d?.error?.code) === 10 ? 'O token não tem a permissão ads_management para pausar ou ativar.' : 'A Meta recusou a mudança.' }, 400)
      await db.from('meta_api_cache').delete().like('chave', `${c.id}:%`)
      return json({ ok: true, status })
    }

    if (a === 'ga4_salvar') {
      const propriedade = String(body.property_id ?? '').replace(/\D/g, '')
      if (!propriedade) return json({ error: 'Informe o ID da propriedade do GA4 (só números).' }, 400)
      let sa: any = null
      if (String(body.json ?? '').trim()) { try { sa = JSON.parse(String(body.json)) } catch { return json({ error: 'O JSON da conta de serviço não é válido.' }, 400) } }
      if (!sa) { const { data: k } = await db.from('crm_chaves').select('valor').eq('nome', 'ga4').maybeSingle(); try { sa = k?.valor ? JSON.parse(k.valor) : null } catch { sa = null } }
      if (!sa?.client_email || !sa?.private_key) return json({ error: 'Cole o JSON da conta de serviço do Google (tem client_email e private_key).' }, 400)
      const cfg = { property_id: propriedade, client_email: sa.client_email, private_key: sa.private_key }
      let ok = true, msg = 'Conectado ao GA4.'
      try { await relatorioGa4(cfg, 7) } catch (e) { ok = false; msg = e instanceof Error ? e.message : String(e) }
      await db.from('crm_chaves').upsert({ nome: 'ga4', valor: JSON.stringify(cfg), testada_em: new Date().toISOString(), teste_ok: ok, teste_msg: msg, updated_at: new Date().toISOString() })
      await db.from('meta_api_cache').delete().like('chave', 'ga4:%')
      return json({ ok, msg, email: cfg.client_email })
    }
    if (a === 'ga4_apagar') {
      await db.from('crm_chaves').delete().eq('nome', 'ga4')
      await db.from('meta_api_cache').delete().like('chave', 'ga4:%')
      return json({ ok: true })
    }

    return json({ error: 'Ação desconhecida.' }, 400)
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e), warning: rq.aviso })
  }
})
