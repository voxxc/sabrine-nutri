// Página pública /formulario/:token: a família responde a pré-anamnese da Sabrine pelo celular, um bloco por vez.
// Salva sozinha a cada resposta; dá para parar e continuar depois pelo mesmo link. Nada fica guardado no aparelho.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check, FileText, Paperclip } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { NpCarregando, NpPagina } from '@/terapia/NpPagina';
import { ANAMNESE, chamarFormulario, respondida, type DadosFormulario, type Pergunta, type Respostas } from './gesClient';
import './formulario.css';

type Anexo = { id: string; nome: string };
type Aberto = { estado: 'aberto'; paciente: string; aceite: boolean; dados: Partial<DadosFormulario>; respostas: Respostas; anexos: Anexo[] };
type Estado = Aberto | { estado: 'invalido' | 'vencido' | 'enviado' | 'falha' };
const QUEM = ['Mãe', 'Pai', 'Avó ou avô', 'Outro responsável', 'Sou o paciente'];
const DADOS: DadosFormulario = { respondente: '', parentesco: '', nome: '', nascimento: '', telefone: '', email: '', cidade: '' };
const AVISOS: Record<string, [string, string]> = {
  invalido: ['Este link não vale mais.', 'Peça um novo link para a equipe da Nutri Sabrine.'],
  vencido: ['Este link venceu.', 'Peça um novo link para a equipe da Nutri Sabrine. O que você já respondeu está guardado.'],
  enviado: ['Recebemos as suas respostas.', 'A Nutri Sabrine vai ler tudo antes da consulta. Se lembrar de mais alguma coisa, é só contar no dia.'],
  falha: ['Não deu para abrir agora.', 'Confira a internet e atualize a página. Se já respondeu alguma parte, ela está guardada.'],
};

const Campo = ({ q, v, mudar }: { q: Pergunta; v: string | string[] | undefined; mudar: (v: string | string[]) => void }) => {
  if (q.op) {
    const uma = q.tipo === 'uma'; const sel = Array.isArray(v) ? v : v ? [v] : [];
    return (
      <fieldset className="ff-pergunta"><legend>{q.rot}{!uma && <small>Pode marcar mais de uma</small>}</legend>
        <div className="ff-opcoes">{q.op.map((o) => { const on = sel.includes(o); return (
          <button key={o} type="button" aria-pressed={on} onClick={() => mudar(uma ? (on ? '' : o) : on ? sel.filter((x) => x !== o) : [...sel, o])}>{on && <Check aria-hidden="true" />}{o}</button>
        ); })}</div>
      </fieldset>
    );
  }
  return <label className="ff-pergunta"><span>{q.rot}</span>{q.tipo === 'curto'
    ? <input className="np-input" value={(v as string) ?? ''} onChange={(e) => mudar(e.target.value)} maxLength={500} />
    : <textarea className="np-input ff-area" rows={3} value={(v as string) ?? ''} onChange={(e) => mudar(e.target.value)} maxLength={6000} />}</label>;
};

const Anexos = ({ token, lista, mudar }: { token: string; lista: Anexo[]; mudar: (f: (l: Anexo[]) => Anexo[]) => void }) => {
  const [enviando, setEnviando] = useState(''); const [erro, setErro] = useState('');
  const enviar = async (fs: File[], tipo: string) => {
    setErro('');
    for (const a of fs) {
      setEnviando(a.name);
      try {
        const u = await chamarFormulario<{ caminho: string; assinatura: string; tipo: string }>({ acao: 'anexo_url', token, nome: a.name, tamanho: a.size });
        const { error } = await supabase.storage.from('ges-documentos').uploadToSignedUrl(u.caminho, u.assinatura, new Blob([a], { type: u.tipo }), { contentType: u.tipo });
        if (error) throw new Error(`Não foi possível enviar ${a.name}. Tente de novo.`);
        const novo = await chamarFormulario<Anexo>({ acao: 'anexo_ok', token, caminho: u.caminho, nome: a.name, tipo });
        mudar((l) => [...l, novo]);
      } catch (e) { setErro((e as Error).message); }
    }
    setEnviando('');
  };
  const tirar = async (a: Anexo) => {
    mudar((l) => l.filter((x) => x.id !== a.id));
    try { await chamarFormulario({ acao: 'anexo_tirar', token, id: a.id }); } catch { mudar((l) => [...l, a]); setErro('Não foi possível tirar o arquivo.'); }
  };
  const botao = (tipo: string, rot: string) => (
    <label className={`np-btn vazado bloco ff-arquivo${enviando ? ' ocupado' : ''}`}><Paperclip aria-hidden="true" /> {rot}
      <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.heic" disabled={!!enviando} onChange={(e) => { const el = e.target; const fs = Array.from(el.files ?? []); el.value = ''; void enviar(fs, tipo); }} /></label>
  );
  return (
    <div className="ff-pergunta"><span>Se quiser, envie os arquivos agora</span><small>PDF ou foto, até 20 MB cada. Também pode levar na consulta.</small>
      {botao('exame', 'Enviar exame')}{botao('relatorio', 'Enviar relatório ou outro documento')}
      {enviando && <p className="ff-sutil" role="status">Enviando {enviando}…</p>}
      {erro && <p className="np-erro" role="alert">{erro}</p>}
      {lista.length > 0 && <ul className="ff-anexos">{lista.map((a) => <li key={a.id}><FileText aria-hidden="true" /><span>{a.nome}</span><button type="button" onClick={() => void tirar(a)} aria-label={`Tirar ${a.nome}`}>Tirar</button></li>)}</ul>}
    </div>
  );
};

