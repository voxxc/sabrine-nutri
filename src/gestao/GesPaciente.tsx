// Gestão · ficha do paciente: resumo, histórico com evolução, anamnese (roteiro da Sabrine), alimentação, medidas e documentos.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type MutableRefObject, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CalendarPlus, Check, Download, FileText, Maximize2, Paperclip, Pencil, Plus, X } from 'lucide-react';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { CrmCabecalho } from '@/crm/CrmUi';
import { LinkFicha } from '@/crm/fichaLink';
import { CrmConsultasContato } from '@/crm/CrmConsultasContato';
import { carregarConfig, carregarPessoas, carregarTiposConsulta, crm, idadeTexto, linkWhatsApp, numeroOuNulo, STATUS_CONSULTA, telefoneBonito, TIPO_CONSULTA, type CrmConsulta, type CrmContato, type CrmEtapa, type CrmPessoa, type GesTipoConsulta } from '@/crm/crmClient';
import { FormularioPainel } from './FormularioPainel';
import { avisarPaciente, LinkPaciente, usePacienteMudou } from './pacienteLink';
import {
  ANAMNESE, dia, diaOuMes, grauPorAlimentos, GRAUS, GRUPOS, PERFIS, respondida, RITMO, SITUACAO, TIPO_DOC,
  type Alimento, type Atendimento, type Documento, type GrupoAlimento, type Medida, type Paciente, type Pergunta, type Respostas, type Situacao,
} from './gesClient';
import { confirmar } from '@/lib/dialogo';

const BUCKET = 'ges-documentos';
const hojeLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
type Aba = 'resumo' | 'historico' | 'anamnese' | 'alimentacao' | 'medidas' | 'documentos';
const ABAS: [Aba, string][] = [['resumo', 'Resumo'], ['historico', 'Histórico'], ['anamnese', 'Anamnese'], ['alimentacao', 'Alimentação'], ['medidas', 'Medidas'], ['documentos', 'Documentos']];
type Msg = { ok: boolean; t: string } | null;

const Campo = ({ rot, children, inteiro }: { rot: string; children: ReactNode; inteiro?: boolean }) => <label className={`cx-campo${inteiro ? ' gp-inteiro' : ''}`}><span>{rot}</span>{children}</label>;

// ------------------------------------------------------------------ cadastro
const CAMPOS = ['nome', 'nascimento', 'responsavel', 'telefone', 'email', 'cidade', 'indicado_por', 'modalidade', 'motivo', 'diagnosticos', 'alergias', 'medicamentos', 'suplementos', 'observacoes'] as const;
const Cadastro = ({ p, salvar, aoFechar }: { p: Paciente; salvar: (x: Partial<Paciente>) => Promise<boolean>; aoFechar: () => void }) => {
  const [f, setF] = useState<Record<string, string>>(() => Object.fromEntries(CAMPOS.map((k) => [k, (p[k] as string | null) ?? ''])));
  const [sit, setSit] = useState<Situacao>(p.situacao); const [nc, setNc] = useState(p.nao_contatar); const [erro, setErro] = useState('');
  const c = (k: string) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value })) });
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (f.nome.trim().length < 2) { setErro('O nome é obrigatório.'); return; }
    const x = Object.fromEntries(CAMPOS.map((k) => [k, f[k].trim() || null])) as Partial<Paciente>;
    if (await salvar({ ...x, situacao: sit, nao_contatar: nc })) aoFechar(); else setErro('Não foi possível salvar. Tente de novo.');
  };
  const area = (k: string, rot: string) => <Campo rot={rot} inteiro><textarea className="cx-input cx-textarea" rows={2} {...c(k)} maxLength={6000} /></Campo>;
  return (
    <form className="cx-bloco" onSubmit={(e) => void enviar(e)}>
      <div className="cx-bloco-cab"><h2>Editar cadastro</h2></div>
      <div className="gp-form">
        <Campo rot="Nome"><input className="cx-input" {...c('nome')} maxLength={160} /></Campo>
        <Campo rot="Nascimento"><input className="cx-input" type="date" {...c('nascimento')} /></Campo>
        <Campo rot="Responsável"><input className="cx-input" {...c('responsavel')} maxLength={120} /></Campo>
        <Campo rot="Telefone"><input className="cx-input" {...c('telefone')} inputMode="tel" /></Campo>
        <Campo rot="E-mail"><input className="cx-input" type="email" {...c('email')} /></Campo>
        <Campo rot="Cidade"><input className="cx-input" {...c('cidade')} maxLength={80} /></Campo>
        <Campo rot="Quem indicou"><input className="cx-input" {...c('indicado_por')} maxLength={120} /></Campo>
        <Campo rot="Atendimento"><select className="cx-input" {...c('modalidade')}><option value="">Não informado</option><option value="presencial">Presencial</option><option value="online">Online</option></select></Campo>
        {area('motivo', 'Motivo da procura')}{area('diagnosticos', 'Diagnósticos')}{area('alergias', 'Alergias e intolerâncias')}{area('medicamentos', 'Medicamentos em uso')}{area('suplementos', 'Suplementos e fórmulas')}{area('observacoes', 'Observações')}
        <Campo rot="Situação"><select className="cx-input" value={sit} onChange={(e) => { const v = e.target.value as Situacao; setSit(v); if (v === 'falecido') setNc(true); }}>{(Object.keys(SITUACAO) as Situacao[]).map((s) => <option key={s} value={s}>{SITUACAO[s]}</option>)}</select></Campo>
        <label className="gp-chk"><input type="checkbox" checked={nc} onChange={(e) => setNc(e.target.checked)} /> Não enviar mensagens para este paciente</label>
      </div>
      {erro && <p className="cx-erro">{erro}</p>}
      <div className="crm-form-acoes"><button type="button" className="cx-btn" onClick={aoFechar}>Cancelar</button><button type="submit" className="cx-btn cheio">Salvar</button></div>
    </form>
  );
};

