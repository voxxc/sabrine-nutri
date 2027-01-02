// Lead Ads da Meta: buscar o lead na Graph API e transformá-lo em contato do funil.
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { GRAPH, telefoneCanonico } from './wa.ts'

export const CAMPOS_LEAD = 'id,created_time,ad_id,ad_name,campaign_id,campaign_name,form_id,field_data'

export async function graph(caminho: string, token: string, init: RequestInit = {}) {
  const sep = caminho.includes('?') ? '&' : '?'
  const r = await fetch(`${GRAPH}/${caminho}${sep}access_token=${encodeURIComponent(token)}`, init)
  const d = await r.json().catch(() => ({}))
  if (!r.ok) {
    // mensagem em português (a Meta responde em inglês)
    const cod = Number(d?.error?.code ?? 0)
    const msg = cod === 190 ? 'token inválido ou vencido'
      : cod === 10 || cod === 200 || cod === 3 ? 'falta permissão no token para esta ação'
      : cod === 100 ? 'ID não encontrado ou sem acesso (confira os números)'
      : cod === 4 || cod === 17 || cod === 32 || cod === 613 ? 'limite de uso da Meta atingido; tente mais tarde'
      : `a Meta recusou o pedido (código ${r.status})`
    throw new Error(msg)
  }
  return d
}

/** Token da Página a partir do token do usuário do sistema (é ele que lê os leads). */
export async function tokenDaPagina(pageId: string, token: string) {
  const d = await graph(`${pageId}?fields=access_token,name`, token)
  return { token: (d.access_token as string | undefined) ?? token, nome: d.name as string | undefined }
}

type Resposta = { campo: string; valor: string }
const ROTULO: Record<string, string> = {
  full_name: 'Nome', first_name: 'Nome', last_name: 'Sobrenome', email: 'E-mail', phone_number: 'Telefone',
  city: 'Cidade', state: 'Estado', zip_code: 'CEP', date_of_birth: 'Nascimento',
}
/** Normaliza o field_data do formulário (nomes padrão da Meta e perguntas próprias, em português). */
export function lerCampos(fieldData: { name: string; values: string[] }[] = []) {
  const respostas: Resposta[] = []
  let nome = '', sobrenome = '', telefone = '', email = '', cidade = ''
  for (const f of fieldData) {
    const k = (f.name ?? '').toLowerCase()
    const v = (f.values ?? []).join(', ').trim()
    if (!v) continue
    if (['full_name', 'nome_completo', 'nome', 'name'].includes(k)) nome = v
    else if (k === 'first_name') nome = nome || v
    else if (k === 'last_name') sobrenome = v
    else if (['phone_number', 'telefone', 'whatsapp', 'celular', 'phone'].includes(k)) telefone = v
    else if (['email', 'e-mail'].includes(k)) email = v.toLowerCase()
    else if (['city', 'cidade'].includes(k)) cidade = v
    const rot = ROTULO[k] ?? f.name.replace(/_/g, ' ').trim()
    respostas.push({ campo: rot.charAt(0).toUpperCase() + rot.slice(1), valor: v })
  }
  return { nome: [nome, sobrenome].filter(Boolean).join(' ').trim(), telefone, email, cidade, respostas }
}

type Conexao = { id: string; funil_id: string | null; etapa_id: string | null; responsavel_id: string | null; criar_tarefa: boolean }
type LeadMeta = { id: string; created_time?: string; ad_id?: string; ad_name?: string; campaign_id?: string; campaign_name?: string; form_id?: string; field_data?: { name: string; values: string[] }[] }

