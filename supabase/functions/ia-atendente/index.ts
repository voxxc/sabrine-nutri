import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { admin, corsHeaders, json, quemChama } from '../_shared/wa.ts'
import { carregarPerfil, contextoAgenda, perfilPadrao, type PerfilIa, dentroDoHorario, descreverAcao, executarAcoes, extrairTriagem, preenchido, registrarUso, responder, TEXTO_HORARIO_OCUPADO, type Fala } from '../_shared/ia.ts'
import type { Treino } from '../_shared/agenda.ts'

// Atendimento IA — simulador (CRM › Simulador da IA): a pessoa da equipe finge ser o cliente e vê
// como a IA responderia naquele número × público. NÃO manda nada pelo WhatsApp e não grava conversa.
//  simular {canal_id, publico: 'lead'|'outros', historico: [{de:'cliente'|'ia', texto}], ignorar_horario?, sessao, voltar_para?}
//   → { texto, humano, fora_horario, aviso?, triagem?, consultas, provedor, modelo }
// Marcar consulta: vai para a agenda de TESTE (ia_treino_consultas), que nunca se mistura com crm_consultas.
//  sessao = a conversa simulada; consultas = as consultas de teste dela depois da resposta;
//  voltar_para = refazer uma resposta: devolve a agenda da sessão ao estado de antes dela.
// Avisos dizem o que aconteceria de verdade (ex.: público desligado = na vida real ela não responderia).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const COLS = 'id, crianca_nome, inicio, duracao_min, tipo, status, confirmada_em'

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

    if (!UUID.test(String(body.sessao ?? ''))) return json({ error: 'Atualize a página para usar a versão nova do simulador.' }, 400)
    const treino: Treino = { sessao: String(body.sessao), userId: eu.id }
    if (Array.isArray(body.voltar_para)) {
      await db.from('ia_treino_consultas').delete().eq('sessao', treino.sessao)
      const linhas = body.voltar_para.slice(0, 20).filter((k: any) => k && !Number.isNaN(Date.parse(k.inicio))).map((k: any) => ({
        sessao: treino.sessao, criado_por: eu.id, crianca_nome: typeof k.crianca_nome === 'string' ? k.crianca_nome.slice(0, 120) : null,
        inicio: k.inicio, duracao_min: Number(k.duracao_min) || 60, tipo: k.tipo, status: k.status, confirmada_em: k.confirmada_em ?? null,
      }))
      if (linhas.length) { const { error } = await db.from('ia_treino_consultas').insert(linhas); if (error) throw new Error('Não foi possível desfazer a consulta de teste.') }
    }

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

    // a triagem lê a conversa ao mesmo tempo que a IA responde (a pessoa não espera duas vezes)
    const [r, t2] = await Promise.all([
      responder(db, p, historico, await contextoAgenda(db, p, null, treino)),
      body.com_triagem ? extrairTriagem(db, historico).catch((e) => { console.error('triagem simulador', (e as Error).message); return null }) : Promise.resolve(null),
    ])
    await registrarUso(db, r, 'atendimento_simulador', eu.id)
    if (t2) await registrarUso(db, t2.uso, 'triagem_simulador', eu.id)
    let texto = r.texto, humano = r.humano
    if (r.acoes.length) {
      const falhas = await executarAcoes(db, null, r.acoes, treino)
      if (falhas.includes('horario')) { texto = TEXTO_HORARIO_OCUPADO; humano = true; avisos.push('A IA tentou um horário que não está livre: o sistema não deixou marcar.') }
      else if (!falhas.length) for (const a of r.acoes) avisos.push(`Agenda de teste: a IA acabou de ${descreverAcao(a)}.`)
    }
    if (t2?.triagem.crianca_nome) await db.from('ia_treino_consultas').update({ crianca_nome: t2.triagem.crianca_nome }).eq('sessao', treino.sessao)
    if (humano) avisos.push('Aqui a IA passaria a conversa para uma pessoa da equipe (e pararia de responder).')
    const { data: consultas } = await db.from('ia_treino_consultas').select(COLS).eq('sessao', treino.sessao).order('created_at')
    return json({ texto, humano, fora_horario: false, aviso: avisos.join(' ') || null, triagem: t2?.triagem ?? null, consultas: consultas ?? [], provedor: r.provedor, modelo: r.modelo })
  } catch (e) {
    console.error('ia-atendente', e)
    return json({ error: (e as Error).message ?? 'Erro inesperado.' }, 400)
  }
})
