import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { admin, corsHeaders, json, quemChama } from '../_shared/wa.ts'

// Formulário que a família responde por link antes da consulta.
//  link        (admin ou profissional)  cria o formulário do paciente (ou renova o que está aberto) e devolve o endereço
//  abrir       (público, com token)     estado e o que já foi respondido
//  salvar      (público, com token)     rascunho; o primeiro exige o aceite do termo
//  anexo_url / anexo_ok / anexo_tirar   exames e relatórios, direto no bucket privado
//  enviar      (público, com token)     fecha o formulário e leva as respostas para a ficha
// Quem abre o link vê só o primeiro nome do paciente e o que foi respondido nele; depois de enviado, nem isso.

const SITE = (Deno.env.get('NP_SITE_URL') ?? 'https://neuropaladar.vouti.com.br').replace(/\/+$/, '')
const BUCKET = 'ges-documentos'
const TERMO = '1'
const EXT: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic' }
const MAX_ARQ = 20 * 1024 * 1024
const PARENTESCO = ['Mãe', 'Pai', 'Avó ou avô', 'Outro responsável', 'Sou o paciente']

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('')
const sha256 = async (t: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))
/** O token sai do id com a chave do servidor: dá para copiar o mesmo link de novo sem guardá-lo no banco. */
async function tokenDo(id: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(`ges-formulario:${id}`))).slice(0, 40)
}
const txt = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