/** Grava o lead (uma vez só por leadgen_id) e põe no funil. Devolve se era novo. */
export async function processarLead(db: SupabaseClient, conexao: Conexao, lead: LeadMeta, origem: 'webhook' | 'sincronizacao' | 'teste', formNome?: string | null) {
  const { data: ja } = await db.from('meta_leads').select('id, erro').eq('leadgen_id', lead.id).maybeSingle()
  if (ja && !ja.erro) return { novo: false }
  if (ja) await db.from('meta_leads').delete().eq('id', ja.id) // aviso que falhou antes: agora dá para ler

  const c = lerCampos(lead.field_data)
  const tel = telefoneCanonico(c.telefone)
  const chave = tel.slice(-8)

  // já é contato? (mesmo telefone, com ou sem 9º dígito, ou mesmo e-mail)
  let contatoId: string | null = null
  if (chave.length === 8) {
    const { data } = await db.from('crm_contatos').select('id').like('telefone_digitos', `%${chave}`).order('created_at', { ascending: false }).limit(1)
    contatoId = data?.[0]?.id ?? null
  }
  if (!contatoId && c.email) {
    const { data } = await db.from('crm_contatos').select('id').ilike('email', c.email).limit(1)
    contatoId = data?.[0]?.id ?? null
  }

  const resumoRespostas = c.respostas.filter((r) => !['Nome', 'Sobrenome', 'Telefone', 'E-mail'].includes(r.campo))
    .map((r) => `${r.campo}: ${r.valor}`).join('\n')
  let novo = false
  // contato que já existe mas está fora do funil (só conversava): o lead da Meta coloca ele na pipeline
  const foraDoFunil = contatoId
    ? !!(await db.from('crm_contatos').select('id').eq('id', contatoId).is('etapa_id', null).is('arquivado_em', null).maybeSingle()).data
    : false
  if (!contatoId || foraDoFunil) {
    let funil = conexao.funil_id
    let etapa = conexao.etapa_id
    if (!funil) funil = (await db.from('crm_funis').select('id').eq('padrao', true).maybeSingle()).data?.id ?? null
    if (funil && (!etapa || !(await db.from('crm_etapas').select('id').eq('id', etapa).eq('funil_id', funil).maybeSingle()).data)) {
      etapa = (await db.from('crm_etapas').select('id').eq('funil_id', funil).order('ordem').limit(1).maybeSingle()).data?.id ?? null
    }
    if (funil && etapa && contatoId) {
      const { data: ult } = await db.from('crm_contatos').select('posicao').eq('etapa_id', etapa).order('posicao', { ascending: false }).limit(1)
      const { error } = await db.from('crm_contatos').update({ funil_id: funil, etapa_id: etapa, posicao: ((ult?.[0]?.posicao as number | undefined) ?? 0) + 1000 }).eq('id', contatoId)
      if (error) console.error('lead → funil', error.message)
    } else if (funil && etapa) {
      const { data: origemRow } = await db.from('crm_origens').select('id').or('nome.ilike.%meta%,nome.ilike.%anúncio%,nome.ilike.%anuncio%').limit(1)
      const { data: ult } = await db.from('crm_contatos').select('posicao').eq('etapa_id', etapa).order('posicao', { ascending: false }).limit(1)
      const { data: novoC, error } = await db.from('crm_contatos').insert({
        nome: c.nome || (tel ? `Lead ${tel.slice(-4)}` : 'Lead do anúncio'),
        telefone: tel || null,
        email: c.email || null,
        cidade: c.cidade || null,
        queixa: resumoRespostas || null,
        origem_id: origemRow?.[0]?.id ?? null,
        funil_id: funil,
        etapa_id: etapa,
        responsavel_id: conexao.responsavel_id,
        posicao: ((ult?.[0]?.posicao as number | undefined) ?? 0) + 1000,
        criado_por: null,
      }).select('id').single()
      if (error) console.error('lead → contato', error.message)
      contatoId = novoC?.id ?? null
      novo = !!contatoId
    }
  }

  const { error: e2 } = await db.from('meta_leads').insert({
    conexao_id: conexao.id,
    leadgen_id: lead.id,
    form_id: lead.form_id ?? null,
    form_nome: formNome ?? null,
    ad_id: lead.ad_id ?? null,
    ad_nome: lead.ad_name ?? null,
    campanha_id: lead.campaign_id ?? null,
    campanha_nome: lead.campaign_name ?? null,
    respostas: c.respostas,
    nome: c.nome || null,
    telefone: tel || null,
    email: c.email || null,
    contato_id: contatoId,
    contato_novo: novo,
    recebido_por: origem,
    criado_em_meta: lead.created_time ? new Date(lead.created_time).toISOString() : null,
  })
  if (e2) {
    if (e2.code === '23505') return { novo: false } // corrida webhook × sincronização
    throw new Error(`meta_leads: ${e2.message}`)
  }

  if (contatoId) {
    const de = [formNome ? `formulário "${formNome}"` : 'formulário', lead.campaign_name ? `campanha "${lead.campaign_name}"` : ''].filter(Boolean).join(', ')
    await db.from('crm_eventos').insert({
      contato_id: contatoId, tipo: 'lead', autor_id: null,
      texto: `${novo ? 'Lead novo' : 'Preencheu de novo'} pelo anúncio (${de}).${resumoRespostas ? `\n${resumoRespostas}` : ''}`,
      dados: { leadgen_id: lead.id, ad_id: lead.ad_id ?? null, campanha_id: lead.campaign_id ?? null },
    })
    if (conexao.criar_tarefa) {
      await db.from('crm_tarefas').insert({
        titulo: `Responder lead do anúncio: ${c.nome || tel || 'sem nome'}`,
        contato_id: contatoId,
        responsavel_id: conexao.responsavel_id,
        prazo: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        criado_por: null,
      })
    }
  }
  return { novo: true }
}
