import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { admin, evo, gravarMensagem, iguais } from '../_shared/wa.ts'
import { carregarPerfil, dentroDoHorario, enviarDaIa } from '../_shared/ia.ts'
import { deSp, sp, textoLongo } from '../_shared/agenda.ts'

// Rotinas da IA de atendimento, chamadas pelo cron da VPS a cada 5 min (infra/supabase/rotinas-ia.sh),
// com a service role no Authorization. Só age em número de WhatsApp (Evolution) conectado.
//  1) véspera: consulta agendada para amanhã → "Podemos confirmar?" (uma vez, das 9h às 19h);
//     a resposta da família a IA lê e marca como confirmada (##CONFIRMOU##) — ou a equipe marca na Agenda.
//  2) lembrete: família parou de responder há N horas (configurado por número em Equipe › WhatsApp › IA)
//     → manda a mensagem de lembrete uma vez por silêncio, dentro do horário da IA.
//  0) follow-up: mensagens programadas pela equipe (wa_programadas) que chegaram no horário.

type Canal = { id: string; tipo: string; status: string; instancia: string | null }

serve(async (req) => {
  const tok = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!tok || !iguais(tok, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')) return new Response('não autorizado', { status: 401 })
  const db = admin()
  const feito = { programadas: 0, vespera: 0, lembretes: 0, erros: 0 }
  const { data: cs } = await db.from('wa_canais').select('id, tipo, status, instancia').eq('tipo', 'evolution').eq('status', 'conectado')
  const canais = (cs ?? []) as Canal[]
  if (!canais.length) return Response.json(feito)
  const porId = new Map(canais.map((c) => [c.id, c]))

  // ---------------------------------------------------------------- 0) follow-up programado
  const { data: progs } = await db.from('wa_programadas').select('id, texto, criado_por, conversa_id, wa_conversas(id, telefone, nao_lidas, canal_id)')
    .eq('status', 'pendente').lte('enviar_em', new Date().toISOString()).order('enviar_em').limit(50)
  for (const pg of progs ?? []) {
    const conv = (pg as any).wa_conversas
    const canal = conv ? porId.get(conv.canal_id) : null
    if (!conv || !canal) {
      await db.from('wa_programadas').update({ status: 'erro', erro: 'O número desta conversa não está conectado (só número por QR envia programada).' }).eq('id', pg.id)
      feito.erros++; continue
    }
    try {
      await db.from('wa_programadas').update({ status: 'enviada', enviada_em: new Date().toISOString() }).eq('id', pg.id).eq('status', 'pendente')
      const r = await evo(`/message/sendText/${canal.instancia}`, { method: 'POST', body: JSON.stringify({ number: conv.telefone, text: pg.texto }) })
      const g = await gravarMensagem(db, canal.id, conv, { direcao: 'saida', tipo: 'texto', texto: pg.texto, externo_id: r?.key?.id ?? null, status: 'enviada', origem: 'crm', enviado_por: pg.criado_por })
      if (g.repetida && g.id) await db.from('wa_mensagens').update({ origem: 'crm', enviado_por: pg.criado_por }).eq('id', g.id)
      feito.programadas++
    } catch (e) {
      await db.from('wa_programadas').update({ status: 'erro', erro: String((e as Error).message).slice(0, 300) }).eq('id', pg.id)
      feito.erros++
    }
  }

  // ---------------------------------------------------------------- 1) véspera
  const agora = new Date(); const s = sp(agora)
  if (s.h >= 9 && s.h < 19) {
    const de = deSp(s.ano, s.mes, s.dia + 1, 0, 0), ate = deSp(s.ano, s.mes, s.dia + 2, 0, 0)
    const { data: ks } = await db.from('crm_consultas').select('id, contato_id, inicio, crm_contatos(nome, crianca_nome)')
      .eq('status', 'agendada').is('confirmacao_enviada_em', null).is('confirmada_em', null)
      .gte('inicio', de.toISOString()).lt('inicio', ate.toISOString())
    for (const k of ks ?? []) {
      try {
        const { data: convs } = await db.from('wa_conversas').select('id, telefone, nao_lidas, canal_id')
          .eq('contato_id', k.contato_id).in('canal_id', canais.map((c) => c.id)).order('ultima_em', { ascending: false, nullsFirst: false }).limit(1)
        const conv = convs?.[0]; if (!conv) continue
        const canal = porId.get(conv.canal_id)!
        const p = await carregarPerfil(db, canal.id, 'lead')
        if (!p.confirmar_vespera) continue
        const ct = (k as any).crm_contatos ?? {}
        const nome = String(ct.nome ?? '').trim().split(/\s+/)[0]
        const quem = ct.crianca_nome ? ` de ${String(ct.crianca_nome).trim().split(/\s+/)[0]}` : ''
        const texto = `Oi${nome && !/^whatsapp$/i.test(nome) ? `, ${nome}` : ''}! Tudo bem? Passando para confirmar a consulta${quem} com a Sabrine amanhã, ${textoLongo(new Date(k.inicio))}. Podemos confirmar?`
        // marca antes de mandar: se der erro no envio, não fica mandando de novo a cada 15 min
        await db.from('crm_consultas').update({ confirmacao_enviada_em: new Date().toISOString() }).eq('id', k.id)
        await enviarDaIa(db, canal, conv, texto)
        feito.vespera++
      } catch (e) { feito.erros++; console.error('véspera', (e as Error).message) }
    }
  }

  // ---------------------------------------------------------------- 2) lembrete de quem sumiu
  const { data: perfis } = await db.from('wa_ia').select('canal_id, publico').not('lembrete_horas', 'is', null).in('canal_id', canais.map((c) => c.id))
  for (const pf of perfis ?? []) {
    const canal = porId.get(pf.canal_id)!
    const p = await carregarPerfil(db, canal.id, pf.publico)
    if (!p.lembrete_horas || !p.lembrete_msg.trim() || !dentroDoHorario(p)) continue
    const limite = new Date(Date.now() - p.lembrete_horas * 3_600_000).toISOString()
    const { data: convs } = await db.from('wa_conversas').select('id, telefone, nao_lidas, contato_id, modo, ultima_em, ultima_entrada_em, lembrete_em')
      .eq('canal_id', canal.id).eq('situacao', 'aberta').lt('ultima_em', limite).not('ultima_entrada_em', 'is', null).limit(200)
    for (const c of convs ?? []) {
      try {
        if (!(new Date(c.ultima_em) > new Date(c.ultima_entrada_em))) continue // a última foi da família: é a clínica que deve
        if (c.lembrete_em && new Date(c.lembrete_em) > new Date(c.ultima_entrada_em)) continue // já lembrou neste silêncio
        if (Date.now() - new Date(c.ultima_em).getTime() > 7 * 86_400_000) continue // muito antigo: não incomoda
        // mesmo público e mesma regra de quem a IA atende
        let publico: 'lead' | 'outros' = 'outros'; let aberta = true
        if (c.contato_id) {
          const { data: ct } = await db.from('crm_contatos').select('funil_id, arquivado_em, etapa_id, crm_etapas(tipo, nome)').eq('id', c.contato_id).maybeSingle()
          if (ct?.funil_id && !ct.arquivado_em) publico = 'lead'
          const et = (ct as any)?.crm_etapas
          if (et && (et.tipo !== 'aberta' || /consulta (agendada|realizada)/i.test(et.nome))) aberta = false
        }
        if (publico !== pf.publico || !aberta) continue
        if (!(publico === 'lead' ? (p.ligada || c.modo === 'ia') : c.modo === 'ia')) continue
        await db.from('wa_conversas').update({ lembrete_em: new Date().toISOString() }).eq('id', c.id)
        await enviarDaIa(db, canal, c, p.lembrete_msg.trim())
        feito.lembretes++
      } catch (e) { feito.erros++; console.error('lembrete', (e as Error).message) }
    }
  }
  return Response.json(feito)
})