// ------------------------------------------------------------------ anamnese (salva sozinha)
const PerguntaCampo = ({ q, v, mudar }: { q: Pergunta; v: string | string[] | undefined; mudar: (v: string | string[]) => void }) => {
  if (q.tipo === 'opcoes' || q.tipo === 'uma') {
    const sel = Array.isArray(v) ? v : v ? [v] : [];
    return (
      <fieldset className="gp-pergunta"><legend>{q.rot}</legend>
        <div className="gp-opcoes">{q.op!.map((o) => {
          const on = sel.includes(o);
          return <button key={o} type="button" aria-pressed={on} onClick={() => mudar(q.tipo === 'uma' ? (on ? '' : o) : on ? sel.filter((x) => x !== o) : [...sel, o])}>{on && <Check />}{o}</button>;
        })}</div>
      </fieldset>
    );
  }
  return <label className="gp-pergunta"><span>{q.rot}</span>{q.tipo === 'curto' ? <input className="cx-input" value={(v as string) ?? ''} onChange={(e) => mudar(e.target.value)} maxLength={500} /> : <textarea className="cx-input cx-textarea" rows={2} value={(v as string) ?? ''} onChange={(e) => mudar(e.target.value)} maxLength={6000} />}</label>;
};
type Pend = { respostas: Respostas; conclusao: Record<string, string> };
const Anamnese = ({ p, seguros, salvar }: { p: Paciente; seguros: number; salvar: (x: Partial<Paciente>, ok?: string) => Promise<boolean> }) => {
  const pacienteId = p.id;
  const [r, setR] = useState<Respostas | null>(null); const [c, setC] = useState<Record<string, string>>({});
  const [estado, setEstado] = useState<'parado' | 'salvando' | 'salvo' | 'erro'>('parado'); const [falhou, setFalhou] = useState(false);
  const pend = useRef<Pend | null>(null); const timer = useRef<number>();
  useEffect(() => {
    void crm.from('ges_anamneses').select('respostas, conclusao').eq('paciente_id', pacienteId).maybeSingle().then(({ data, error }: { data: { respostas: Respostas; conclusao: Record<string, string> } | null; error: unknown }) => {
      if (error) { setFalhou(true); return; } // nunca abre em branco por cima do que já existe
      setR(data?.respostas ?? {}); setC(data?.conclusao ?? {});
    });
  }, [pacienteId]);
  const gravar = useCallback(async () => {
    const x = pend.current; if (!x) return; pend.current = null; setEstado('salvando');
    const { error } = await crm.rpc('ges_anamnese_salvar', { _paciente: pacienteId, _respostas: x.respostas, _conclusao: x.conclusao });
    if (error) { const d = pend.current as Pend | null; pend.current = { respostas: { ...x.respostas, ...d?.respostas }, conclusao: { ...x.conclusao, ...d?.conclusao } }; setEstado('erro'); } else if (!pend.current) setEstado('salvo');
  }, [pacienteId]);
  // só vai o que mudou: não passa por cima do que chegou da família ou de outra pessoa
  const agendar = (m: Partial<Pend>) => { pend.current = { respostas: { ...pend.current?.respostas, ...m.respostas }, conclusao: { ...pend.current?.conclusao, ...m.conclusao } }; setEstado('salvando'); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => void gravar(), 900); };
  // trocar de aba ou sair da ficha grava na hora o que falta; fechar a janela com algo pendente avisa
  useEffect(() => {
    const sair = (e: BeforeUnloadEvent) => { if (pend.current) { void gravar(); e.preventDefault(); } };
    window.addEventListener('beforeunload', sair);
    return () => { window.removeEventListener('beforeunload', sair); window.clearTimeout(timer.current); void gravar(); };
  }, [gravar]);
  if (falhou) return <p className="cx-erro">Não foi possível abrir a anamnese. Atualize a página antes de escrever.</p>;
  if (!r) return <p className="cx-lead">Carregando…</p>;
  const mudarR = (id: string, v: string | string[]) => { setR((x) => ({ ...x, [id]: v })); agendar({ respostas: { [id]: v } }); };
  const mudarC = (id: string, v: string) => { setC((x) => ({ ...x, [id]: v })); agendar({ conclusao: { [id]: v } }); };
  const todas = ANAMNESE.flatMap((b) => b.perguntas); const feitas = todas.filter((q) => respondida(r[q.id])).length;
  const nAlim = Number(c.n_alimentos || seguros) || 0; const sug = nAlim > 0 ? grauPorAlimentos(nAlim) : null;
  const grau = c.grau || ''; const perfil = PERFIS.find((x) => x.id === c.perfil);
  return (
    <div className="gp-pilha">
      <FormularioPainel p={p} r={r} mudarR={mudarR} salvar={salvar} />
      <div className="gp-barra-estado"><span>{feitas} de {todas.length} respondidas</span><i><b style={{ width: `${(feitas / todas.length) * 100}%` }} /></i>
        <span role="status">{estado === 'salvando' ? 'Salvando…' : estado === 'salvo' ? 'Tudo salvo' : estado === 'erro' ? <button type="button" className="crm-link" onClick={() => void gravar()}>Não salvou. Tentar de novo</button> : 'Salva sozinha enquanto você escreve'}</span></div>
      {ANAMNESE.map((b, i) => {
        const n = b.perguntas.filter((q) => respondida(r[q.id])).length;
        return (
          <details key={b.id} className="cx-bloco gp-bloco" open={i === 0 || undefined}>
            <summary><h2>{i + 1}. {b.titulo}</h2><span className={`cx-tag ${n === b.perguntas.length ? 'boa' : 'info'}`}>{n}/{b.perguntas.length}</span></summary>
            {b.sub && <p className="cx-dica-esq">{b.sub}</p>}
            <div className="gp-perguntas">{b.perguntas.map((q) => <PerguntaCampo key={q.id} q={q} v={r[q.id]} mudar={(v) => mudarR(q.id, v)} />)}</div>
          </details>
        );
      })}
      <section className="cx-bloco">
        <div className="cx-bloco-cab"><h2>Conclusão da anamnese</h2></div>
        <p className="cx-dica-esq">O sistema sugere pelas regras da apostila; quem decide é a profissional.</p>
        <div className="gp-form">
          <Campo rot="Quantos alimentos aceita"><input className="cx-input" inputMode="numeric" value={c.n_alimentos ?? ''} placeholder={seguros ? `${seguros} na aba Alimentação` : 'Ex.: 12'} onChange={(e) => mudarC('n_alimentos', e.target.value.replace(/\D/g, '').slice(0, 3))} /></Campo>
          <Campo rot="Grau de seletividade"><select className="cx-input" value={grau} onChange={(e) => mudarC('grau', e.target.value)}><option value="">Não definido</option>{GRAUS.map((g) => <option key={g}>{g}</option>)}</select></Campo>
          <Campo rot="Perfil sensorial"><select className="cx-input" value={c.perfil ?? ''} onChange={(e) => mudarC('perfil', e.target.value)}><option value="">Não definido</option>{PERFIS.map((x) => <option key={x.id} value={x.id}>{x.id}: {x.como.toLowerCase()}</option>)}</select></Campo>
          <Campo rot="Risco nutricional"><select className="cx-input" value={c.risco ?? ''} onChange={(e) => mudarC('risco', e.target.value)}><option value="">Não definido</option><option>Baixo</option><option>Médio</option><option>Alto</option></select></Campo>
          <Campo rot="Origem da recusa" inteiro><textarea className="cx-input cx-textarea" rows={2} value={c.origem ?? ''} onChange={(e) => mudarC('origem', e.target.value)} maxLength={3000} /></Campo>
          <Campo rot="Prioridade do plano" inteiro><textarea className="cx-input cx-textarea" rows={2} value={c.prioridade ?? ''} onChange={(e) => mudarC('prioridade', e.target.value)} maxLength={3000} /></Campo>
        </div>
        {sug && sug !== grau && <p className="cx-aviso">Com {nAlim} alimento{nAlim === 1 ? '' : 's'}, a apostila indica grau <b>{sug.toLowerCase()}</b> (ritmo de {RITMO[sug]}). <button type="button" className="crm-link" onClick={() => mudarC('grau', sug)}>Usar esta sugestão</button></p>}
        {grau && <p className="cx-dica-esq">Ritmo previsto para grau {grau.toLowerCase()}: {RITMO[grau]}.</p>}
        {perfil && <p className="cx-dica-esq">Como conduzir o perfil {perfil.id.toLowerCase()}: {perfil.conduzir.toLowerCase()}.</p>}
      </section>
    </div>
  );
};

