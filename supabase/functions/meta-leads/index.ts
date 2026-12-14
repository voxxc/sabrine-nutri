import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { admin, corsHeaders, json, quemChama, URL_PUBLICA } from '../_shared/wa.ts'
import { CAMPOS_LEAD, graph, processarLead, tokenDaPagina } from '../_shared/meta.ts'

// Lead Ads da Meta: configurar a conexão (admin) e sincronizar (equipe).
//  info         URL do webhook para colar no app da Meta
//  salvar       {conexao_id?, nome, app_id, page_id, app_secret?, token?, funil_id?, etapa_id?, responsavel_id?, criar_tarefa?}
//  testar       {conexao_id}   confere o token, acha a Página e assina o app no campo "leadgen"
//  sincronizar  {conexao_id, dias?}   busca os leads dos formulários da Página (padrão: 30 dias)
//  apagar       {conexao_id}
// Permissões do token (usuário do sistema): leads_retrieval, pages_show_list, pages_read_engagement,
// pages_manage_metadata, pages_manage_ads, ads_read, business_management.

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const db = admin()
  try {
    const eu = await quemChama(db, req)
    if (!eu?.crm) return json({ error: 'Faça login com uma conta da equipe.' }, 401)
    const body = await req.json().catch(() => ({}))
    const acao = String(body.action ?? '')

    if (acao === 'info') return json({ webhook: `${URL_PUBLICA}/functions/v1/meta-leads-webhook` })

    const conexaoPorId = async () => {
      const { data } = await db.from('meta_conexoes').select('*').eq('id', String(body.conexao_id ?? '')).maybeSingle()
      if (!data) throw new Error('Conexão não encontrada.')
      return data
    }

    if (acao === 'sincronizar') {
      const c = await conexaoPorId()
      const { data: seg } = await db.from('meta_segredos').select('token').eq('conexao_id', c.id).maybeSingle()
      if (!seg?.token) return json({ error: 'Falta o token da Meta nesta conexão.' }, 400)
      const dias = Math.min(Math.max(Number(body.dias ?? 30), 1), 90)
      const desde = Math.floor((Date.now() - dias * 86_400_000) / 1000)
      const { token } = await tokenDaPagina(c.page_id, seg.token)
      let novos = 0, vistos = 0, formularios = 0
      let url: string | null = `${c.page_id}/leadgen_forms?fields=id,name,status&limit=100`
      while (url) {
        const f: any = await graph(url, token)
        for (const form of f.data ?? []) {
          formularios++
          let urlL: string | null = `${form.id}/leads?fields=${CAMPOS_LEAD}&limit=100&filtering=${encodeURIComponent(JSON.stringify([{ field: 'time_created', operator: 'GREATER_THAN', value: desde }]))}`
          while (urlL) {
            const l: any = await graph(urlL, token)
            for (const lead of l.data ?? []) {
              vistos++
              const r = await processarLead(db, c, lead, 'sincronizacao', form.name)
              if (r.novo) novos++
            }
            urlL = l.paging?.next ? l.paging.next.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+\//, '').replace(/[?&]access_token=[^&]+/, '') : null
          }
        }
        url = f.paging?.next ? f.paging.next.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+\//, '').replace(/[?&]access_token=[^&]+/, '') : null
      }
      await db.from('meta_conexoes').update({ ultima_sincronizacao: new Date().toISOString(), status: 'conectado', ultimo_erro: null }).eq('id', c.id)
      return json({ formularios, vistos, novos })
    }

    // relatório do Meta Ads (conta de anúncios da conexão)
    if (acao === 'ads_resumo') {
      const c = await conexaoPorId()
      if (!c.ad_account_id) return json({ error: 'Informe a conta de anúncios (act_…) na conexão da Meta.' }, 400)
      const { data: seg } = await db.from('meta_segredos').select('token').eq('conexao_id', c.id).maybeSingle()
      if (!seg?.token) return json({ error: 'Falta o token da Meta nesta conexão.' }, 400)
      const periodo = ['last_7d', 'last_30d', 'this_month', 'last_month', 'last_90d'].includes(String(body.periodo)) ? String(body.periodo) : 'last_30d'
      // período exato (Dashboard): {desde, ate} em AAAA-MM-DD
      const ok = (d: unknown) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
      const faixa = ok(body.desde) && ok(body.ate)
        ? `time_range=${encodeURIComponent(JSON.stringify({ since: body.desde, until: body.ate }))}`
        : `date_preset=${periodo}`
      const campos = 'campaign_id,campaign_name,spend,impressions,reach,clicks,ctr,cpc,actions'
      const [porCampanha, campanhas] = await Promise.all([
        graph(`act_${c.ad_account_id}/insights?level=campaign&fields=${campos}&${faixa}&limit=200`, seg.token),
        graph(`act_${c.ad_account_id}/campaigns?fields=id,name,status,objective&limit=200`, seg.token),
      ])
      const leadsMeta = (a: any[] = []) => Number(a.find((x: any) => x.action_type === 'lead' || x.action_type === 'onsite_conversion.lead_grouped')?.value ?? 0)
      const dias = { last_7d: 7, last_30d: 30, this_month: new Date().getDate(), last_month: 31, last_90d: 90 }[periodo] ?? 30
      const { data: crmLeads } = await db.from('meta_leads').select('campanha_id, contato_id').gte('created_at', new Date(Date.now() - dias * 86_400_000).toISOString())
      const status = Object.fromEntries((campanhas.data ?? []).map((x: any) => [x.id, x.status]))
      const linhas = (porCampanha.data ?? []).map((x: any) => ({
        id: x.campaign_id, nome: x.campaign_name, status: status[x.campaign_id] ?? null,
        gasto: Number(x.spend ?? 0), impressoes: Number(x.impressions ?? 0), alcance: Number(x.reach ?? 0), cliques: Number(x.clicks ?? 0),
        leads_meta: leadsMeta(x.actions), leads_crm: (crmLeads ?? []).filter((l: any) => l.campanha_id === x.campaign_id).length,
      }))
      return json({ periodo, campanhas: linhas })
    }

    if (!eu.admin) return json({ error: 'Só a administração configura os anúncios.' }, 403)

    if (acao === 'salvar') {
      const campos = {
        nome: String(body.nome ?? '').trim().slice(0, 60) || 'Anúncios da Meta',
        app_id: String(body.app_id ?? '').trim() || null,
        page_id: String(body.page_id ?? '').trim(),
        funil_id: body.funil_id || null,
        etapa_id: body.etapa_id || null,
        responsavel_id: body.responsavel_id || null,
        criar_tarefa: body.criar_tarefa !== false,
        ad_account_id: String(body.ad_account_id ?? '').trim().replace(/^act_/, '') || null,
      }
      if (!/^\d{5,}$/.test(campos.page_id)) return json({ error: 'Informe o ID da Página (só números).' }, 400)
      let c
      if (body.conexao_id) {
        const atual = await conexaoPorId()
        const { data, error } = await db.from('meta_conexoes').update(campos).eq('id', atual.id).select('*').single()
        if (error) throw new Error(error.code === '23505' ? 'Essa Página já está em outra conexão.' : error.message)
        c = data
      } else {
        const { data, error } = await db.from('meta_conexoes').insert(campos).select('*').single()
        if (error) throw new Error(error.code === '23505' ? 'Essa Página já está em outra conexão.' : error.message)
        c = data
      }
      const seg: Record<string, string> = {}
      if (String(body.app_secret ?? '').trim()) seg.app_secret = String(body.app_secret).trim()
      if (String(body.token ?? '').trim()) seg.token = String(body.token).trim()
      if (Object.keys(seg).length) await db.from('meta_segredos').upsert({ conexao_id: c.id, ...seg, updated_at: new Date().toISOString() })
      return json({ conexao: await testar(c) })
    }

    if (acao === 'testar') return json({ conexao: await testar(await conexaoPorId()) })

    // lead fictício para ver o caminho inteiro funcionando (marcado como teste)
    if (acao === 'lead_teste') {
      const c = await conexaoPorId()
      const id = `teste-${crypto.randomUUID()}`
      await processarLead(db, c, {
        id, created_time: new Date().toISOString(), campaign_name: 'Campanha de teste', ad_name: 'Anúncio de teste', form_id: 'teste',
        field_data: [
          { name: 'full_name', values: ['Lead de Teste (apagar)'] },
          { name: 'phone_number', values: ['+55 45 90000-0000'] },
          { name: 'qual_a_idade_da_criança?', values: ['4 anos'] },
          { name: 'qual_a_maior_dificuldade_na_alimentação?', values: ['Come poucos alimentos'] },
        ],
      }, 'teste', 'Formulário de teste')
      return json({ ok: true, leadgen_id: id })
    }

    if (acao === 'apagar') {
      const c = await conexaoPorId()
      const { error } = await db.from('meta_conexoes').delete().eq('id', c.id)
      if (error) throw new Error(error.message)
      return json({ ok: true })
    }

    return json({ error: 'Ação desconhecida.' }, 400)
  } catch (e) {
    console.error('meta-leads', e)
    return json({ error: (e as Error).message ?? 'Erro inesperado.' }, 400)
  }

  async function testar(c: any) {
    const { data: seg } = await db.from('meta_segredos').select('token, app_secret').eq('conexao_id', c.id).maybeSingle()
    const patch: Record<string, unknown> = { verificado_em: new Date().toISOString() }
    try {
      if (!seg?.token) throw new Error('Falta o token de acesso.')
      if (!seg?.app_secret) throw new Error('Falta o App Secret (usado para conferir que os avisos vêm da Meta).')
      const pg = await tokenDaPagina(c.page_id, seg.token)
      patch.page_nome = pg.nome ?? null
      // assina o app nos avisos de lead da Página (exige pages_manage_metadata)
      await graph(`${c.page_id}/subscribed_apps?subscribed_fields=leadgen`, pg.token, { method: 'POST' })
      patch.status = 'conectado'; patch.ultimo_erro = null
    } catch (e) {
      patch.status = 'erro'; patch.ultimo_erro = `Meta: ${(e as Error).message}`
    }
    const { data } = await db.from('meta_conexoes').update(patch).eq('id', c.id).select('*').single()
    return data
  }
})
