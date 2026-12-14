import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { admin, corsHeaders, json, quemChama } from '../_shared/wa.ts'

// Ajustes do CRM (só admin): chaves de API (IA, transcrição, e-mail) e e-mail de teste.
//  chaves            lista o que está configurado (só os 4 últimos caracteres)
//  salvar_chave      {nome, valor}   salva e já testa
//  apagar_chave      {nome}
//  testar_chave      {nome}
//  email_teste       {para}          manda um e-mail pelo Resend com o remetente configurado
// As chaves nunca voltam para o navegador.

const NOMES = ['deepgram', 'openai', 'gemini', 'deepseek', 'resend'] as const
type Nome = typeof NOMES[number]

async function testar(nome: Nome, chave: string): Promise<{ ok: boolean; msg: string }> {
  const pedidos: Record<Nome, () => Promise<Response>> = {
    deepgram: () => fetch('https://api.deepgram.com/v1/projects', { headers: { Authorization: `Token ${chave}` } }),
    openai: () => fetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${chave}` } }),
    gemini: () => fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(chave)}`),
    deepseek: () => fetch('https://api.deepseek.com/models', { headers: { Authorization: `Bearer ${chave}` } }),
    resend: () => fetch('https://api.resend.com/domains', { headers: { Authorization: `Bearer ${chave}` } }),
  }
  try {
    const r = await pedidos[nome]()
    if (r.ok) return { ok: true, msg: 'Chave válida.' }
    // mensagem sempre em português (os serviços respondem em inglês)
    if (r.status === 401 || r.status === 403 || r.status === 400) return { ok: false, msg: 'Chave recusada: confira se foi copiada inteira e se está ativa.' }
    if (r.status === 429) return { ok: false, msg: 'Chave válida, mas sem crédito ou acima do limite de uso.' }
    return { ok: false, msg: `O serviço respondeu com erro (código ${r.status}). Tente de novo em instantes.` }
  } catch (e) {
    return { ok: false, msg: `Sem resposta do serviço: ${(e as Error).message}` }
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const db = admin()
  try {
    const eu = await quemChama(db, req)
    if (!eu?.admin) return json({ error: 'Só a administração mexe nas configurações.' }, 403)
    const body = await req.json().catch(() => ({}))
    const acao = String(body.action ?? '')
    const nome = String(body.nome ?? '') as Nome

    if (acao === 'chaves') {
      const { data } = await db.from('crm_chaves').select('nome, final, testada_em, teste_ok, teste_msg, updated_at')
      return json({ chaves: data ?? [] })
    }
    if (!['email_teste'].includes(acao) && !NOMES.includes(nome)) return json({ error: 'Serviço desconhecido.' }, 400)

    if (acao === 'salvar_chave') {
      const valor = String(body.valor ?? '').trim()
      if (valor.length < 8 || valor.length > 400) return json({ error: 'Chave inválida.' }, 400)
      const t = await testar(nome, valor)
      const { error } = await db.from('crm_chaves').upsert({
        nome, valor, testada_em: new Date().toISOString(), teste_ok: t.ok, teste_msg: t.msg, updated_at: new Date().toISOString(),
      })
      if (error) throw new Error(error.message)
      return json({ ok: t.ok, msg: t.msg })
    }
    if (acao === 'apagar_chave') {
      await db.from('crm_chaves').delete().eq('nome', nome)
      return json({ ok: true })
    }
    if (acao === 'testar_chave') {
      const { data } = await db.from('crm_chaves').select('valor').eq('nome', nome).maybeSingle()
      if (!data) return json({ error: 'Essa chave não está cadastrada.' }, 400)
      const t = await testar(nome, data.valor)
      await db.from('crm_chaves').update({ testada_em: new Date().toISOString(), teste_ok: t.ok, teste_msg: t.msg }).eq('nome', nome)
      return json(t)
    }
    if (acao === 'email_teste') {
      const para = String(body.para ?? '').trim()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(para)) return json({ error: 'E-mail de destino inválido.' }, 400)
      const [{ data: k }, { data: aj }] = await Promise.all([
        db.from('crm_chaves').select('valor').eq('nome', 'resend').maybeSingle(),
        db.from('crm_ajustes').select('email_remetente, email_nome').maybeSingle(),
      ])
      if (!k) return json({ error: 'Cadastre a chave do Resend primeiro.' }, 400)
      if (!aj?.email_remetente) return json({ error: 'Informe o e-mail remetente (de um domínio verificado no Resend).' }, 400)
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${k.valor}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: `${aj.email_nome || 'Sabrine Nutri'} <${aj.email_remetente}>`,
          to: [para],
          subject: 'Teste de e-mail do CRM',
          html: '<p>Este é um e-mail de teste do CRM da Sabrine Nutri. Se chegou, o envio está funcionando.</p>',
        }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) return json({ error: r.status === 403 || r.status === 422 ? 'O Resend recusou: o domínio do remetente não está verificado ou o e-mail é inválido.' : `O Resend recusou o envio (código ${r.status}).` }, 400)
      return json({ ok: true, msg: 'E-mail de teste enviado.' })
    }
    return json({ error: 'Ação desconhecida.' }, 400)
  } catch (e) {
    console.error('crm-ajustes', e)
    return json({ error: (e as Error).message ?? 'Erro inesperado.' }, 400)
  }
})
