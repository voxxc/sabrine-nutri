import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { admin, conversaDo, corsHeaders, evo, GRAPH, gravarMensagem, json, quemChama, telefoneCanonico } from '../_shared/wa.ts'

// Envia mensagem de texto pelo WhatsApp (quem atende: admin/nutricionista).
//  { conversa_id, texto }                     responde numa conversa existente
//  { contato_id, texto, canal_id? }           começa conversa com um contato do CRM
//                                             (sem canal_id: o número de quem envia, se tiver; senão o padrão)
// Assinatura "*Nome:*" (Equipe › WhatsApp › Config.): ligada por pessoa + número; padrão = ligada em número compartilhado.
// API oficial: texto livre só até 24 h depois da última mensagem do cliente (regra da Meta);
// fora disso é preciso modelo aprovado (próxima etapa).

const JANELA_MS = 24 * 60 * 60 * 1000

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const db = admin()
  try {
    const eu = await quemChama(db, req)
    if (!eu?.crm) return json({ error: 'Faça login com uma conta da equipe.' }, 401)
    const body = await req.json().catch(() => ({}))
    const texto = String(body.texto ?? '').trim()
    if (!texto) return json({ error: 'Escreva a mensagem.' }, 400)
    if (texto.length > 4096) return json({ error: 'Mensagem longa demais (máx. 4096 caracteres).' }, 400)

    // ---------------------------------------------------------------- qual conversa
    let conversa: any = null
    let canal: any = null
    if (body.conversa_id) {
      const { data } = await db.from('wa_conversas').select('*').eq('id', String(body.conversa_id)).maybeSingle()
      if (!data) return json({ error: 'Conversa não encontrada.' }, 404)
      conversa = data
      const { data: c } = await db.from('wa_canais').select('*').eq('id', conversa.canal_id).single()
      canal = c
    } else if (body.contato_id) {
      const { data: contato } = await db.from('crm_contatos').select('id, telefone').eq('id', String(body.contato_id)).maybeSingle()
      if (!contato) return json({ error: 'Contato não encontrado.' }, 404)
      const tel = telefoneCanonico(contato.telefone)
      if (tel.length < 10) return json({ error: 'O contato não tem um telefone válido.' }, 400)
      const { data: c } = body.canal_id
        ? await db.from('wa_canais').select('*').eq('id', String(body.canal_id)).maybeSingle()
        : { data: await canalDeQuemEnvia(eu.id) }
      if (!c) return json({ error: 'Nenhum WhatsApp configurado. Peça à administração para conectar em Configurações › WhatsApp.' }, 400)
      canal = c
      conversa = await conversaDo(db, canal, tel, null, false)
      if (!conversa.contato_id) {
        await db.from('wa_conversas').update({ contato_id: contato.id }).eq('id', conversa.id)
        conversa.contato_id = contato.id
      }
    } else {
      return json({ error: 'Informe a conversa ou o contato.' }, 400)
    }
    if (canal.status !== 'conectado') return json({ error: `O WhatsApp "${canal.nome}" não está conectado.` }, 400)

    // ---------------------------------------------------------------- assinatura
    const envio = await comAssinatura(canal.id, eu.id, eu.nome, texto)

    // ---------------------------------------------------------------- envia
    let externo: string | null = null
    if (canal.tipo === 'evolution') {
      const r = await evo(`/message/sendText/${canal.instancia}`, {
        method: 'POST',
        body: JSON.stringify({ number: conversa.telefone, text: envio }),
      })
      externo = r?.key?.id ?? null
    } else if (canal.tipo === 'instagram') {
      // Instagram: resposta livre até 24 h da última mensagem; depois, até 7 dias com a marca HUMAN_AGENT
      const ultima = conversa.ultima_entrada_em ? new Date(conversa.ultima_entrada_em).getTime() : 0
      const idade = Date.now() - ultima
      if (idade > 7 * JANELA_MS) return json({ error: 'No Instagram só dá para responder até 7 dias depois da última mensagem da pessoa.', codigo: 'fora_janela' }, 400)
      const { data: seg } = await db.from('wa_segredos').select('meta_token').eq('canal_id', canal.id).maybeSingle()
      if (!seg?.meta_token) return json({ error: 'Falta o token neste canal do Instagram.' }, 400)
      const corpo: Record<string, unknown> = { recipient: { id: conversa.telefone }, message: { text: envio } }
      if (idade > JANELA_MS) { corpo.messaging_type = 'MESSAGE_TAG'; corpo.tag = 'HUMAN_AGENT' }
      const r = await fetch(`${GRAPH}/me/messages?access_token=${encodeURIComponent(seg.meta_token)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) return json({ error: `O Instagram recusou o envio (código ${r.status}).` }, 400)
      externo = d?.message_id ?? null
    } else {
      const ultima = conversa.ultima_entrada_em ? new Date(conversa.ultima_entrada_em).getTime() : 0
      if (Date.now() - ultima > JANELA_MS) {
        return json({ error: 'Pela API oficial, só dá para mandar texto livre até 24 h depois da última mensagem da família. Fora disso é preciso um modelo aprovado pela Meta.', codigo: 'fora_janela' }, 400)
      }
      const { data: seg } = await db.from('wa_segredos').select('meta_token').eq('canal_id', canal.id).maybeSingle()
      if (!seg?.meta_token) return json({ error: 'Falta o token da Meta neste canal.' }, 400)
      const r = await fetch(`${GRAPH}/${canal.meta_phone_number_id}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${seg.meta_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', to: conversa.telefone, type: 'text', text: { body: envio, preview_url: true } }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) return json({ error: `A Meta recusou o envio (código ${r.status}). Confira se o número está ativo e se a conversa está dentro de 24 h.` }, 400)
      externo = d?.messages?.[0]?.id ?? null
    }

    const { data: conv } = await db.from('wa_conversas').select('id, nao_lidas').eq('id', conversa.id).single()
    const r = await gravarMensagem(db, canal.id, conv, {
      direcao: 'saida', tipo: 'texto', texto: envio, externo_id: externo, enviado_por: eu.id, status: 'enviada', origem: 'crm',
    })
    // o aviso da Evolution pode chegar antes: aí a mensagem já existe, só falta dizer quem mandou
    if (r.repetida && r.id) await db.from('wa_mensagens').update({ enviado_por: eu.id, origem: 'crm' }).eq('id', r.id)
    // quem respondeu leu a conversa; sem responsável (Entrada) = assume; transferida = sai de "Transferidos"
    const patch: Record<string, unknown> = { nao_lidas: 0, transferida_em: null, situacao: 'aberta' }
    if (!conversa.responsavel_id) patch.responsavel_id = eu.id
    await db.from('wa_conversas').update(patch).eq('id', conversa.id)
    return json({ ok: true, conversa_id: conversa.id, mensagem_id: r.id })
  } catch (e) {
    console.error('wa-enviar', e)
    return json({ error: (e as Error).message ?? 'Erro inesperado.' }, 400)
  }
})

