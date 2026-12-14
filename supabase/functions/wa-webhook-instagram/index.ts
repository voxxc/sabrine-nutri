import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { admin, assinaturaMeta, conversaDo, GRAPH, gravarMensagem, iguais, salvarMidia } from '../_shared/wa.ts'

// Webhook das mensagens diretas do Instagram (Messenger API for Instagram).
// No app da Meta › Webhooks › objeto "Instagram", campo "messages":
//   URL: https://<site>/functions/v1/wa-webhook-instagram    Verify token: o do canal (Configurações do Instagram Chat)
// Menção em story, reação e compartilhamento entram como "notificação" (aba Notificações), não como conversa.

const TIPO_ANEXO: Record<string, string> = { image: 'imagem', video: 'video', audio: 'audio', file: 'documento', story_mention: 'outro', share: 'outro', ig_reel: 'video', reel: 'video' }

serve(async (req) => {
  const db = admin()
  const url = new URL(req.url)
  if (req.method === 'GET') {
    const token = url.searchParams.get('hub.verify_token') ?? ''
    if (url.searchParams.get('hub.mode') === 'subscribe' && token) {
      const { data } = await db.from('wa_canais').select('id').eq('tipo', 'instagram').eq('meta_verify_token', token).maybeSingle()
      if (data) return new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 })
    }
    return new Response('token inválido', { status: 403 })
  }
  if (req.method !== 'POST') return new Response('método não suportado', { status: 405 })

  const corpo = await req.text()
  let ev: any
  try { ev = JSON.parse(corpo) } catch { return new Response('json inválido', { status: 400 }) }
  const assinatura = (req.headers.get('x-hub-signature-256') ?? '').replace(/^sha256=/, '')

  try {
    for (const entrada of ev?.entry ?? []) {
      const igId = String(entrada.id ?? '')
      const { data: canal } = await db.from('wa_canais').select('*').eq('tipo', 'instagram').eq('ig_user_id', igId).maybeSingle()
      if (!canal) { console.error('instagram: conta sem canal', igId); continue }
      const { data: seg } = await db.from('wa_segredos').select('meta_app_secret, meta_token').eq('canal_id', canal.id).maybeSingle()
      if (!seg?.meta_app_secret || !iguais(assinatura, await assinaturaMeta(seg.meta_app_secret, corpo))) {
        console.error('instagram: assinatura inválida', canal.id)
        return new Response('assinatura inválida', { status: 401 })
      }

      for (const e of entrada.messaging ?? []) {
        const msg = e.message
        const reacao = e.reaction
        if (!msg && !reacao) continue
        const eco = !!msg?.is_echo
        const pessoa = String(eco ? e.recipient?.id : e.sender?.id)
        if (!pessoa || pessoa === igId) continue

        // nome e @ da pessoa (só na primeira vez)
        let nome: string | null = null, usuario: string | null = null
        const { data: ja } = await db.from('wa_conversas').select('id').eq('canal_id', canal.id).eq('telefone', pessoa).maybeSingle()
        if (!ja && seg.meta_token) {
          try {
            const r = await fetch(`${GRAPH}/${pessoa}?fields=name,username&access_token=${encodeURIComponent(seg.meta_token)}`)
            const d = await r.json()
            nome = d?.name ?? null; usuario = d?.username ?? null
          } catch { /* sem nome */ }
        }
        const conversa = await conversaDo(db, canal, pessoa, nome, !eco, usuario)

        if (reacao) {
          await gravarMensagem(db, canal.id, conversa, {
            direcao: 'entrada', tipo: 'reacao', texto: reacao.emoji ?? reacao.reaction ?? null, notificacao: true,
            externo_id: `${reacao.mid ?? ''}:${reacao.action ?? ''}:${e.timestamp ?? ''}`,
          })
          continue
        }

        const anexo = msg.attachments?.[0]
        const tipoAnexo = anexo?.type as string | undefined
        const notificacao = tipoAnexo === 'story_mention' || tipoAnexo === 'share' || !!msg.reply_to?.story
        let tipo = anexo ? (TIPO_ANEXO[tipoAnexo ?? ''] ?? 'outro') : 'texto'
        let texto: string | null = msg.text ?? null
        if (tipoAnexo === 'story_mention') texto = texto ?? 'Mencionou a clínica em um story'
        if (tipoAnexo === 'share') texto = texto ?? 'Compartilhou uma publicação'
        if (msg.reply_to?.story && !texto) texto = 'Respondeu a um story'

        let midia_path: string | null = null, midia_mime: string | null = null
        const urlMidia = anexo?.payload?.url
        if (urlMidia && ['imagem', 'video', 'audio', 'documento'].includes(tipo)) {
          try {
            const r = await fetch(urlMidia)
            if (r.ok) {
              midia_mime = (r.headers.get('content-type') ?? '').split(';')[0] || null
              midia_path = await salvarMidia(db, canal.id, conversa.id, new Uint8Array(await r.arrayBuffer()), midia_mime ?? 'application/octet-stream', null)
            }
          } catch (er) { console.error('instagram mídia', (er as Error).message) }
        } else if (urlMidia && !texto) {
          texto = urlMidia
          tipo = 'outro'
        }

        await gravarMensagem(db, canal.id, conversa, {
          direcao: eco ? 'saida' : 'entrada', tipo, texto, midia_path, midia_mime, notificacao,
          externo_id: msg.mid ?? null,
          quando: e.timestamp ? new Date(Number(e.timestamp)) : null,
        })
      }
    }
    return new Response('ok')
  } catch (er) {
    console.error('wa-webhook-instagram', (er as Error).message)
    return new Response('ok')
  }
})
