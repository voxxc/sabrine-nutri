import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// NeuroPaladar — contas e convites.
//  criar_conta      (admin)                cria profissional, equipe ou admin
//  redefinir_senha  (admin; nutri p/ famílias dos pacientes dela)
//  status           (admin)                ativa ou bloqueia uma conta
//  convite_criar    (nutri do paciente ou admin)   gera o link de convite da família
//  convite_info     (público)              o que a tela do convite precisa mostrar
//  convite_aceitar  (público ou logado)    cria/vincula a conta da família e registra o aceite do termo
// Não há cadastro aberto. O token do convite só existe no link; o banco guarda o hash.

// Endereço do site (muda quando o NeuroPaladar ganhar domínio próprio): variável NP_SITE_URL na função.
const ORIGEM = (Deno.env.get('NP_SITE_URL') ?? 'https://neuropaladar.vouti.com.br').replace(/\/+$/, '')
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status })

const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 120
const senhaOk = (s: string) => s.length >= 8 && s.length <= 100

async function sha256(texto: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto))
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
}
function novoToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const primeiroNome = (n: string | null | undefined) => (n ?? '').trim().split(/\s+/)[0] || ''

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const admin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { autoRefreshToken: false, persistSession: false } },
    )
    const body = await req.json()
    const action = String(body.action ?? '')

    // Quem chama (pode ser ninguém: convite_info e convite_aceitar são públicos)
    const bearer = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
    const { data: authData } = bearer ? await admin.auth.getUser(bearer) : { data: { user: null } }
    const user = authData?.user ?? null
    const { data: eu } = user
      ? await admin.from('np_perfis').select('papel, status, nome').eq('user_id', user.id).maybeSingle()
      : { data: null }
    const ativo = !!eu && eu.status === 'ativo'
    const ehAdmin = ativo && eu!.papel === 'admin'
    const ehProf = ativo && (eu!.papel === 'admin' || eu!.papel === 'profissional')

    // ------------------------------------------------------------------ convites (público)
    if (action === 'convite_info' || action === 'convite_aceitar') {
      const token = String(body.token ?? '').trim()
      if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return json({ valido: false, motivo: 'Link inválido.' })
      const hash = await sha256(token)
      const { data: conv } = await admin.from('np_convites')
        .select('token_hash, paciente_id, criado_por, nome_sugerido, expira_em, usado_em, revogado_em')
        .eq('token_hash', hash).maybeSingle()
      if (!conv) return json({ valido: false, motivo: 'Este convite não existe. Peça um novo link à nutricionista.' })
      if (conv.revogado_em) return json({ valido: false, motivo: 'Este convite foi cancelado. Peça um novo link à nutricionista.' })
      if (conv.usado_em) return json({ valido: false, motivo: 'Este convite já foi usado. Entre com o e-mail e a senha que você criou.' })
      if (new Date(conv.expira_em).getTime() < Date.now()) return json({ valido: false, motivo: 'Este convite venceu. Peça um novo link à nutricionista.' })

      const [{ data: pac }, { data: prof }] = await Promise.all([
        admin.from('np_pacientes').select('nome, ativo').eq('id', conv.paciente_id).maybeSingle(),
        admin.from('np_perfis').select('nome').eq('user_id', conv.criado_por).maybeSingle(),
      ])
      if (!pac || !pac.ativo) return json({ valido: false, motivo: 'Este convite não está mais ativo.' })

      if (action === 'convite_info') {
        return json({
          valido: true,
          crianca: primeiroNome(pac.nome),
          profissional: prof?.nome ?? 'sua nutricionista',
          nome_sugerido: conv.nome_sugerido ?? '',
          logado: user ? { email: user.email, temPerfil: !!eu } : null,
        })
      }

      // ---- aceitar
      if (body.aceite !== true) throw new Error('Para continuar, aceite o termo de uso e privacidade.')
      const parentesco = String(body.parentesco ?? '').trim().slice(0, 40) || null

      // reserva o convite primeiro (evita uso duplo)
      const { data: reservado } = await admin.from('np_convites')
        .update({ usado_em: new Date().toISOString() })
        .eq('token_hash', hash).is('usado_em', null).select('token_hash').maybeSingle()
      if (!reservado) return json({ valido: false, motivo: 'Este convite já foi usado.' }, 400)
      const desfazReserva = () => admin.from('np_convites').update({ usado_em: null, usado_por: null }).eq('token_hash', hash)

      let userId = ''
      let contaNova = false
      try {
        if (user) {
          // já logado (outro filho, ou conta de outro app Vouti): só vincula
          if (eu && eu.status !== 'ativo') throw new Error('Esta conta está bloqueada.')
          userId = user.id
          if (!eu) {
            const nome = String(body.nome ?? user.user_metadata?.full_name ?? '').trim()
            if (nome.length < 2) throw new Error('Informe seu nome.')
            const { error } = await admin.from('np_perfis').insert({
              user_id: userId, papel: 'familia', nome, email: user.email, aceite_termo_em: new Date().toISOString(),
            })
            if (error) throw new Error('Não foi possível criar o perfil.')
          }
        } else {
          const nome = String(body.nome ?? '').trim()
          const email = String(body.email ?? '').trim().toLowerCase()
          const senha = String(body.senha ?? '')
          if (nome.length < 2 || nome.length > 120) throw new Error('Informe seu nome completo.')
          if (!emailOk(email)) throw new Error('E-mail inválido.')
          if (!senhaOk(senha)) throw new Error('A senha precisa ter entre 8 e 100 caracteres.')
          const { data: criado, error } = await admin.auth.admin.createUser({
            email, password: senha, email_confirm: true, user_metadata: { full_name: nome },
          })
          if (error) {
            const m = (error.message ?? '').toLowerCase()
            if (m.includes('already') || m.includes('exists') || m.includes('registered')) {
              throw new Error('Este e-mail já tem conta. Entre com ele e abra o link do convite de novo.')
            }
            throw error
          }
          userId = criado.user.id
          contaNova = true
          const { error: pErr } = await admin.from('np_perfis').insert({
            user_id: userId, papel: 'familia', nome, email, aceite_termo_em: new Date().toISOString(),
          })
          if (pErr) throw new Error('Não foi possível criar o perfil.')
        }
        const { error: vErr } = await admin.from('np_vinculos').upsert(
          { paciente_id: conv.paciente_id, user_id: userId, parentesco },
          { onConflict: 'paciente_id,user_id', ignoreDuplicates: true },
        )
        if (vErr) throw new Error('Não foi possível vincular ao paciente.')
        await admin.from('np_convites').update({ usado_por: userId }).eq('token_hash', hash)
        return json({ success: true, contaNova, crianca: primeiroNome(pac.nome) })
      } catch (e) {
        await desfazReserva()
        // conta criada agora e não vinculada: remove para não ficar órfã
        if (contaNova && userId) await admin.auth.admin.deleteUser(userId)
        throw e
      }
    }

    // ------------------------------------------------------------------ daqui pra baixo, só logado
    if (!user || !ativo) throw new Error('Faça login para continuar.')

    if (action === 'convite_criar') {
      const pacienteId = String(body.paciente_id ?? '')
      const { data: pac } = await admin.from('np_pacientes').select('id, profissional_id, ativo').eq('id', pacienteId).maybeSingle()
      if (!pac || !pac.ativo) throw new Error('Paciente não encontrado.')
      if (!(ehAdmin || (ehProf && pac.profissional_id === user.id))) throw new Error('Só a nutricionista do paciente pode convidar a família.')
      const token = novoToken()
      const { error } = await admin.from('np_convites').insert({
        token_hash: await sha256(token),
        paciente_id: pacienteId,
        criado_por: user.id,
        nome_sugerido: String(body.nome_sugerido ?? '').trim().slice(0, 120) || null,
      })
      if (error) throw new Error('Não foi possível gerar o convite.')
      return json({ success: true, link: `${ORIGEM}/convite/${token}`, expira_em_dias: 14 })
    }

    if (action === 'criar_conta') {
      if (!ehAdmin) throw new Error('Só a administração cria contas.')
      const papel = String(body.papel ?? 'profissional')
      if (!['profissional', 'equipe', 'admin', 'atendente'].includes(papel)) throw new Error('Papel inválido.')
      const nome = String(body.nome ?? '').trim()
      const email = String(body.email ?? '').trim().toLowerCase()
      const senha = String(body.senha ?? '')
      if (nome.length < 2 || nome.length > 120) throw new Error('Informe o nome completo.')
      if (!emailOk(email)) throw new Error('E-mail inválido.')
      if (!senhaOk(senha)) throw new Error('A senha precisa ter entre 8 e 100 caracteres.')
      const extra = {
        telefone: String(body.telefone ?? '').trim().slice(0, 30) || null,
        registro_profissional: String(body.registro_profissional ?? '').trim().slice(0, 40) || null,
      }

      let userId: string
      let reaproveitada = false
      const { data: criado, error } = await admin.auth.admin.createUser({
        email, password: senha, email_confirm: true, user_metadata: { full_name: nome },
      })
      if (error) {
        const m = (error.message ?? '').toLowerCase()
        if (!m.includes('already') && !m.includes('exists') && !m.includes('registered')) throw error
        // conta que já existe em outro app Vouti: dá acesso, mas NÃO troca a senha
        const { data: lista } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
        const achado = lista?.users.find((u) => (u.email ?? '').toLowerCase() === email)
        if (!achado) throw new Error('E-mail já cadastrado, mas a conta não foi encontrada.')
        const { data: ja } = await admin.from('np_perfis').select('user_id').eq('user_id', achado.id).maybeSingle()
        if (ja) throw new Error('Esse e-mail já tem acesso ao NeuroPaladar.')
        userId = achado.id
        reaproveitada = true
      } else {
        userId = criado.user.id
      }
      const { error: pErr } = await admin.from('np_perfis').insert({ user_id: userId, papel, nome, email, criado_por: user.id, ...extra })
      if (pErr) {
        if (!reaproveitada) await admin.auth.admin.deleteUser(userId)
        throw new Error('Não foi possível criar o perfil.')
      }
      return json({ success: true, user_id: userId, reaproveitada })
    }

    if (action === 'redefinir_senha') {
      const alvo = String(body.user_id ?? '')
      const senha = String(body.senha ?? '')
      if (!senhaOk(senha)) throw new Error('A senha precisa ter entre 8 e 100 caracteres.')
      const { data: perfil } = await admin.from('np_perfis').select('papel').eq('user_id', alvo).maybeSingle()
      if (!perfil) throw new Error('Conta não encontrada no NeuroPaladar.')
      let pode = ehAdmin
      if (!pode && ehProf && perfil.papel === 'familia') {
        const { data: v } = await admin.from('np_vinculos')
          .select('paciente_id, np_pacientes!inner(profissional_id)').eq('user_id', alvo)
        // deno-lint-ignore no-explicit-any
        pode = (v ?? []).some((x: any) => x.np_pacientes?.profissional_id === user.id)
      }
      if (!pode) throw new Error('Você não pode redefinir a senha desta conta.')
      const { error } = await admin.auth.admin.updateUserById(alvo, { password: senha })
      if (error) throw error
      return json({ success: true })
    }

    if (action === 'status') {
      if (!ehAdmin) throw new Error('Só a administração muda o status de contas.')
      const alvo = String(body.user_id ?? '')
      if (!alvo || alvo === user.id) throw new Error('Operação inválida.')
      const status = body.status === 'bloqueado' ? 'bloqueado' : 'ativo'
      const { error } = await admin.from('np_perfis').update({ status }).eq('user_id', alvo)
      if (error) throw error
      return json({ success: true })
    }

    throw new Error('Ação desconhecida.')
  } catch (error) {
    console.error('np-contas:', (error as Error).message)
    return json({ error: (error as Error).message }, 400)
  }
})