// Número de quem envia: o dela conectado (titular), senão um compartilhado conectado, senão o padrão.
async function canalDeQuemEnvia(uid: string) {
  const db = admin()
  const { data: meus } = await db.from('wa_canais').select('*').eq('dono_id', uid).eq('status', 'conectado').in('tipo', ['evolution', 'meta']).order('created_at').limit(1)
  if (meus?.[0]) return meus[0]
  const { data: links } = await db.from('wa_canal_pessoas').select('canal_id').eq('user_id', uid).eq('vinculado', true)
  if (links?.length) {
    const { data: vinc } = await db.from('wa_canais').select('*').in('id', links.map((l: any) => l.canal_id)).eq('status', 'conectado').order('created_at').limit(1)
    if (vinc?.[0]) return vinc[0]
  }
  const { data: padrao } = await db.from('wa_canais').select('*').eq('padrao', true).maybeSingle()
  return padrao ?? null
}

// "*Nome:*" no começo da mensagem, conforme a configuração da pessoa neste número.
async function comAssinatura(canalId: string, uid: string, nomePerfil: string, texto: string) {
  const db = admin()
  const { data: cfg } = await db.from('wa_canal_pessoas').select('assinatura, assinatura_ativa').eq('canal_id', canalId).eq('user_id', uid).maybeSingle()
  let ligada = cfg?.assinatura_ativa
  if (ligada === null || ligada === undefined) {
    const { count } = await db.from('wa_canal_pessoas').select('user_id', { count: 'exact', head: true }).eq('canal_id', canalId).eq('vinculado', true)
    ligada = (count ?? 0) > 0
  }
  if (!ligada) return texto
  const nome = String(cfg?.assinatura || nomePerfil || '').replace(/[*_~`]/g, '').trim()
  return nome ? `*${nome}:*\n${texto}`.slice(0, 4096) : texto
}