// ------------------------------------------------------------------ página
// Na gaveta (GesFicha) a aba fica só na tela; na página inteira ela vai para o endereço.
const GesPaciente = ({ gaveta }: { gaveta?: { id: string; pendente: MutableRefObject<boolean> } }) => {
  const rota = useParams(); const id = gaveta?.id ?? rota.id ?? '';
  const topo = useRef<HTMLDivElement>(null); const [abaGaveta, setAbaGaveta] = useState<Aba>('resumo');
  const { user, ehAdmin } = useNpAuth();
  const [params, setParams] = useSearchParams();
  const aba = gaveta ? abaGaveta : (ABAS.some(([a]) => a === params.get('aba')) ? params.get('aba') : 'resumo') as Aba;
  const irPara = (a: Aba) => gaveta ? setAbaGaveta(a) : setParams(a === 'resumo' ? {} : { aba: a }, { replace: true });
  const [p, setP] = useState<Paciente | null | undefined>(undefined);
  const [ats, setAts] = useState<Atendimento[]>([]); const [alis, setAlis] = useState<Alimento[]>([]); const [meds, setMeds] = useState<Medida[]>([]); const [docs, setDocs] = useState<Documento[]>([]);
  const [cons, setCons] = useState<CrmConsulta[]>([]); const [tipos, setTipos] = useState<GesTipoConsulta[]>([]); const [pessoas, setPessoas] = useState<CrmPessoa[]>([]); const [etapas, setEtapas] = useState<CrmEtapa[]>([]);
  const [contato, setContato] = useState<CrmContato | null>(null); const [familia, setFamilia] = useState<{ id: string; nome: string }[]>([]);
  const [editando, setEditando] = useState(false); const [agendar, setAgendar] = useState(false); const [msg, setMsg] = useState<Msg>(null);
  const [nova, setNova] = useState<{ id?: string; data: string; procedimento: string; evolucao: string; conduta: string } | null>(null);
  const [aberto, setAberto] = useState<string | null>(null); const [pacForm, setPacForm] = useState(false);
  const [ali, setAli] = useState<{ nome: string; grupo: GrupoAlimento }>({ nome: '', grupo: 'seguro' });
  const [med, setMed] = useState({ data: hojeLocal(), peso: '', altura: '', cintura: '', braco: '', obs: '' });
  const [docF, setDocF] = useState({ tipo: 'exame', data: hojeLocal() }); const [enviando, setEnviando] = useState(false);

  const carregarConsultas = useCallback(async (contatoId: string) => {
    const [k, ct] = await Promise.all([crm.from('crm_consultas').select('*').eq('contato_id', contatoId).order('inicio', { ascending: false }), crm.from('crm_contatos').select('*').eq('id', contatoId).maybeSingle()]);
    setCons((k.data ?? []) as CrmConsulta[]); setContato((ct.data ?? null) as CrmContato | null);
  }, []);
  useEffect(() => {
    let vivo = true;
    setP(undefined); setAts([]); setAlis([]); setMeds([]); setDocs([]); setCons([]); setContato(null); setFamilia([]); setEditando(false); setAgendar(false); setNova(null); setMsg(null);
    void Promise.all([
      crm.from('ges_pacientes').select('*').eq('id', id).maybeSingle(), crm.from('ges_atendimentos').select('*').eq('paciente_id', id).order('data', { ascending: false }),
      crm.from('ges_alimentos').select('*').eq('paciente_id', id).order('created_at'), crm.from('ges_medidas').select('*').eq('paciente_id', id).order('data', { ascending: false }),
      crm.from('ges_documentos').select('*').eq('paciente_id', id).order('data', { ascending: false, nullsFirst: false }), carregarTiposConsulta(), carregarPessoas(), carregarConfig(),
    ]).then(async ([a, b, d, e, g, t, ps, cfg]) => {
      if (!vivo) return;
      const pac = (a.data ?? null) as Paciente | null;
      setAts((b.data ?? []) as Atendimento[]); setAlis((d.data ?? []) as Alimento[]); setMeds((e.data ?? []) as Medida[]); setDocs((g.data ?? []) as Documento[]); setTipos(t); setPessoas(ps); setEtapas(cfg.etapas); setP(pac);
      if ([a, b, d, e, g].some((x) => x.error)) setMsg({ ok: false, t: 'Parte da ficha não carregou. Atualize a página.' });
      if (pac?.contato_id) void carregarConsultas(pac.contato_id);
      const tel = pac?.telefone_digitos.slice(-8) ?? '';
      if (pac && tel.length === 8 && tel !== '99999999' && tel !== '99666737') { const { data } = await crm.from('ges_pacientes').select('id, nome').like('telefone_digitos', `%${tel}`).neq('id', pac.id).is('arquivado_em', null).order('nome'); if (vivo) setFamilia((data ?? []) as { id: string; nome: string }[]); }
    });
    return () => { vivo = false; };
  }, [id, carregarConsultas]);

  // respostas da família ainda não conferidas (o painel da anamnese avisa quando confere)
  const verForm = useCallback((x: string) => {
    if (x === id) void crm.from('ges_formularios').select('id').eq('paciente_id', id).not('enviado_em', 'is', null).is('conferido_em', null).is('cancelado_em', null).limit(1).then(({ data }: { data: unknown[] | null }) => setPacForm(!!data?.length));
  }, [id]);
  useEffect(() => { setPacForm(false); verForm(id); }, [id, verForm]);
  usePacienteMudou(verForm);

  // histórico único: registros da ficha + consultas da agenda + documentos, do mais novo para o mais antigo
  const linha = useMemo(() => {
    const nomeTipo = (t: string) => tipos.find((x) => x.codigo === t)?.nome ?? TIPO_CONSULTA[t as keyof typeof TIPO_CONSULTA] ?? t;
    const local = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    return [
      ...ats.map((a) => ({ k: a.id, data: a.data, rot: dia(a.data), at: a, cons: undefined, doc: undefined })),
      ...cons.filter((c) => !ats.some((a) => a.consulta_id === c.id)).map((c) => ({ k: c.id, data: local(c.inicio), rot: `${dia(local(c.inicio))} às ${new Date(c.inicio).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`, at: undefined, cons: { ...c, nome: nomeTipo(c.tipo) }, doc: undefined })),
      ...docs.map((d) => ({ k: d.id, data: d.data ?? '0', rot: diaOuMes(d.data, d.data_precisao), at: undefined, cons: undefined, doc: d })),
    ].sort((a, b) => b.data.localeCompare(a.data));
  }, [ats, cons, docs, tipos]);

  if (gaveta) gaveta.pendente.current = editando || !!(nova && (nova.evolucao || nova.conduta));
  if (p === undefined) return <p className="cx-lead">Carregando…</p>;
  if (p === null) return <><CrmCabecalho titulo="Paciente" enfase="não encontrado." /><article className="cx-card"><p><Link to="/gestao/pacientes">Voltar aos pacientes</Link></p></article></>;

  const falha = (t: string) => { setMsg({ ok: false, t }); return false; };
  const salvar = async (x: Partial<Paciente>, ok = 'Cadastro salvo.') => {
    const antes = p; setP({ ...p, ...x });
    const { data, error } = await crm.from('ges_pacientes').update(x).eq('id', p.id).select('*').single();
    if (error || !data) { setP(antes); return falha('Não foi possível salvar. Tente de novo.'); }
    setP(data as Paciente); setMsg({ ok: true, t: ok }); avisarPaciente(p.id); return true;
  };
  const marcar = async () => {
    if (!p.contato_id) {
      const { data, error } = await crm.rpc('ges_ligar_ao_crm', { _paciente: p.id });
      if (error || !data) { falha('Não foi possível preparar o agendamento.'); return; }
      setP({ ...p, contato_id: data as string }); await carregarConsultas(data as string);
    }
    setAgendar(true); irPara('historico');
  };
  const salvarAt = async (e: FormEvent) => {
    e.preventDefault(); if (!nova) return;
    if (!nova.data) { falha('Informe a data do atendimento.'); return; }
    const corpo = { data: nova.data, procedimento: nova.procedimento || 'Consulta', evolucao: nova.evolucao.trim() || null, conduta: nova.conduta.trim() || null };
    const r = nova.id ? await crm.from('ges_atendimentos').update(corpo).eq('id', nova.id).select('*').single()
      : await crm.from('ges_atendimentos').insert({ ...corpo, paciente_id: p.id, profissional_id: user?.id, profissional_nome: pessoas.find((x) => x.user_id === user?.id)?.nome ?? null }).select('*').single();
    if (r.error || !r.data) { falha('Não foi possível salvar a evolução. O texto continua aqui: tente de novo.'); return; }
    const novo = r.data as Atendimento;
    setAts((l) => [novo, ...l.filter((x) => x.id !== novo.id)]); setNova(null); setMsg({ ok: true, t: 'Atendimento salvo.' }); avisarPaciente(p.id);
  };
  const apagar = async (tabela: string, k: string, tirar: () => void, voltar: () => void, pergunta: string) => {
    if (!await confirmar(pergunta)) return;
    tirar(); const { data, error } = await crm.from(tabela).delete().eq('id', k).select('id');
    if (error || !data?.length) { voltar(); falha('Não foi possível apagar.'); } else avisarPaciente(p.id);
  };
  const addAli = async (e: FormEvent) => {
    e.preventDefault();
    const nomes = ali.nome.split(',').map((x) => x.trim()).filter(Boolean); if (!nomes.length) return;
    const { data, error } = await crm.from('ges_alimentos').insert(nomes.map((n) => ({ paciente_id: p.id, nome: n.slice(0, 120), grupo: ali.grupo }))).select('*');
    if (error || !data) { falha('Não foi possível incluir.'); return; }
    setAlis((l) => [...l, ...(data as Alimento[])]); setAli((a) => ({ ...a, nome: '' }));
  };
  const moverAli = async (a: Alimento, grupo: GrupoAlimento) => {
    setAlis((l) => l.map((x) => (x.id === a.id ? { ...x, grupo } : x)));
    const { error } = await crm.from('ges_alimentos').update({ grupo }).eq('id', a.id);
    if (error) { setAlis((l) => l.map((x) => (x.id === a.id ? a : x))); falha('Não foi possível mover.'); }
  };
  const addMed = async (e: FormEvent) => {
    e.preventDefault();
    const x = { data: med.data, peso_kg: numeroOuNulo(med.peso), altura_cm: numeroOuNulo(med.altura), cintura_cm: numeroOuNulo(med.cintura), braco_cm: numeroOuNulo(med.braco), observacao: med.obs.trim() || null };
    if (x.peso_kg == null && x.altura_cm == null && x.cintura_cm == null && x.braco_cm == null) { falha('Preencha pelo menos uma medida.'); return; }
    if (x.altura_cm != null && x.altura_cm < 3) x.altura_cm = Math.round(x.altura_cm * 1000) / 10; // digitou em metros
    const { data, error } = await crm.from('ges_medidas').insert({ ...x, paciente_id: p.id }).select('*').single();
    if (error || !data) { falha('Não foi possível salvar: confira se os números estão em kg e cm.'); return; }
    setMeds((l) => [data as Medida, ...l].sort((a, b) => b.data.localeCompare(a.data))); setMed({ data: hojeLocal(), peso: '', altura: '', cintura: '', braco: '', obs: '' }); setMsg({ ok: true, t: 'Medidas salvas.' });
  };
  const enviarDocs = async (fs: FileList | null) => {
    if (!fs?.length) return; setEnviando(true); setMsg(null);
    for (const a of Array.from(fs)) {
      if (a.size > 50 * 1024 * 1024) { falha(`${a.name}: o limite é 50 MB.`); continue; }
      const ext = (/\.([a-z0-9]{1,8})$/i.exec(a.name)?.[1] ?? 'bin').toLowerCase(); const caminho = `${p.id}/${crypto.randomUUID()}.${ext}`;
      const up = await crm.storage.from(BUCKET).upload(caminho, a, { contentType: a.type || 'application/octet-stream' });
      if (up.error) { falha(`Não foi possível enviar ${a.name}.`); continue; }
      const { data, error } = await crm.from('ges_documentos').insert({ paciente_id: p.id, tipo: docF.tipo, titulo: a.name.replace(/\.[^.]+$/, '').slice(0, 200), arquivo_nome: a.name, caminho, data: docF.data || null, tamanho: a.size }).select('*').single();
      if (error || !data) { await crm.storage.from(BUCKET).remove([caminho]); falha(`Não foi possível salvar ${a.name}.`); continue; }
      setDocs((l) => [data as Documento, ...l]);
    }
    setEnviando(false); avisarPaciente(p.id);
  };
  const baixar = async (d: Documento) => {
    if (!d.caminho) return;
    const { data } = await crm.storage.from(BUCKET).createSignedUrl(d.caminho, 120, { download: d.arquivo_nome ?? true });
    if (data?.signedUrl) window.location.href = data.signedUrl; else falha('Não foi possível abrir o arquivo.');
  };

  const wa = !p.nao_contatar ? linkWhatsApp(p.telefone) : null;
  const imc = (m: Medida) => (m.peso_kg && m.altura_cm ? Number(m.peso_kg) / (Number(m.altura_cm) / 100) ** 2 : null);
  const num = (v: number | null, un: string) => (v == null ? '—' : `${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${un}`);
  const ult = [...ats].sort((a, b) => b.data.localeCompare(a.data))[0];
  const info: [string, string | null][] = [
    ['Responsável', p.responsavel], ['Telefone', telefoneBonito(p.telefone) || null], ['E-mail', p.email], ['Cidade', p.cidade], ['Nascimento', p.nascimento ? `${dia(p.nascimento)} (${idadeTexto(p.nascimento)})` : null],
    ['Quem indicou', p.indicado_por], ['Atendimento', p.modalidade === 'online' ? 'Online' : p.modalidade === 'presencial' ? 'Presencial' : null],
  ];
  const clinico: [string, string | null][] = [['Motivo da procura', p.motivo], ['Diagnósticos', p.diagnosticos], ['Alergias e intolerâncias', p.alergias], ['Medicamentos em uso', p.medicamentos], ['Suplementos e fórmulas', p.suplementos], ['Observações', p.observacoes]];
  const cartaoDoc = (d: Documento) => (
    <div className="gp-doc" key={d.id}>
      <div className="gp-doc-cab"><FileText aria-hidden="true" /><span><b>{d.titulo}</b><small>{TIPO_DOC[d.tipo] ?? d.tipo} · {diaOuMes(d.data, d.data_precisao)}{d.arquivo_nome ? ` · ${d.arquivo_nome}` : ''}{d.formulario_id ? ' · enviado pela família' : ''}</small></span>
        {d.conteudo && <button type="button" className="cx-btn" aria-expanded={aberto === d.id} onClick={() => setAberto(aberto === d.id ? null : d.id)}>{aberto === d.id ? 'Fechar' : 'Ler aqui'}</button>}
        {d.caminho && <button type="button" className="cx-btn" onClick={() => void baixar(d)}><Download aria-hidden="true" /> Baixar</button>}
        {!d.importado && (ehAdmin || d.criado_por === user?.id) && <button type="button" className="crm-ev-x" aria-label={`Apagar ${d.titulo}`} onClick={() => void apagar('ges_documentos', d.id, () => setDocs((l) => l.filter((x) => x.id !== d.id)), () => setDocs((l) => [d, ...l]), `Apagar "${d.titulo}"?`)}>×</button>}
      </div>
      {aberto === d.id && <pre className="gp-texto">{d.conteudo}</pre>}
    </div>
  );

  const sub = [p.nascimento ? idadeTexto(p.nascimento) : '', p.responsavel ? `resp. ${p.responsavel}` : '', ult ? `último atendimento em ${dia(ult.data)}` : docs.length ? `${docs.length} documento${docs.length > 1 ? 's' : ''} na ficha` : 'sem atendimento registrado', p.situacao !== 'ativo' ? SITUACAO[p.situacao] : ''].filter(Boolean).join(' · ');
  const acoes = <>
          {wa && <a className="cx-btn vazado" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}
          {p.situacao !== 'falecido' && <button type="button" className="cx-btn vazado" onClick={() => void marcar()}><CalendarPlus className="cx-ico" /> Marcar consulta</button>}
          <button type="button" className="cx-btn cheio" onClick={() => { setNova({ data: hojeLocal(), procedimento: ats.length || docs.some((d) => d.importado) ? 'Retorno' : 'Primeira consulta', evolucao: '', conduta: '' }); irPara('historico'); }}><Plus className="cx-ico" /> Registrar atendimento</button>
        </>;

  return (
    <>
      <div ref={topo} />
      {gaveta ? <>
        <header className="fc-cab"><span className="fc-avatar" aria-hidden="true">{p.nome.split(/\s+/).filter(Boolean).filter((_, i, l) => i === 0 || i === l.length - 1).map((x) => x[0]).join('').toUpperCase()}</span>
          <div className="fc-quem"><h2>{p.nome}</h2><p className="gp-sub">{sub}</p></div>
          <div className="fc-cab-acoes"><Link className="fc-ico" to={`/gestao/pacientes/${p.id}${aba === 'resumo' ? '' : `?aba=${aba}`}`} aria-label="Abrir em página inteira" title="Abrir em página inteira"><Maximize2 /></Link></div></header>
        <div className="gp-gaveta-acoes">{acoes}</div>
      </> : <CrmCabecalho titulo={p.nome} enfase="" sub={sub} acoes={<><Link className="cx-btn vazado" to="/gestao/pacientes">Pacientes</Link>{acoes}</>} />}
      <div className={gaveta ? 'gp-gaveta-corpo' : undefined}>
      {p.arquivado_em && <p className="cx-aviso">Este paciente está <b>arquivado</b>. <button type="button" className="crm-link" onClick={() => void salvar({ arquivado_em: null }, 'De volta ao cadastro.')}>Trazer de volta</button></p>}
      {p.nao_contatar && <p className="cx-aviso"><b>Não enviar mensagens.</b> {p.situacao === 'falecido' ? 'Paciente falecido.' : 'Marcado para não receber contato.'}</p>}
      {p.revisar.map((r) => <p key={r} className="cx-aviso gp-revisar"><AlertTriangle aria-hidden="true" /><span>{r}</span><button type="button" className="crm-link" onClick={() => void salvar({ revisar: p.revisar.filter((x) => x !== r) }, 'Marcado como conferido.')}>Já conferi</button></p>)}
      {pacForm && aba !== 'anamnese' && <p className="cx-aviso gp-revisar"><span>A família respondeu o formulário.</span><button type="button" className="crm-link" onClick={() => irPara('anamnese')}>Ver as respostas</button></p>}
      {msg && <p className={msg.ok ? 'crm-ok' : 'cx-erro'} role={msg.ok ? 'status' : 'alert'}>{msg.t}</p>}

      <nav className="cx-abas gp-abas" aria-label="Seções da ficha">{ABAS.map(([a, rot]) => <button key={a} type="button" className={aba === a ? 'ativo' : ''} onClick={() => irPara(a)}>{rot}{a === 'historico' && linha.length ? ` (${linha.length})` : a === 'documentos' && docs.length ? ` (${docs.length})` : a === 'alimentacao' && alis.length ? ` (${alis.length})` : ''}</button>)}</nav>

      {aba === 'resumo' && (editando ? <Cadastro p={p} salvar={salvar} aoFechar={() => setEditando(false)} /> : (
        <div className="cx-ficha">
          <div className="cx-ficha-principal">
            <section className="cx-bloco">
              <div className="cx-bloco-cab"><h2>Informações clínicas</h2><button type="button" className="cx-btn" onClick={() => setEditando(true)}><Pencil className="cx-ico" /> Editar</button></div>
              <dl className="gp-clinico">{clinico.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className={v ? '' : 'falta'}>{v ?? 'Não informado'}</dd></div>)}</dl>
            </section>
            <section className="cx-bloco">
              <div className="cx-bloco-cab"><h2>Últimos registros</h2>{linha.length > 5 && <button type="button" className="crm-link" onClick={() => irPara('historico')}>Ver todos</button>}</div>
              {linha.length === 0 ? <p className="cx-vazio">Nada registrado ainda.</p> : <ul className="gp-ultimos">{linha.slice(0, 5).map((l) => <li key={l.k}><b>{l.rot}</b><span>{l.at ? l.at.procedimento : l.cons ? `${l.cons.nome} · ${STATUS_CONSULTA[l.cons.status]}` : `${TIPO_DOC[l.doc!.tipo]}: ${l.doc!.titulo}`}</span></li>)}</ul>}
            </section>
          </div>
          <aside className="cx-ficha-lado">
            <section className="cx-bloco"><div className="cx-bloco-cab"><h3>Cadastro</h3></div>
              <dl className="gp-dados">{info.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className={v ? '' : 'falta'}>{v ?? 'Falta preencher'}</dd></div>)}</dl>
              {p.nome_original && p.nome_original !== p.nome && <p className="cx-dica-esq">No sistema antigo: {p.nome_original}</p>}
              {contato && <LinkFicha className="crm-link" id={contato.id}>Abrir a ficha do lead</LinkFicha>}
              {!p.arquivado_em && <button type="button" className="crm-link" onClick={async () => { if (await confirmar('Arquivar este paciente? Nada é apagado: ele sai da lista e pode voltar quando quiser.')) void salvar({ arquivado_em: new Date().toISOString() }, 'Paciente arquivado.'); }}>Arquivar</button>}
            </section>
            {familia.length > 0 && <section className="cx-bloco"><div className="cx-bloco-cab"><h3>Mesmo telefone</h3></div><p className="cx-dica-esq">Provável família. São fichas separadas.</p><ul className="gp-familia">{familia.map((f) => <li key={f.id}><LinkPaciente id={f.id}>{f.nome}</LinkPaciente></li>)}</ul></section>}
          </aside>
        </div>
      ))}

      {aba === 'historico' && (
        <div className="gp-pilha">
          {nova && (
            <form className="cx-bloco" onSubmit={(e) => void salvarAt(e)}>
              <div className="cx-bloco-cab"><h2>{nova.id ? 'Editar atendimento' : 'Registrar atendimento'}</h2></div>
              <div className="gp-form">
                <Campo rot="Data"><input className="cx-input" type="date" value={nova.data} onChange={(e) => setNova({ ...nova, data: e.target.value })} required /></Campo>
                <Campo rot="Tipo"><input className="cx-input" list="gp-tipos" value={nova.procedimento} onChange={(e) => setNova({ ...nova, procedimento: e.target.value })} maxLength={80} /><datalist id="gp-tipos">{['Primeira consulta', 'Retorno', 'Consulta', 'Terapia Alimentar', 'Bioimpedância', 'Avaliação'].map((t) => <option key={t} value={t} />)}</datalist></Campo>
                <Campo rot="Evolução: o que a família contou e o que você observou" inteiro><textarea className="cx-input cx-textarea" rows={6} value={nova.evolucao} onChange={(e) => setNova({ ...nova, evolucao: e.target.value })} maxLength={20000} /></Campo>
                <Campo rot="Conduta: orientações e próximos passos" inteiro><textarea className="cx-input cx-textarea" rows={4} value={nova.conduta} onChange={(e) => setNova({ ...nova, conduta: e.target.value })} maxLength={20000} /></Campo>
              </div>
              <div className="crm-form-acoes"><button type="button" className="cx-btn" onClick={async () => { if (!(nova.evolucao || nova.conduta) || await confirmar('Descartar o que foi escrito?')) setNova(null); }}>Cancelar</button><button type="submit" className="cx-btn cheio">Salvar atendimento</button></div>
            </form>
          )}
          {agendar && contato && <CrmConsultasContato iniciarAgendando jaPaciente={ats.length > 0 || docs.some((d) => d.importado)} contatoId={contato.id} funilId={contato.funil_id} etapaId={contato.etapa_id} etapas={etapas} pessoas={pessoas} aoMudarEtapa={() => void carregarConsultas(contato.id)} />}
          <section className="cx-bloco">
            <div className="cx-bloco-cab"><h2>Linha do tempo</h2></div>
            {linha.length === 0 ? <p className="cx-vazio">Nada registrado ainda.</p> : (
              <ol className="gp-linha">{linha.map((l) => (
                <li key={l.k} className={l.doc ? 'doc' : l.cons ? 'agenda' : ''}>
                  <time>{l.rot}</time>
                  {l.at && <div>
                    <p className="gp-linha-tit"><b>{l.at.procedimento}</b>{l.at.profissional_nome ? <small>{l.at.profissional_nome}</small> : null}
                      <button type="button" className="crm-link" onClick={() => { setNova({ id: l.at!.id, data: l.at!.data, procedimento: l.at!.procedimento, evolucao: l.at!.evolucao ?? '', conduta: l.at!.conduta ?? '' }); topo.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>{l.at.evolucao || l.at.conduta ? 'Editar' : 'Escrever evolução'}</button>
                      {!l.at.fonte && (ehAdmin || l.at.criado_por === user?.id) && <button type="button" className="crm-ev-x" aria-label="Apagar atendimento" onClick={() => { const a = l.at!; void apagar('ges_atendimentos', a.id, () => setAts((x) => x.filter((y) => y.id !== a.id)), () => setAts((x) => [a, ...x]), 'Apagar este atendimento e o que foi escrito nele?'); }}>×</button>}</p>
                    {l.at.evolucao && <p className="gp-longo">{l.at.evolucao}</p>}{l.at.conduta && <p className="gp-longo"><b>Conduta:</b> {l.at.conduta}</p>}
                    {l.at.fonte && <small className="gp-fonte" title={l.at.fonte.map((f) => `${f.arquivo}, página ${f.pagina}, linha ${f.linha}`).join('\n')}>Veio do sistema antigo ({l.at.fonte.map((f) => `lista de ${f.arquivo.includes('2026') ? '2026' : '2024'}, pág. ${f.pagina}`).join('; ')})</small>}
                  </div>}
                  {l.cons && <div><p className="gp-linha-tit"><b>{l.cons.nome}</b><span className={`cx-tag ${l.cons.status === 'realizada' ? 'boa' : l.cons.status === 'agendada' ? 'info' : 'atencao'}`}>{STATUS_CONSULTA[l.cons.status]}</span><small>Agenda</small></p>{l.cons.observacao && <p className="gp-longo">{l.cons.observacao}</p>}</div>}
                  {l.doc && cartaoDoc(l.doc)}
                </li>
              ))}</ol>
            )}
          </section>
        </div>
      )}

      {aba === 'anamnese' && <Anamnese key={p.id} p={p} salvar={salvar} seguros={alis.filter((a) => a.grupo === 'seguro').length} />}

      {aba === 'alimentacao' && (
        <div className="gp-pilha">
          <form className="cx-bloco gp-add" onSubmit={(e) => void addAli(e)}>
            <input className="cx-input" value={ali.nome} onChange={(e) => setAli({ ...ali, nome: e.target.value })} placeholder="Alimento (pode separar vários por vírgula)" aria-label="Alimento" />
            <select className="cx-input" value={ali.grupo} onChange={(e) => setAli({ ...ali, grupo: e.target.value as GrupoAlimento })} aria-label="Grupo">{GRUPOS.map((g) => <option key={g.id} value={g.id}>{g.rot}</option>)}</select>
            <button type="submit" className="cx-btn cheio" disabled={!ali.nome.trim()}>Incluir</button>
          </form>
          <div className="gp-grupos">{GRUPOS.map((g) => { const l = alis.filter((a) => a.grupo === g.id); return (
            <section key={g.id} className={`cx-bloco gp-grupo ${g.id}`}><div className="cx-bloco-cab"><h3>{g.rot}</h3><span className="crm-conta">{l.length}</span></div><p className="cx-dica-esq">{g.dica}</p>
              {l.length === 0 ? <p className="cx-vazio">Nenhum.</p> : <ul>{l.map((a) => (
                <li key={a.id}><div><b>{a.nome}</b><button type="button" className="crm-ev-x" aria-label={`Tirar ${a.nome}`} onClick={() => void apagar('ges_alimentos', a.id, () => setAlis((x) => x.filter((y) => y.id !== a.id)), () => setAlis((x) => [...x, a]), `Tirar ${a.nome} da lista?`)}><X /></button></div>
                  {a.nota && <small>{a.nota}</small>}{a.fonte && <small className="gp-fonte">{a.fonte}</small>}
                  <select className="cx-input" value={a.grupo} onChange={(e) => void moverAli(a, e.target.value as GrupoAlimento)} aria-label={`Grupo de ${a.nome}`}>{GRUPOS.map((x) => <option key={x.id} value={x.id}>{x.rot}</option>)}</select></li>
              ))}</ul>}
            </section>
          ); })}</div>
        </div>
      )}

      {aba === 'medidas' && (
        <div className="gp-pilha">
          <form className="cx-bloco" onSubmit={(e) => void addMed(e)}>
            <div className="cx-bloco-cab"><h2>Nova medição</h2></div>
            <div className="gp-form tres">
              <Campo rot="Data"><input className="cx-input" type="date" value={med.data} onChange={(e) => setMed({ ...med, data: e.target.value })} required /></Campo>
              <Campo rot="Peso (kg)"><input className="cx-input" inputMode="decimal" value={med.peso} onChange={(e) => setMed({ ...med, peso: e.target.value })} placeholder="18,4" /></Campo>
              <Campo rot="Altura (cm)"><input className="cx-input" inputMode="decimal" value={med.altura} onChange={(e) => setMed({ ...med, altura: e.target.value })} placeholder="112" /></Campo>
              <Campo rot="Cintura (cm)"><input className="cx-input" inputMode="decimal" value={med.cintura} onChange={(e) => setMed({ ...med, cintura: e.target.value })} placeholder="54" /></Campo>
              <Campo rot="Braço (cm)"><input className="cx-input" inputMode="decimal" value={med.braco} onChange={(e) => setMed({ ...med, braco: e.target.value })} placeholder="18" /></Campo>
              <Campo rot="Observação"><input className="cx-input" value={med.obs} onChange={(e) => setMed({ ...med, obs: e.target.value })} maxLength={500} /></Campo>
            </div>
            <div className="crm-form-acoes"><button type="submit" className="cx-btn cheio">Salvar medidas</button></div>
          </form>
          {meds.length === 0 ? <p className="cx-vazio">Nenhuma medida registrada.</p> : (
            <div className="cx-card crm-tabela-wrap"><table className="cx-tabela"><thead><tr><th>Data</th><th>Peso</th><th>Altura</th><th>IMC</th><th>Cintura</th><th>Braço</th><th>Observação</th><th /></tr></thead>
              <tbody>{meds.map((m, i) => { const ant = meds[i + 1]; const d = m.peso_kg != null && ant?.peso_kg != null ? Number(m.peso_kg) - Number(ant.peso_kg) : null; return (
                <tr key={m.id}><td>{dia(m.data)}</td><td>{num(m.peso_kg, 'kg')}{d ? <small> ({d > 0 ? '+' : ''}{d.toLocaleString('pt-BR', { maximumFractionDigits: 1 })})</small> : null}</td><td>{num(m.altura_cm, 'cm')}</td><td>{num(imc(m), '')}</td><td>{num(m.cintura_cm, 'cm')}</td><td>{num(m.braco_cm, 'cm')}</td><td>{m.observacao ?? ''}</td>
                  <td><button type="button" className="crm-ev-x" aria-label="Apagar medida" onClick={() => void apagar('ges_medidas', m.id, () => setMeds((l) => l.filter((x) => x.id !== m.id)), () => setMeds((l) => [...l, m].sort((a, b) => b.data.localeCompare(a.data))), 'Apagar esta medição?')}>×</button></td></tr>
              ); })}</tbody></table></div>
          )}
        </div>
      )}

      {aba === 'documentos' && (
        <div className="gp-pilha">
          <section className="cx-bloco gp-add">
            <select className="cx-input" value={docF.tipo} onChange={(e) => setDocF({ ...docF, tipo: e.target.value })} aria-label="Tipo do documento">{Object.entries(TIPO_DOC).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <input className="cx-input" type="date" value={docF.data} onChange={(e) => setDocF({ ...docF, data: e.target.value })} aria-label="Data do documento" />
            <label className={`cx-btn cheio gp-enviar${enviando ? ' ocupado' : ''}`}><Paperclip className="cx-ico" /> {enviando ? 'Enviando…' : 'Escolher arquivo'}<input type="file" multiple disabled={enviando} onChange={(e) => { const el = e.target; void enviarDocs(el.files).then(() => { el.value = ''; }); }} /></label>
          </section>
          {docs.length === 0 ? <p className="cx-vazio">Nenhum documento ainda.</p> : docs.map(cartaoDoc)}
        </div>
      )}
      </div>
    </>
  );
};

export default GesPaciente;
