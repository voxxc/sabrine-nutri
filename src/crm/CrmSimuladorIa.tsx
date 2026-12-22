// Simulador da IA: a pessoa da equipe finge ser o cliente e vê a IA atendendo, com a configuração real
// do número × público (Equipe › WhatsApp › IA). Nada vai para o WhatsApp e nada é gravado como conversa.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bot, ChevronDown, FlaskConical, KeyRound, RotateCcw, SendHorizontal, UserRound } from 'lucide-react';
import { chamarFuncao, crm, OBJETIVO_ROTULO, type CrmObjetivo } from './crmClient';

type Canal = { id: string; nome: string; telefone: string | null; tipo: string };
type Fala = { de: 'cliente' | 'ia' | 'aviso'; texto: string; em: Date };
type Triagem = { parentesco: string | null; crianca_nome: string | null; crianca_idade: string | null; cidade: string | null; objetivo: CrmObjetivo | null; objetivo_detalhe: string | null; encaminhado_por: string | null; modalidade: string | null; resumo: string | null };
type Resp = { texto: string | null; humano: boolean; fora_horario: boolean; aviso: string | null; triagem?: Triagem | null; provedor?: string; modelo?: string };

// Comportamento padrão da clínica (o mesmo do servidor): o simulador funciona sem número e sem nada configurado.
const PADRAO = {
  persona: 'Você é a assistente virtual da Sabrine Nutri, clínica da nutricionista Sabrine Zambiazi. Fala de um jeito leve, acolhedor e direto, como uma boa recepcionista no WhatsApp.',
  objetivo: 'Acolher a família, entender quem é a criança (nome e idade) e o que procuram, explicar como funciona a primeira consulta e os valores, e oferecer os horários livres para marcar.',
  passar_humano: 'Dúvida de saúde da criança, pedido de desconto ou convênio, reclamação, ou quando a família pedir para falar com uma pessoa.',
};
type Comportamento = typeof PADRAO;
const ROT_PROV: Record<string, string> = { gemini: 'Gemini', openai: 'OpenAI', deepseek: 'DeepSeek' };

const hora = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

export const CrmSimuladorIa = () => {
  const [params] = useSearchParams();
  const [canais, setCanais] = useState<Canal[] | null>(null);
  const [canalId, setCanalId] = useState(params.get('canal') ?? '');
  const [publico, setPublico] = useState<'lead' | 'outros'>(params.get('publico') === 'outros' ? 'outros' : 'lead');
  const [ignorarHorario, setIgnorarHorario] = useState(true);
  const [falas, setFalas] = useState<Fala[]>([]);
  const [texto, setTexto] = useState('');
  const [pensando, setPensando] = useState(false);
  const [passou, setPassou] = useState(false);
  const [info, setInfo] = useState('');
  const [triagem, setTriagem] = useState<Triagem | null>(null);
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

  const canal = useMemo(() => canais?.find((c) => c.id === canalId) ?? null, [canais, canalId]);
  const recomecar = () => { setFalas([]); setPassou(false); setInfo(''); setTexto(''); setTriagem(null); };

  const enviar = async () => {
    const t = texto.trim();
    if (!t || pensando) return;
    const novas: Fala[] = [...falas, { de: 'cliente', texto: t, em: new Date() }];
    setFalas(novas); setTexto('');
    if (passou) {
      setFalas([...novas, { de: 'aviso', texto: 'A conversa já foi passada para a equipe: a IA não responde mais. Clique em "Recomeçar" para testar de novo.', em: new Date() }]);
      return;
    }
    setPensando(true);
    const historico = novas.filter((f) => f.de !== 'aviso').map((f) => ({ de: f.de, texto: f.texto }));
    const { data, error } = await chamarFuncao<Resp>('ia-atendente', { action: 'simular', canal_id: canalId, publico, historico, ignorar_horario: ignorarHorario, com_triagem: true, teste: comp });
    setPensando(false);
    if (error || !data) { setFalas([...novas, { de: 'aviso', texto: error ?? 'Sem resposta.', em: new Date() }]); return; }
    const extra: Fala[] = [];
    if (data.texto) extra.push({ de: 'ia', texto: data.texto, em: new Date() });
    if (data.aviso) extra.push({ de: 'aviso', texto: data.aviso, em: new Date() });
    if (data.humano) { setPassou(true); extra.push({ de: 'aviso', texto: '👤 Passou para a equipe. Na vida real a conversa sai do modo IA e aparece para a pessoa responsável.', em: new Date() }); }
    setFalas([...novas, ...extra]);
    if (data.provedor) setInfo(`${data.provedor} · ${data.modelo}`);
    if (data.triagem) setTriagem(data.triagem);
  };

  return (
    <div className="sim">
      <header className="sim-topo">
        <div>
          <h1><FlaskConical aria-hidden="true" /> Simulador da IA</h1>
          <p>Você é o cliente. A IA responde com o comportamento abaixo (o do número escolhido ou o padrão da clínica). <b>Nada vai para o WhatsApp.</b></p>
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
                <div key={i} className={`sim-bolha ${f.de === 'cliente' ? 'eu' : 'ela'}`}>
                  <span>{f.texto}</span><time>{hora(f.em)}</time>
                </div>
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
    </div>
  );
};
