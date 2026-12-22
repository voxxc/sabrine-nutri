import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { admin, corsHeaders, json, quemChama } from '../_shared/wa.ts'
import { carregarPerfil, contextoAgenda, dentroDoHorario, descreverAcao, extrairTriagem, preenchido, registrarUso, responder, type Fala } from '../_shared/ia.ts'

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

    const canalId = String(body.canal_id ?? '')
    const publico = body.publico === 'outros' ? 'outros' : 'lead'
    const { data: canal } = await db.from('wa_canais').select('id, nome').eq('id', canalId).maybeSingle()
    if (!canal) return json({ error: 'Escolha um número.' }, 400)
    const historico = (Array.isArray(body.historico) ? body.historico : [])
      .filter((f: any) => f && (f.de === 'cliente' || f.de === 'ia') && typeof f.texto === 'string' && f.texto.trim())
      .slice(-20).map((f: any) => ({ de: f.de, texto: String(f.texto).slice(0, 1500) })) as Fala[]
    if (!historico.length || historico[historico.length - 1].de !== 'cliente') return json({ error: 'Escreva uma mensagem como cliente.' }, 400)

    const p = await carregarPerfil(db, canal.id, publico)
    if (!preenchido(p)) return json({ error: `A IA deste número para "${publico === 'lead' ? 'Leads' : 'Outros'}" está em branco. Preencha a persona ou o objetivo em Equipe › WhatsApp › IA.` }, 400)
    const avisos: string[] = []
    if (!p.ligada) avisos.push(publico === 'lead'
      ? 'Este público está DESLIGADO: na vida real a IA só responderia se alguém ligasse a IA nesta conversa.'
      : 'Em "Outros" a IA nunca responde sozinha: só quando alguém liga a IA na conversa.')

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