function limparDados(d: any) {
  const nasc = txt(d?.nascimento, 10)
  const t = /^\d{4}-\d{2}-\d{2}$/.test(nasc) ? new Date(`${nasc}T12:00:00Z`) : null
  const boa = t && !isNaN(t.getTime()) && t.toISOString().slice(0, 10) === nasc && nasc >= '1900-01-01' && t.getTime() < Date.now() + 86_400_000
  return {
    respondente: txt(d?.respondente, 120), parentesco: PARENTESCO.includes(d?.parentesco) ? d.parentesco : '', nome: txt(d?.nome, 160),
    nascimento: boa ? nasc : '', telefone: txt(d?.telefone, 30), email: txt(d?.email, 120), cidade: txt(d?.cidade, 80),
  }
}
function limparRespostas(r: any) {
  const out: Record<string, string | string[]> = {}
  if (!r || typeof r !== 'object' || Array.isArray(r)) return out
  for (const [k, v] of Object.entries(r).slice(0, 80)) {
    if (!/^[a-z_]{2,30}$/.test(k)) continue
    if (Array.isArray(v)) out[k] = v.filter((x) => typeof x === 'string').slice(0, 20).map((x) => (x as string).slice(0, 120))
    else if (typeof v === 'string') out[k] = v.slice(0, 6000)
  }
  return out
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ erro: 'Método não suportado.' }, 405)
  try {
    const bruto = await req.text()
    if (bruto.length > 400_000) return json({ erro: 'As respostas ficaram grandes demais.' }, 413)
    let b: any
    try { b = JSON.parse(bruto) } catch { return json({ erro: 'Pedido inválido.' }, 400) }
    const db = admin()

    if (b.acao === 'link') {
      const eu = await quemChama(db, req)
      if (!eu || !['admin', 'profissional'].includes(eu.papel)) return json({ erro: 'Sem permissão.' }, 403)
      const { data: p } = await db.from('ges_pacientes').select('id, situacao, arquivado_em').eq('id', String(b.paciente_id ?? '')).maybeSingle()
      if (!p) return json({ erro: 'Paciente não encontrado.' }, 404)
      if (p.situacao === 'falecido' || p.arquivado_em) return json({ erro: 'Este cadastro não está ativo.' }, 400)
      const aberto = () => db.from('ges_formularios').select('id').eq('paciente_id', p.id).is('enviado_em', null).is('cancelado_em', null).maybeSingle()
      let { data: f } = await aberto()
      if (!f) {
        const novo = await db.from('ges_formularios').insert({ paciente_id: p.id, criado_por: eu.id }).select('id').single()
        f = novo.data ?? (await aberto()).data // dois cliques ao mesmo tempo: usa o que ficou
      }
      if (!f) return json({ erro: 'Não foi possível criar o formulário.' }, 500)
      const token = await tokenDo(f.id)
      const { error } = await db.from('ges_formularios').update({ token_hash: await sha256(token), expira_em: new Date(Date.now() + 30 * 86_400_000).toISOString() }).eq('id', f.id)
      if (error) return json({ erro: 'Não foi possível criar o formulário.' }, 500)
      return json({ url: `${SITE}/formulario/${token}` })
    }

    // ---------------------------------------------------------------- público: vale o token
    const token = String(b.token ?? '')
    if (!/^[0-9a-f]{40}$/.test(token)) return json({ estado: 'invalido' })
    const { data: f } = await db.from('ges_formularios').select('*').eq('token_hash', await sha256(token)).maybeSingle()
    if (!f || f.cancelado_em) return json({ estado: 'invalido' })
    if (f.enviado_em) return json({ estado: 'enviado' })
    if (new Date(f.expira_em).getTime() < Date.now()) return json({ estado: 'vencido' })

    const anexos = async () => ((await db.from('ges_documentos').select('id, arquivo_nome').eq('formulario_id', f.id).order('created_at')).data ?? []).map((d: any) => ({ id: d.id, nome: d.arquivo_nome }))
    // só grava enquanto está aberto (um rascunho atrasado nunca muda o que já foi enviado)
    const gravar = async () => {
      const dados = limparDados(b.dados)
      if (!f.aceite_em && b.aceite !== true) return 'Para continuar, aceite o termo.'
      if (dados.respondente.length < 2 || !dados.parentesco) return 'Informe o seu nome e quem você é.'
      const { data, error } = await db.from('ges_formularios').update({
        dados, respostas: limparRespostas(b.respostas), salvo_em: new Date().toISOString(),
        ...(f.aceite_em ? {} : { aceite_em: new Date().toISOString(), termo_versao: TERMO }),
      }).eq('id', f.id).is('enviado_em', null).is('cancelado_em', null).select('id')
      return error || !data?.length ? 'Não foi possível salvar. Tente de novo.' : null
    }

    if (b.acao === 'abrir') {
      const { data: p } = await db.from('ges_pacientes').select('nome').eq('id', f.paciente_id).single()
      if (!f.aberto_em) await db.from('ges_formularios').update({ aberto_em: new Date().toISOString() }).eq('id', f.id)
      return json({ estado: 'aberto', paciente: String(p?.nome ?? '').trim().split(/\s+/)[0], aceite: !!f.aceite_em, dados: f.dados, respostas: f.respostas, anexos: await anexos() })
    }
    if (b.acao === 'salvar') {
      const erro = await gravar()
      return erro ? json({ erro }, 400) : json({ ok: true })
    }
    if (b.acao === 'enviar') {
      const erro = await gravar()
      if (erro) return json({ erro }, 400)
      const { data, error } = await db.rpc('ges_formulario_receber', { _id: f.id })
      if (error || !data) { console.error('receber', error?.message); return json({ erro: 'Não foi possível enviar. Suas respostas estão salvas: tente de novo.' }, 500) }
      return json({ estado: 'enviado' })
    }

    // ---------------------------------------------------------------- anexos
    if (!f.aceite_em) return json({ erro: 'Aceite o termo primeiro.' }, 400)
    const pasta = `${f.paciente_id}/familia-${f.id}`
    if (b.acao === 'anexo_url') {
      const ext = (/\.([a-z0-9]{1,8})$/i.exec(String(b.nome ?? ''))?.[1] ?? '').toLowerCase()
      if (!EXT[ext]) return json({ erro: 'Envie em PDF ou foto (JPG, PNG, HEIC).' }, 400)
      if (Number(b.tamanho) > MAX_ARQ) return json({ erro: 'O arquivo passa de 20 MB.' }, 400)
      if (f.anexos_pedidos >= 30 || (await anexos()).length >= 10) return json({ erro: 'O limite é de 10 arquivos. Leve os outros na consulta.' }, 400)
      await db.from('ges_formularios').update({ anexos_pedidos: f.anexos_pedidos + 1 }).eq('id', f.id)
      const caminho = `${pasta}/${crypto.randomUUID()}.${ext}`
      const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(caminho)
      if (error || !data) return json({ erro: 'Não foi possível enviar o arquivo.' }, 500)
      return json({ caminho, assinatura: data.token, tipo: EXT[ext] })
    }
    if (b.acao === 'anexo_ok') {
      const caminho = String(b.caminho ?? '')
      const arq = caminho.slice(pasta.length + 1)
      if (!caminho.startsWith(`${pasta}/`) || !/^[0-9a-f-]{36}\.[a-z]{3,4}$/.test(arq)) return json({ erro: 'Arquivo inválido.' }, 400)
      const { data: l } = await db.storage.from(BUCKET).list(pasta, { search: arq })
      const o = (l ?? []).find((x: any) => x.name === arq)
      const tam = Number(o?.metadata?.size ?? 0)
      if (!o || tam > MAX_ARQ || !Object.values(EXT).includes(String(o.metadata?.mimetype))) {
        if (o) await db.storage.from(BUCKET).remove([caminho])
        return json({ erro: 'Não foi possível receber este arquivo. Envie em PDF ou foto, de até 20 MB.' }, 400)
      }
      const nome = txt(b.nome, 200) || arq
      const { data, error } = await db.from('ges_documentos').insert({
        paciente_id: f.paciente_id, formulario_id: f.id, tipo: b.tipo === 'relatorio' ? 'relatorio' : 'exame', titulo: nome.replace(/\.[^.]+$/, ''), arquivo_nome: nome, caminho,
        data: new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10), tamanho: tam,
      }).select('id, arquivo_nome').single()
      if (error || !data) return json({ erro: 'Não foi possível guardar o arquivo.' }, 500)
      return json({ id: data.id, nome: data.arquivo_nome })
    }
    if (b.acao === 'anexo_tirar') {
      const { data } = await db.from('ges_documentos').delete().eq('id', String(b.id ?? '')).eq('formulario_id', f.id).select('caminho')
      if (data?.[0]?.caminho) await db.storage.from(BUCKET).remove([data[0].caminho])
      return json({ ok: true })
    }
    return json({ erro: 'Ação desconhecida.' }, 400)
  } catch (e) {
    console.error('gestao-formulario', (e as Error).message)
    return json({ erro: 'Algo deu errado. Tente de novo.' }, 500)
  }
})