const FormularioFamilia = () => {
  const { token = '' } = useParams();
  const [st, setSt] = useState<Estado | null>(null);
  const [passo, setPasso] = useState(0);
  const [d, setD] = useState(DADOS); const [r, setR] = useState<Respostas>({}); const [anexos, setAnexos] = useState<Anexo[]>([]);
  const [aceite, setAceite] = useState(false); const [erro, setErro] = useState('');
  const [salvo, setSalvo] = useState<'parado' | 'salvando' | 'salvo' | 'erro'>('parado'); const [enviando, setEnviando] = useState(false);
  const atual = useRef({ d, r, aceite }); atual.current = { d, r, aceite };
  const sujo = useRef(false); const timer = useRef<number>(); const fila = useRef<Promise<boolean>>(Promise.resolve(true)); const topo = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const m = document.createElement('meta'); m.name = 'robots'; m.content = 'noindex, nofollow'; document.head.appendChild(m);
    void chamarFormulario<Estado>({ acao: 'abrir', token }).then((x) => {
      if (x.estado === 'aberto') { setD({ ...DADOS, ...x.dados }); setR(x.respostas ?? {}); setAnexos(x.anexos); setAceite(x.aceite); }
      setSt(x);
    }).catch(() => setSt({ estado: 'falha' }));
    return () => { m.remove(); };
  }, [token]);
  useEffect(() => { document.title = 'Formulário antes da consulta · Nutri Sabrine'; }, [st]);

  // um salvamento por vez, sempre com o que está na tela
  const salvar = useCallback(() => {
    window.clearTimeout(timer.current);
    fila.current = fila.current.then(async () => {
      if (!sujo.current) return true;
      sujo.current = false; setSalvo('salvando');
      const x = atual.current;
      try { await chamarFormulario({ acao: 'salvar', token, dados: x.d, respostas: x.r, aceite: x.aceite }); setSalvo(sujo.current ? 'salvando' : 'salvo'); return true; }
      catch { sujo.current = true; setSalvo('erro'); return false; }
    });
    return fila.current;
  }, [token]);
  const pronto = aceite && d.respondente.trim().length >= 2 && !!d.parentesco;
  const mexeu = () => { sujo.current = true; window.clearTimeout(timer.current); if (passo > 0) { setSalvo('salvando'); timer.current = window.setTimeout(() => void salvar(), 1000); } };
  useEffect(() => {
    const sair = (e: BeforeUnloadEvent) => { if (sujo.current && passo > 0) { void salvar(); e.preventDefault(); } };
    const some = () => { if (document.visibilityState === 'hidden' && passo > 0) void salvar(); }; // trocou de aplicativo no celular
    window.addEventListener('beforeunload', sair); document.addEventListener('visibilitychange', some);
    return () => { window.removeEventListener('beforeunload', sair); document.removeEventListener('visibilitychange', some); };
  }, [salvar, passo]);

  if (!st) return <NpCarregando />;
  const moldura = (x: React.ReactNode) => <NpPagina className="ff"><header className="ff-topo"><b>Sabrine Zambiazi</b><span>Nutricionista</span></header><main className="ff-corpo" ref={topo}>{x}</main></NpPagina>;
  if (st.estado !== 'aberto') { const [t, s] = AVISOS[st.estado]; return moldura(<div className="ff-fim">{st.estado === 'enviado' && <span className="ff-ok"><Check aria-hidden="true" /></span>}<h1>{t}</h1><p>{s}</p></div>); }

  const mudaD = (k: keyof DadosFormulario, v: string) => { setD((x) => ({ ...x, [k]: v })); mexeu(); };
  const mudaR = (k: string, v: string | string[]) => { setR((x) => ({ ...x, [k]: v })); mexeu(); };
  const proprio = d.parentesco === 'Sou o paciente';
  const ULTIMO = ANAMNESE.length + 2;
  const ir = (n: number) => { setErro(''); setPasso(n); window.scrollTo({ top: 0 }); };
  const continuar = async () => {
    if (passo === 0) {
      if (d.respondente.trim().length < 2 || !d.parentesco) { setErro('Informe o seu nome e quem você é.'); return; }
      if (!aceite) { setErro('Para continuar, marque a autorização.'); return; }
      sujo.current = true; setEnviando(true); const ok = await salvar(); setEnviando(false);
      if (!ok) { setErro('Não foi possível começar. Confira a internet e tente de novo.'); return; }
    } else void salvar();
    ir(passo + 1);
  };
  const enviar = async () => {
    setErro(''); setEnviando(true); window.clearTimeout(timer.current); await fila.current;
    try { await chamarFormulario({ acao: 'enviar', token, dados: d, respostas: r, aceite }); sujo.current = false; setSt({ estado: 'enviado' }); window.scrollTo({ top: 0 }); }
    catch (e) { setErro((e as Error).message); }
    setEnviando(false);
  };
  const texto = (k: keyof DadosFormulario, rot: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => <label className="ff-pergunta"><span>{rot}</span><input className="np-input" value={d[k]} onChange={(e) => mudaD(k, e.target.value)} {...extra} /></label>;
  const bloco = passo >= 2 && passo < ULTIMO ? ANAMNESE[passo - 2] : null;

  return moldura(<>
    {passo > 0 && <div className="ff-progresso"><i><b style={{ width: `${(passo / ULTIMO) * 100}%` }} /></i>
      <p><span>Parte {passo} de {ULTIMO}</span><span role="status">{salvo === 'salvando' ? 'Salvando…' : salvo === 'erro' ? <button type="button" onClick={() => void salvar()}>Não salvou. Tentar de novo</button> : 'Respostas guardadas'}</span></p></div>}

    {passo === 0 && <section className="ff-passo">
      <h1>Antes da consulta de {st.paciente}</h1>
      <p className="ff-lead">Suas respostas ajudam a Nutri Sabrine a se preparar e a aproveitar melhor o tempo com vocês. Responda o que souber: nenhuma pergunta é obrigatória, e dá para parar e continuar depois por este mesmo link.</p>
      {texto('respondente', 'Seu nome', { autoComplete: 'name', maxLength: 120 })}
      <Campo q={{ id: 'parentesco', rot: 'Você é', tipo: 'uma', op: QUEM }} v={d.parentesco} mudar={(v) => mudaD('parentesco', v as string)} />
      <label className="np-check"><input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} />
        <span>{proprio ? 'Autorizo o uso dos meus dados de saúde' : `Sou responsável por ${st.paciente} e autorizo o uso dos dados de saúde informados aqui`}, somente para o atendimento nutricional. <Link to="/privacidade" target="_blank">Como cuidamos dos dados</Link></span></label>
      <p className="ff-sutil">Este link é só de vocês: não encaminhe para outras pessoas.</p>
    </section>}

    {passo === 1 && <section className="ff-passo"><h1>{proprio ? 'Seus dados' : 'Dados do paciente'}</h1>
      {texto('nome', 'Nome completo do paciente', { maxLength: 160, autoComplete: 'off' })}
      {texto('nascimento', 'Data de nascimento', { type: 'date', min: '1900-01-01', max: new Date().toISOString().slice(0, 10) })}
      {texto('telefone', 'WhatsApp para contato', { inputMode: 'tel', autoComplete: 'tel', maxLength: 30 })}
      {texto('email', 'E-mail', { type: 'email', autoComplete: 'email', maxLength: 120 })}
      {texto('cidade', 'Cidade', { maxLength: 80 })}
    </section>}

    {bloco && <section className="ff-passo" key={bloco.id}><h1>{bloco.titulo}</h1>
      {bloco.id === 'neuro' && <p className="ff-lead">Se não se aplica, pode pular esta parte.</p>}{bloco.id === 'dia' && <p className="ff-lead">{bloco.sub}</p>}
      {bloco.perguntas.map((q) => <Campo key={q.id} q={proprio && q.id === 'sinais' ? { ...q, rot: 'Você apresenta' } : q} v={r[q.id]} mudar={(v) => mudaR(q.id, v)} />)}
      {bloco.id === 'exames' && <Anexos token={token} lista={anexos} mudar={setAnexos} />}
    </section>}

    {passo === ULTIMO && <section className="ff-passo"><h1>Tudo pronto para enviar?</h1><p className="ff-lead">Toque em uma parte para rever ou completar. Depois de enviar, as respostas não podem mais ser mudadas por aqui.</p>
      <ul className="ff-partes">{ANAMNESE.map((b, i) => { const n = b.perguntas.filter((q) => respondida(r[q.id])).length; return <li key={b.id}><button type="button" onClick={() => ir(i + 2)}><span>{b.titulo}</span><small>{n === 0 ? 'Em branco' : `${n} de ${b.perguntas.length}`}</small></button></li>; })}</ul>
    </section>}

    {erro && <p className="np-erro" role="alert">{erro}</p>}
    <div className="ff-acoes">
      {passo > 0 && <button type="button" className="np-btn vazado" onClick={() => { void salvar(); ir(passo - 1); }} disabled={enviando}>Voltar</button>}
      {passo === ULTIMO ? <button type="button" className="np-btn cheio" onClick={() => void enviar()} disabled={enviando || !pronto}>{enviando ? 'Enviando…' : 'Enviar respostas'}</button>
        : <button type="button" className="np-btn cheio" onClick={() => void continuar()} disabled={enviando}>{passo === 0 ? (st.aceite ? 'Continuar' : 'Começar') : 'Continuar'}</button>}
    </div>
  </>);
};
export default FormularioFamilia;
