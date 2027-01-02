// Simulador da IA: a pessoa da equipe finge ser o cliente e vê a IA atendendo, com a configuração real
// do número × público (Equipe › WhatsApp › IA). Nada vai para o WhatsApp e nada é gravado como conversa.
// Treino: quando a IA marca consulta, ela vai para a agenda de TESTE (ia_treino_consultas), que aparece na Agenda
// com a etiqueta "Teste"; e cada resposta pode ser corrigida (ia_licoes), o que a IA passa a seguir sempre.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bot, CalendarCheck, ChevronDown, FlaskConical, KeyRound, PencilLine, RotateCcw, SendHorizontal, UserRound } from 'lucide-react';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { carregarLicoes, JanelaLicao, ListaLicoes, type Licao } from './CrmLicoesIa';
import { chamarFuncao, crm, OBJETIVO_ROTULO, type CrmObjetivo } from './crmClient';
import { confirmar } from '@/lib/dialogo';

type Canal = { id: string; nome: string; telefone: string | null; tipo: string };
type ConsultaTeste = { id: string; crianca_nome: string | null; inicio: string; duracao_min: number; tipo: string; status: 'agendada' | 'cancelada'; confirmada_em: string | null };
/** consultas = a agenda de teste desta conversa DEPOIS da fala (serve para desfazer ao refazer uma resposta) */
type Fala = { de: 'cliente' | 'ia' | 'aviso'; texto: string; em: Date; consultas?: ConsultaTeste[]; mudouAgenda?: boolean };
type Triagem = { parentesco: string | null; crianca_nome: string | null; crianca_idade: string | null; cidade: string | null; objetivo: CrmObjetivo | null; objetivo_detalhe: string | null; encaminhado_por: string | null; modalidade: string | null; resumo: string | null };
type Resp = { texto: string | null; humano: boolean; fora_horario: boolean; aviso: string | null; triagem?: Triagem | null; consultas?: ConsultaTeste[]; provedor?: string; modelo?: string };

// Comportamento padrão da clínica (o mesmo do servidor): o simulador funciona sem número e sem nada configurado.
const PADRAO = {
  persona: 'Você é a assistente virtual da Sabrine Nutri, clínica da nutricionista Sabrine Zambiazi. Fala de um jeito leve, acolhedor e direto, como uma boa recepcionista no WhatsApp.',
  objetivo: 'Acolher a família, entender quem é a criança (nome e idade) e o que procuram, explicar como funciona a primeira consulta e os valores, e oferecer os horários livres para marcar.',
  passar_humano: 'Dúvida de saúde da criança, pedido de desconto ou convênio, reclamação, ou quando a família pedir para falar com uma pessoa.',
};
type Comportamento = typeof PADRAO;
const ROT_PROV: Record<string, string> = { gemini: 'Gemini', openai: 'OpenAI', deepseek: 'DeepSeek' };

const hora = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

