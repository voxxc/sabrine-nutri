import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { encode as base64 } from 'https://deno.land/std@0.168.0/encoding/base64.ts'
import { admin, conversaDo, corsHeaders, evo, GRAPH, gravarMensagem, json, quemChama, telefoneCanonico } from '../_shared/wa.ts'

// Envia mensagem pelo WhatsApp (quem atende: admin/nutricionista/atendente).
//  { conversa_id, texto }                     responde numa conversa existente
//  { contato_id, texto, canal_id? }           começa conversa com um contato do CRM
//                                             (sem canal_id: o número de quem envia, se tiver; senão o padrão)
//  + midia: { path, mime, nome, tipo }        arquivo já enviado pelo navegador para wa-midia/envios/<usuário>/…
//                                             (tipo imagem | video | audio | documento; texto vira legenda)
//    midia.base64                             plano B: o navegador não conseguiu subir; o arquivo vem aqui e a função guarda
//  + citada_id                                responde (cita) esta mensagem do CRM, como no celular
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
    const midia = body.midia && typeof body.midia === 'object' ? {
      path: String(body.midia.path ?? ''), mime: String(body.midia.mime ?? 'application/octet-stream'),
      nome: body.midia.nome ? String(body.midia.nome).slice(0, 200) : null, tipo: String(body.midia.tipo ?? 'documento'),
    } : null
    if (midia) {
      if (!['imagem', 'video', 'audio', 'documento'].includes(midia.tipo)) return json({ error: 'Tipo de arquivo inválido.' }, 400)
      if (!midia.path.startsWith(`envios/${eu.id}/`) || midia.path.includes('..')) return json({ error: 'Arquivo inválido.' }, 400)
    }
    if (!texto && !midia) return json({ error: 'Escreva a mensagem.' }, 400)
    if (texto.length > 4096) return json({ error: 'Mensagem longa demais (máx. 4096 caracteres).' }, 400)

    if (midia && typeof body.midia.base64 === 'string' && body.midia.base64) {
      console.log('wa-enviar: arquivo veio pela função', midia.tipo, midia.mime, String(body.midia.falha ?? '').slice(0, 300))
      if (body.midia.base64.length > 20 * 1024 * 1024) return json({ error: 'Arquivo grande demais para este envio.' }, 400)
      let cru: Uint8Array
      try { cru = Uint8Array.from(atob(body.midia.base64), (c) => c.charCodeAt(0)) } catch { return json({ error: 'O arquivo chegou com defeito. Tente de novo.' }, 400) }
      const { error: eg } = await db.storage.from('wa-midia').upload(midia.path, cru, { contentType: midia.mime, upsert: false })
      if (eg) { console.error('wa-enviar guardar', eg); return json({ error: 'Não foi possível guardar o arquivo. Tente de novo.' }, 400) }
    }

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

    // ---------------------------------------------------------------- assinatura (áudio não tem legenda)
    const envio = texto ? await comAssinatura(canal.id, eu.id, eu.nome, texto) : ''

    // ---------------------------------------------------------------- mensagem citada (Responder)
    let citada: any = null
    if (body.citada_id) {
      const { data: q } = await db.from('wa_mensagens').select('id, externo_id, texto, tipo, direcao, jid, conversa_id').eq('id', String(body.citada_id)).maybeSingle()
      if (q?.externo_id && q.conversa_id === conversa.id) citada = q
    }
    const resumoCitada = citada ? (citada.texto?.trim() || ROTULO[citada.tipo] || 'Mensagem').slice(0, 300) : null

    // ---------------------------------------------------------------- arquivo
    let bytes: Uint8Array | null = null
    if (midia) {
      if (canal.tipo === 'instagram') return json({ error: 'No Instagram, por enquanto o CRM só manda texto.' }, 400)
      const { data: blob, error: eb } = await db.storage.from('wa-midia').download(midia.path)
      if (eb || !blob) return json({ error: 'Não encontrei o arquivo enviado. Tente anexar de novo.' }, 400)
      bytes = new Uint8Array(await blob.arrayBuffer())
    }

    // ---------------------------------------------------------------- envia
    let externo: string | null = null
    if (canal.tipo === 'evolution') {
      const quoted = citada ? {
        key: { id: citada.externo_id, remoteJid: citada.jid || `${conversa.telefone}@s.whatsapp.net`, fromMe: citada.direcao === 'saida' },
        message: { conversation: resumoCitada ?? '' },
      } : undefined
      let r: any
      if (midia && bytes && midia.tipo === 'audio') {
        r = await evo(`/message/sendWhatsAppAudio/${canal.instancia}`, {
          method: 'POST',
          body: JSON.stringify({ number: conversa.telefone, audio: base64(bytes), ...(quoted ? { quoted } : {}) }),
        })
      } else if (midia && bytes) {
        const tipoEvo: Record<string, string> = { imagem: 'image', video: 'video', documento: 'document' }
        r = await evo(`/message/sendMedia/${canal.instancia}`, {
          method: 'POST',
          body: JSON.stringify({
            number: conversa.telefone, mediatype: tipoEvo[midia.tipo], mimetype: midia.mime, media: base64(bytes),
            caption: envio || undefined, fileName: midia.nome ?? undefined, ...(quoted ? { quoted } : {}),
          }),
        })
      } else {
        r = await evo(`/message/sendText/${canal.instancia}`, {
          method: 'POST',
          body: JSON.stringify({ number: conversa.telefone, text: envio, ...(quoted ? { quoted } : {}) }),
        })
      }
      externo = r?.key?.id ?? null
    } else if (canal.tipo === 'instagram') {
      // Instagram: resposta livre até 24 h da última mensagem; depois, até 7 dias com a marca HUMAN_AGENT
      const ultima = conversa.ultima_entrada_em ? new Date(conversa.ultima_entrada_em).getTime() : 0
      const idade = Date.now() - ultima
      if (idade > 7 * JANELA_MS) return json({ error: 'No Instagram só dá para responder até 7 dias depois da última mensagem da pessoa.', codigo: 'fora_janela' }, 400)
      const { data: seg } = await db.from('wa_segredos').select('meta_token').eq('canal_id', canal.id).maybeSingle()
      if (!seg?.meta_token) return json({ error: 'Falta o token neste canal do Instagram.' }, 400)
      const corpo: Record<string, unknown> = { recipient: { id: conversa.telefone }, message: { text: envio } }
      if (citada) corpo.reply_to = { mid: citada.externo_id }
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
      let conteudo: Record<string, unknown> = { type: 'text', text: { body: envio, preview_url: true } }
      if (midia && bytes) {
        if (midia.tipo === 'audio' && !/ogg|mpeg|mp4|aac|amr/.test(midia.mime)) {
          return json({ error: 'A API oficial não aceita o áudio gravado pelo navegador (formato webm). Grave pelo celular ou envie um arquivo .ogg/.mp3.' }, 400)
        }
        // a Meta pede o arquivo antes (upload) e depois a mensagem com o id dele
        const fd = new FormData()
        fd.append('messaging_product', 'whatsapp')
        fd.append('type', midia.mime)
        fd.append('file', new Blob([bytes], { type: midia.mime }), midia.nome ?? 'arquivo')
        const up = await fetch(`${GRAPH}/${canal.meta_phone_number_id}/media`, { method: 'POST', headers: { Authorization: `Bearer ${seg.meta_token}` }, body: fd })
        const ud = await up.json().catch(() => ({}))
        if (!up.ok || !ud?.id) return json({ error: `A Meta recusou o arquivo (código ${up.status}).` }, 400)
        const tipoMeta: Record<string, string> = { imagem: 'image', video: 'video', audio: 'audio', documento: 'document' }
        const t = tipoMeta[midia.tipo]
        const obj: Record<string, unknown> = { id: ud.id }
        if (envio && t !== 'audio') obj.caption = envio
        if (t === 'document' && midia.nome) obj.filename = midia.nome
        conteudo = { type: t, [t]: obj }
      }
      const r = await fetch(`${GRAPH}/${canal.meta_phone_number_id}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${seg.meta_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', to: conversa.telefone, ...conteudo, ...(citada ? { context: { message_id: citada.externo_id } } : {}) }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) return json({ error: `A Meta recusou o envio (código ${r.status}). Confira se o número está ativo e se a conversa está dentro de 24 h.` }, 400)
      externo = d?.messages?.[0]?.id ?? null
    }

    const { data: conv } = await db.from('wa_conversas').select('id, nao_lidas').eq('id', conversa.id).single()
    const r = await gravarMensagem(db, canal.id, conv, {
      direcao: 'saida', tipo: midia?.tipo ?? 'texto', texto: envio || null, externo_id: externo, enviado_por: eu.id, status: 'enviada', origem: 'crm',
      midia_path: midia?.path ?? null, midia_mime: midia?.mime ?? null, midia_nome: midia?.nome ?? null,
      citada_externo_id: citada?.externo_id ?? null, citada_texto: resumoCitada, citada_de_mim: citada ? citada.direcao === 'saida' : null,
      jid: canal.tipo === 'evolution' ? `${conversa.telefone}@s.whatsapp.net` : null,
    })
    // o aviso da Evolution pode chegar antes: aí a mensagem já existe, só falta dizer quem mandou (e o arquivo/citação)
    if (r.repetida && r.id) {
      await db.from('wa_mensagens').update({
        enviado_por: eu.id, origem: 'crm',
        ...(midia ? { midia_path: midia.path, midia_mime: midia.mime, midia_nome: midia.nome } : {}),
        ...(citada ? { citada_externo_id: citada.externo_id, citada_texto: resumoCitada, citada_de_mim: citada.direcao === 'saida' } : {}),
      }).eq('id', r.id)
    }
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

const ROTULO: Record<string, string> = { imagem: '📷 Foto', video: '🎥 Vídeo', audio: '🎤 Áudio', documento: '📄 Documento', figurinha: 'Figurinha' }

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
