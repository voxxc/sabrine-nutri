import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { admin, corsHeaders, json, quemChama } from '../_shared/wa.ts'
import { carregarPerfil, contextoAgenda, perfilPadrao, type PerfilIa, dentroDoHorario, descreverAcao, extrairTriagem, preenchido, registrarUso, responder, type Fala } from '../_shared/ia.ts'

// Atendimento IA — simulador (CRM › Simulador da IA): a pessoa da equipe finge ser o cliente e vê
// como a IA responderia naquele número × público. NÃO manda nada pelo WhatsApp e não grava conversa.
//  simular {canal_id, publico: 'lead'|'outros', historico: [{de:'cliente'|'ia', texto}], ignorar_horario?}
//   → { texto, humano, fora_horario, aviso?, triagem?, provedor, modelo }
// Marcar consulta: o simulador mostra o que a IA faria na agenda, mas NÃO marca nada.
// Avisos dizem o que aconteceria de verdade (ex.: público desligado = na vida real ela não responderia).

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const db = admin()
  try {
    const eu = await quemChama(db, req)
    if (!eu?.crm) return json({ error: 'Faça login com uma conta da equipe.' }, 401)
    const body = await req.json().catch(() => ({}))
    if (body.action !== 'simular') return json({ error: 'Ação desconhecida.' }, 400)

    // O simulador funciona SEM número: sem número (ou com a IA do número em branco) usa o comportamento padrão
    // da clínica. A pessoa ainda pode testar outro comportamento (persona/objetivo) sem salvar nada.
    const canalId = String(body.canal_id ?? '')
    const publico = body.publico === 'outros' ? 'outros' : 'lead'
    const { data: canal } = canalId ? await db.from('wa_canais').select('id, nome').eq('id', canalId).maybeSingle() : { data: null }
    const historico = (Array.isArray(body.historico) ? body.historico : [])
      .filter((f: any) => f && (f.de === 'cliente' || f.de === 'ia') && typeof f.texto === 'string' && f.texto.trim())
      .slice(-20).map((f: any) => ({ de: f.de, texto: String(f.texto).slice(0, 1500) })) as Fala[]
    if (!historico.length || historico[historico.length - 1].de !== 'cliente') return json({ error: 'Escreva uma mensagem como cliente.' }, 400)

    const avisos: string[] = []
    let p: PerfilIa = canal ? await carregarPerfil(db, canal.id, publico) : perfilPadrao()
    if (canal && !preenchido(p)) p = { ...perfilPadrao(), ...Object.fromEntries(Object.entries(p).filter(([k]) => k === 'agendar' || k === 'confirmar_vespera')) } as PerfilIa
    const t = body.teste && typeof body.teste === 'object' ? body.teste : null
    if (t) {
      p = { ...p, sempre: true }
      for (const k of ['persona', 'objetivo', 'passar_humano'] as const) if (typeof t[k] === 'string') p[k] = String(t[k]).slice(0, 4000)
    }
    if (!preenchido(p)) p = { ...p, persona: perfilPadrao().persona, objetivo: perfilPadrao().objetivo }

    if (!body.ignorar_horario && !dentroDoHorario(p)) {
      const msg = p.fora_horario_msg.trim()
      return json({
        texto: msg || null, humano: false, fora_horario: true,
        aviso: [...avisos, msg ? 'Fora do horário: ela manda só a mensagem de fora do horário (uma vez).' : 'Fora do horário e sem mensagem de fora do horário: ela não responderia nada.'].join(' '),
      })
    }

    const r = await responder(db, p, historico, await contextoAgenda(db, p, null))
    await registrarUso(db, r, 'atendimento_simulador', eu.id)
    for (const a of r.acoes) avisos.push(`Na vida real a IA iria ${descreverAcao(a)} na agenda (o simulador não marca nada).`)
    if (r.humano) avisos.push('Aqui a IA passaria a conversa para uma pessoa da equipe (e pararia de responder).')
    let triagem = null
    if (body.com_triagem) {
      try { const t = await extrairTriagem(db, [...historico, { de: 'ia', texto: r.texto }]); if (t) { triagem = t.triagem; await registrarUso(db, t.uso, 'triagem_simulador', eu.id) } }
      catch (e) { console.error('triagem simulador', (e as Error).message) }
    }
    return json({ texto: r.texto, humano: r.humano, fora_horario: false, aviso: avisos.join(' ') || null, triagem, provedor: r.provedor, modelo: r.modelo })
  } catch (e) {
    console.error('ia-atendente', e)
    return json({ error: (e as Error).message ?? 'Erro inesperado.' }, 400)
  }
})