// a conversa simulada fica guardada neste navegador: dá para ir ver a Agenda e voltar de onde parou
const GUARDA = 'sim-ia-conversa';
type Guardado = { sessao: string; canalId: string; publico: 'lead' | 'outros'; falas: Fala[]; triagem: Triagem | null; passou: boolean };
const lerGuardado = (): Guardado | null => {
  try {
    const g = JSON.parse(localStorage.getItem(GUARDA) ?? 'null') as Guardado | null;
    return g?.sessao && Array.isArray(g.falas) ? { ...g, falas: g.falas.map((f) => ({ ...f, em: new Date(f.em) })) } : null;
  } catch { return null; }
};
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace('.', '');
const linkDia = (iso: string) => { const d = new Date(iso); return `/crm/agenda?dia=${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const marcadas = (l?: ConsultaTeste[]) => (l ?? []).filter((k) => k.status === 'agendada');

export const CrmSimuladorIa = () => {
  const { ehAdmin } = useNpAuth();
  const [params] = useSearchParams();
  const [canais, setCanais] = useState<Canal[] | null>(null);
  const [guardado] = useState(() => (params.get('canal') || params.get('publico') ? null : lerGuardado()));
  const [sessao, setSessao] = useState(() => guardado?.sessao ?? crypto.randomUUID());
  const [canalId, setCanalId] = useState(params.get('canal') ?? guardado?.canalId ?? '');
  const [publico, setPublico] = useState<'lead' | 'outros'>(params.get('publico') === 'outros' ? 'outros' : guardado?.publico ?? 'lead');
  const [ignorarHorario, setIgnorarHorario] = useState(true);
  const [falas, setFalas] = useState<Fala[]>(() => guardado?.falas ?? []);
  const [texto, setTexto] = useState('');
  const [pensando, setPensando] = useState(false);
  const [passou, setPassou] = useState(() => guardado?.passou ?? false);
  const [info, setInfo] = useState('');
  const [triagem, setTriagem] = useState<Triagem | null>(() => guardado?.triagem ?? null);
  const [licoes, setLicoes] = useState<Licao[]>([]);
  const [corrigindo, setCorrigindo] = useState<number | null>(null);
  const [testes, setTestes] = useState<{ id: string }[]>([]); // todas as consultas de teste que estão na agenda
  const [semHorarios, setSemHorarios] = useState(false);
  const vez = useRef(0); // "Recomeçar" no meio de uma resposta: a resposta antiga é descartada
  const [comp, setComp] = useState<Comportamento>(PADRAO);
  const [verComp, setVerComp] = useState(false);
  const [semChave, setSemChave] = useState<string | null>(null);
  const fim = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void crm.from('wa_canais').select('id, nome, telefone, tipo').in('tipo', ['evolution', 'meta']).order('created_at')
      .then(({ data }: { data: Canal[] | null }) => {
        setCanais(data ?? []);
      });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // chave do provedor de IA escolhido (sem chave, nenhuma IA responde)
  useEffect(() => {
    void Promise.all([
      crm.from('crm_ajustes').select('ia_provedor').maybeSingle(),
      chamarFuncao<{ chaves: { nome: string }[] }>('crm-ajustes', { action: 'chaves' }),
    ]).then(([a, k]: [{ data: { ia_provedor: string } | null }, { data?: { chaves: { nome: string }[] }; error?: string }]) => {
      const prov = a.data?.ia_provedor ?? 'gemini';
      if (k.data && !k.data.chaves.some((c) => c.nome === prov)) setSemChave(prov);
    });
  }, []);
  // comportamento do número escolhido (em branco = padrão da clínica); pode ser mudado aqui só para testar
  useEffect(() => {
    if (!canalId) { setComp(PADRAO); return; }
    void crm.from('wa_ia').select('persona, objetivo, passar_humano').eq('canal_id', canalId).eq('publico', publico).maybeSingle()
      .then(({ data }: { data: Comportamento | null }) => setComp(data && (data.persona.trim() || data.objetivo.trim())
        ? { persona: data.persona, objetivo: data.objetivo, passar_humano: data.passar_humano } : PADRAO));
  }, [canalId, publico]);
  useEffect(() => { fim.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [falas, pensando]);

  useEffect(() => {
    try { localStorage.setItem(GUARDA, JSON.stringify({ sessao, canalId, publico, falas, triagem, passou } satisfies Guardado)); } catch { /* sem espaço: só não guarda */ }
  }, [sessao, canalId, publico, falas, triagem, passou]);
  const contarTestes = useCallback(async () => {
    const { data } = await crm.from('ia_treino_consultas').select('id').eq('status', 'agendada');
    setTestes((data ?? []) as { id: string }[]);
  }, []);
  useEffect(() => {
    void contarTestes();
    void carregarLicoes().then(setLicoes);
    void crm.from('ges_horarios').select('id').limit(1).then(({ data }: { data: unknown[] | null }) => setSemHorarios(!!data && data.length === 0));
  }, [contarTestes]);

  const canal = useMemo(() => canais?.find((c) => c.id === canalId) ?? null, [canais, canalId]);
  const recomecar = () => { vez.current++; setPensando(false); setSessao(crypto.randomUUID()); setCorrigindo(null); setFalas([]); setPassou(false); setInfo(''); setTexto(''); setTriagem(null); };

  /** Pede a resposta da IA para a conversa que termina na última mensagem do cliente. */
  const pedir = async (novas: Fala[], voltarPara?: ConsultaTeste[]) => {
    const minha = ++vez.current;
    setFalas(novas); setPensando(true);
    const antes = voltarPara ?? [...novas].reverse().find((f) => f.consultas)?.consultas ?? [];
    const historico = novas.filter((f) => f.de !== 'aviso').map((f) => ({ de: f.de, texto: f.texto }));
    const { data, error } = await chamarFuncao<Resp>('ia-atendente', {
      action: 'simular', canal_id: canalId, publico, historico, ignorar_horario: ignorarHorario, com_triagem: true, teste: comp, sessao,
      ...(voltarPara ? { voltar_para: voltarPara } : {}),
    });
    if (vez.current !== minha) return;
    setPensando(false);
    if (error || !data) { setFalas([...novas, { de: 'aviso', texto: error ?? 'Sem resposta.', em: new Date() }]); return; }
    const extra: Fala[] = [];
    const consultas = data.consultas ?? antes;
    const mudouAgenda = marcadas(consultas).map((k) => k.inicio).join() !== marcadas(antes).map((k) => k.inicio).join();
    if (data.texto) extra.push({ de: 'ia', texto: data.texto, em: new Date(), consultas, mudouAgenda });
    // consulta marcada ou remarcada já aparece no cartão embaixo da resposta: não repete em aviso
    if (data.aviso && !(mudouAgenda && marcadas(consultas).length && !data.humano)) extra.push({ de: 'aviso', texto: data.aviso, em: new Date() });
    if (data.humano) setPassou(true);
    setFalas([...novas, ...extra]);
    if (data.provedor) setInfo(`${ROT_PROV[data.provedor] ?? data.provedor} · ${data.modelo}`);
    if (data.triagem) setTriagem(data.triagem);
    void contarTestes();
  };
  const enviar = async () => {
    const t = texto.trim();
    if (!t || pensando) return;
    const novas: Fala[] = [...falas, { de: 'cliente', texto: t, em: new Date() }];
    setTexto('');
    if (passou) {
      setFalas([...novas, { de: 'aviso', texto: 'A conversa já foi passada para a equipe: a IA não responde mais. Clique em "Recomeçar" para testar de novo.', em: new Date() }]);
      return;
    }
    await pedir(novas);
  };
  /** Refaz a resposta i: a conversa volta para antes dela, e a agenda de teste também. */
  const refazer = (i: number) => {
    const ate = falas.slice(0, i);
    while (ate.length && ate[ate.length - 1].de !== 'cliente') ate.pop();
    if (!ate.length) return;
    setPassou(false);
    void pedir(ate, [...ate].reverse().find((f) => f.consultas)?.consultas ?? []);
  };
  const perguntaDe = (i: number) => [...falas.slice(0, i)].reverse().find((f) => f.de === 'cliente')?.texto ?? '';
  const limparTestes = async () => {
    if (!await confirmar(`Apagar ${testes.length === 1 ? 'a consulta de teste' : `as ${testes.length} consultas de teste`} da agenda? As consultas de verdade não mudam.`)) return;
    const { error } = await crm.from('ia_treino_consultas').delete().not('id', 'is', null);
    if (error) { setFalas((l) => [...l, { de: 'aviso', texto: 'Não foi possível apagar as consultas de teste.', em: new Date() }]); return; }
    setTestes([]); recomecar();
  };

  return (
    <div className="sim">
      <header className="sim-topo">
        <div>
          <h1><FlaskConical aria-hidden="true" /> Simulador da IA</h1>
          <p>Você é o cliente. A IA responde com o comportamento abaixo (o do número escolhido ou o padrão da clínica). <b>Nada vai para o WhatsApp.</b> Se vocês combinarem um horário, ela marca na Agenda como teste.</p>
        </div>
        <Link className="cx-btn vazado" to="/crm/config/equipe">Configurar a IA (Equipe › WhatsApp › IA)</Link>
      </header>

      {semChave && (
        <p className="sim-sem-chave"><KeyRound aria-hidden="true" /> Falta a chave do {ROT_PROV[semChave] ?? semChave}: sem ela nenhuma IA responde, nem aqui nem no WhatsApp.
          <Link className="cx-btn cheio" to={`/crm/config/integracoes?aba=${semChave}`}>Cadastrar a chave</Link></p>
      )}
      <div className="sim-grade">
        <aside className="sim-lado">
          <label className="cx-campo"><span>Número</span>
            <select className="cx-input" value={canalId} onChange={(e) => { setCanalId(e.target.value); recomecar(); }}>
              <option value="">Sem número (padrão da clínica)</option>
              {canais?.map((c) => <option key={c.id} value={c.id}>{c.nome}{c.tipo === 'meta' ? ' (oficial)' : ''}</option>)}
            </select>
          </label>
          <div className="cx-campo"><span>Você está fingindo ser</span>
            <div className="sim-seg" role="group">
              <button type="button" aria-pressed={publico === 'lead'} className={publico === 'lead' ? 'sel' : ''} onClick={() => { setPublico('lead'); recomecar(); }}>Lead do funil</button>
              <button type="button" aria-pressed={publico === 'outros'} className={publico === 'outros' ? 'sel' : ''} onClick={() => { setPublico('outros'); recomecar(); }}>Outro contato</button>
            </div>
          </div>
          <div className="sim-comp">
            <button type="button" className="sim-comp-topo" aria-expanded={verComp} onClick={() => setVerComp((v) => !v)}>
              <span>Comportamento da IA (só para testar)</span><ChevronDown className={verComp ? 'virado' : ''} />
            </button>
            {verComp && (
              <>
                <label className="cx-campo"><span>Persona</span><textarea className="cx-input" rows={3} value={comp.persona} onChange={(e) => setComp({ ...comp, persona: e.target.value })} /></label>
                <label className="cx-campo"><span>Objetivo</span><textarea className="cx-input" rows={3} value={comp.objetivo} onChange={(e) => setComp({ ...comp, objetivo: e.target.value })} /></label>
                <label className="cx-campo"><span>Quando passar para a equipe</span><textarea className="cx-input" rows={2} value={comp.passar_humano} onChange={(e) => setComp({ ...comp, passar_humano: e.target.value })} /></label>
                <p className="sim-dica">Mudar aqui não salva nada: serve para ver como a IA se comporta. Gostou? Salve em Equipe › WhatsApp › IA.</p>
              </>
            )}
          </div>
          <label className="sim-check"><input type="checkbox" checked={ignorarHorario} onChange={(e) => setIgnorarHorario(e.target.checked)} /> Ignorar o horário de atendimento</label>
          <p className="sim-dica">Desmarque para ver o que acontece agora, de verdade: fora do horário a IA só manda a mensagem de fora do horário.</p>
          <button type="button" className="cx-btn vazado" onClick={recomecar}><RotateCcw className="eqw-ico" /> Recomeçar conversa</button>
          <div className="sim-triagem sim-agenda">
            <b>Agenda de teste</b>
            <p className="sim-dica">{semHorarios
              ? 'Os horários da Sabrine ainda não foram cadastrados: no treino a IA oferece segunda a sexta, das 8h às 12h e das 13h30 às 18h.'
              : 'A IA oferece os horários livres da agenda da clínica.'}</p>
            {testes.length > 0 && (
              <div className="sim-agenda-acoes">
                <span>{testes.length} {testes.length === 1 ? 'consulta de teste marcada' : 'consultas de teste marcadas'}</span>
                <button type="button" className="cx-btn vazado crm-apagar" onClick={() => void limparTestes()}>Apagar testes</button>
              </div>
            )}
          </div>
          {info && <p className="sim-dica">Respondendo com: {info}</p>}
          <p className="sim-dica">Ideias de teste: “Quanto custa a consulta?”, “Meu filho de 3 anos só come arroz”, “Quero marcar para a semana que vem”, “Quero falar com a Sabrine”.</p>
          {triagem && (
            <div className="sim-triagem">
              <b>Triagem que a IA preencheria</b>
              <dl>
                {([
                  ['Quem fala', triagem.parentesco], ['Criança', [triagem.crianca_nome, triagem.crianca_idade].filter(Boolean).join(', ') || null],
                  ['Objetivo', triagem.objetivo ? OBJETIVO_ROTULO[triagem.objetivo] : null], ['Detalhe', triagem.objetivo_detalhe],
                  ['Encaminhado por', triagem.encaminhado_por], ['Cidade', triagem.cidade], ['Atendimento', triagem.modalidade], ['Resumo', triagem.resumo],
                ] as [string, string | null][]).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
              </dl>
            </div>
          )}
        </aside>

        <section className="sim-fone" aria-label="Conversa simulada">
          <div className="sim-fone-topo">
            <span className="sim-ava"><Bot aria-hidden="true" /></span>
            <div><b>{canal?.nome ?? 'Sabrine Nutri'}</b><small>{pensando ? 'digitando…' : passou ? 'com a equipe' : 'IA atendendo'}</small></div>
          </div>
          <div className="sim-msgs">
            {falas.length === 0 && <p className="sim-vazio"><UserRound aria-hidden="true" /> Escreva como se fosse uma mãe ou um pai chegando pelo WhatsApp.</p>}
            {falas.map((f, i) => f.de === 'aviso'
              ? <p key={i} className="sim-aviso">{f.texto}</p>
              : (
                <Fragment key={i}>
                  <div className={`sim-bolha ${f.de === 'cliente' ? 'eu' : 'ela'}`}>
                    <span>{f.texto}</span><time>{hora(f.em)}</time>
                  </div>
                  {f.mudouAgenda && marcadas(f.consultas).slice(-1).map((k) => (
                    <Link key={k.id} className="sim-consulta" to={linkDia(k.inicio)}>
                      <CalendarCheck aria-hidden="true" />
                      <span><b>Consulta de teste marcada</b><small>{[k.crianca_nome, quando(k.inicio)].filter(Boolean).join(' · ')}</small></span>
                      <em>Ver na agenda</em>
                    </Link>
                  ))}
                  {f.de === 'ia' && ehAdmin && !pensando && (
                    <button type="button" className="sim-corrigir" onClick={() => setCorrigindo(i)}><PencilLine aria-hidden="true" /> Corrigir</button>
                  )}
                </Fragment>
              ))}
            {pensando && <div className="sim-bolha ela sim-digitando"><span><i /><i /><i /></span></div>}
            <div ref={fim} />
          </div>
          <form className="sim-compor" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
            <textarea rows={1} value={texto} placeholder="Mensagem (você é o cliente)" onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void enviar(); } }} />
            <button type="submit" aria-label="Enviar" disabled={!texto.trim() || pensando}><SendHorizontal aria-hidden="true" /></button>
          </form>
        </section>
      </div>
      <ListaLicoes licoes={licoes} podeEditar={ehAdmin} aoMudar={setLicoes} />
      {corrigindo != null && falas[corrigindo] && (
        <JanelaLicao pergunta={perguntaDe(corrigindo)} resposta={falas[corrigindo].texto} aoFechar={() => setCorrigindo(null)}
          aoSalvar={(l) => { const i = corrigindo; setLicoes((x) => [l, ...x]); setCorrigindo(null); refazer(i); }} />
      )}
    </div>
  );
};
