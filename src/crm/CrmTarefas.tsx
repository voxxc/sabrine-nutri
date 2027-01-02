// CRM · tarefas (página e peças usadas na ficha do contato).
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { LinkFicha } from './fichaLink';
import { Link, Navigate } from 'react-router-dom';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { CrmCabecalho } from './CrmUi';
import { carregarPessoas, crm, dataHora, paraInputDataHora, type CrmPessoa, type CrmTarefa } from './crmClient';
import { confirmar } from '@/lib/dialogo';

const atrasada = (t: CrmTarefa) => !t.concluida_em && !!t.prazo && new Date(t.prazo).getTime() < Date.now();
const SELECT = '*, contato:crm_contatos(id, nome, crianca_nome)';

// ------------------------------------------------------------------ nova tarefa
export const CrmNovaTarefa = ({ contatoId, pessoas, aoCriar }: { contatoId?: string; pessoas: CrmPessoa[]; aoCriar: (t: CrmTarefa) => void }) => {
  const { user } = useNpAuth();
  const [f, setF] = useState({ titulo: '', prazo: '', responsavel_id: user?.id ?? '' });
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState('');

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.titulo.trim()) return;
    setErro('');
    const { data, error } = await crm.from('crm_tarefas').insert({
      titulo: f.titulo.trim(),
      prazo: f.prazo ? new Date(f.prazo).toISOString() : null,
      responsavel_id: f.responsavel_id || null,
      contato_id: contatoId ?? null,
    }).select(SELECT).single();
    if (error || !data) { setErro('Não foi possível criar a tarefa.'); return; }
    aoCriar(data as CrmTarefa);
    setF((x) => ({ ...x, titulo: '', prazo: '' }));
    setAberto(false);
  };

  if (!aberto) return <button type="button" className="cx-btn vazado crm-nova-tarefa" onClick={() => setAberto(true)}>+ Nova tarefa</button>;
  return (
    <form className="crm-tarefa-form" onSubmit={salvar}>
      <input className="cx-input" value={f.titulo} onChange={(e) => setF((x) => ({ ...x, titulo: e.target.value }))} placeholder="Ex.: ligar para confirmar a consulta" maxLength={200} autoFocus aria-label="Tarefa" />
      <div className="crm-tarefa-form-linha">
        <input className="cx-input" type="datetime-local" value={f.prazo} onChange={(e) => setF((x) => ({ ...x, prazo: e.target.value }))} aria-label="Prazo" />
        <select className="cx-input" value={f.responsavel_id} onChange={(e) => setF((x) => ({ ...x, responsavel_id: e.target.value }))} aria-label="Responsável">
          <option value="">Ninguém</option>
          {pessoas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nome}</option>)}
        </select>
      </div>
      {erro && <p className="cx-erro">{erro}</p>}
      <div className="crm-form-acoes">
        <button type="button" className="cx-btn vazado" onClick={() => setAberto(false)}>Cancelar</button>
        <button type="submit" className="cx-btn cheio" disabled={!f.titulo.trim()}>Criar</button>
      </div>
    </form>
  );
};

// ------------------------------------------------------------------ lista
export const CrmListaTarefas = ({ tarefas, pessoaNome, aoMudar, semContato = false }: {
  tarefas: CrmTarefa[];
  pessoaNome: Record<string, string>;
  aoMudar: (fn: (l: CrmTarefa[]) => CrmTarefa[]) => void;
  semContato?: boolean;
}) => {
  const { user, ehAdmin } = useNpAuth();
  const [editando, setEditando] = useState<string | null>(null);

  const alternar = async (t: CrmTarefa) => {
    const concluida_em = t.concluida_em ? null : new Date().toISOString();
    aoMudar((l) => l.map((x) => (x.id === t.id ? { ...x, concluida_em } : x)));
    const { error } = await crm.from('crm_tarefas').update({ concluida_em }).eq('id', t.id);
    if (error) aoMudar((l) => l.map((x) => (x.id === t.id ? t : x)));
  };
  const mudarPrazo = async (t: CrmTarefa, v: string) => {
    const prazo = v ? new Date(v).toISOString() : null;
    aoMudar((l) => l.map((x) => (x.id === t.id ? { ...x, prazo } : x)));
    setEditando(null);
    const { error } = await crm.from('crm_tarefas').update({ prazo }).eq('id', t.id);
    if (error) aoMudar((l) => l.map((x) => (x.id === t.id ? t : x)));
  };
  const apagar = async (t: CrmTarefa) => {
    if (!await confirmar('Apagar esta tarefa?')) return;
    aoMudar((l) => l.filter((x) => x.id !== t.id));
    const { error } = await crm.from('crm_tarefas').delete().eq('id', t.id);
    if (error) aoMudar((l) => [t, ...l]);
  };

  if (!tarefas.length) return <p className="cx-vazio">Nenhuma tarefa.</p>;
  return (
    <ul className="crm-tarefas">
      {tarefas.map((t) => (
        <li key={t.id} className={`${t.concluida_em ? 'feita' : ''} ${atrasada(t) ? 'atrasada' : ''}`}>
          <input type="checkbox" checked={!!t.concluida_em} onChange={() => void alternar(t)} aria-label={`Concluir: ${t.titulo}`} />
          <div className="crm-tarefa-txt">
            <b>{t.titulo}</b>
            <small>
              {editando === t.id ? (
                <input className="cx-input crm-prazo-edit" type="datetime-local" defaultValue={paraInputDataHora(t.prazo)} autoFocus
                  onBlur={(e) => void mudarPrazo(t, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditando(null); }} />
              ) : (
                <button type="button" className="crm-link" onClick={() => setEditando(t.id)}>{t.prazo ? dataHora(t.prazo) : 'sem prazo'}</button>
              )}
              {atrasada(t) && <span className="cx-tag atencao">Atrasada</span>}
              {t.responsavel_id && <span> · {pessoaNome[t.responsavel_id] ?? ''}</span>}
              {!semContato && t.contato && (
                <> · <LinkFicha id={t.contato.id}>{t.contato.nome}{t.contato.crianca_nome ? ` (${t.contato.crianca_nome})` : ''}</LinkFicha></>
              )}
            </small>
          </div>
          {(t.criado_por === user?.id || ehAdmin) && <button type="button" className="crm-ev-x" onClick={() => void apagar(t)} aria-label="Apagar tarefa">×</button>}
        </li>
      ))}
    </ul>
  );
};

// ------------------------------------------------------------------ página
const CrmTarefas = () => {
  const { ehCrm, user } = useNpAuth();
  const [tarefas, setTarefas] = useState<CrmTarefa[] | null>(null);
  const [pessoas, setPessoas] = useState<CrmPessoa[]>([]);
  const [quem, setQuem] = useState<'minhas' | 'todas'>('minhas');
  const [mostrar, setMostrar] = useState<'abertas' | 'feitas'>('abertas');

  useEffect(() => {
    void carregarPessoas().then(setPessoas);
  }, []);
  useEffect(() => {
    setTarefas(null);
    let q = crm.from('crm_tarefas').select(SELECT);
    q = mostrar === 'abertas' ? q.is('concluida_em', null).order('prazo', { nullsFirst: false }) : q.not('concluida_em', 'is', null).order('concluida_em', { ascending: false }).limit(100);
    void q.then(({ data }: { data: CrmTarefa[] | null }) => setTarefas(data ?? []));
  }, [mostrar]);

  const pessoaNome = useMemo(() => Object.fromEntries(pessoas.map((p) => [p.user_id, p.nome])), [pessoas]);
  const lista = useMemo(() => (tarefas ?? []).filter((t) => quem === 'todas' || t.responsavel_id === user?.id), [tarefas, quem, user]);
  const nAtrasadas = lista.filter(atrasada).length;

  if (!ehCrm) return <Navigate to="/app" replace />;

  return (
    <>
      <CrmCabecalho titulo="Tarefas" enfase="do atendimento." atual="Tarefas" />
      <div className="crm-filtros">
        <div className="crm-segmento" role="group" aria-label="De quem">
          <button type="button" aria-pressed={quem === 'minhas'} onClick={() => setQuem('minhas')}>Minhas</button>
          <button type="button" aria-pressed={quem === 'todas'} onClick={() => setQuem('todas')}>Da equipe</button>
        </div>
        <div className="crm-segmento" role="group" aria-label="Quais">
          <button type="button" aria-pressed={mostrar === 'abertas'} onClick={() => setMostrar('abertas')}>Abertas</button>
          <button type="button" aria-pressed={mostrar === 'feitas'} onClick={() => setMostrar('feitas')}>Concluídas</button>
        </div>
        {mostrar === 'abertas' && nAtrasadas > 0 && <span className="cx-tag atencao">{nAtrasadas} {nAtrasadas === 1 ? 'atrasada' : 'atrasadas'}</span>}
      </div>
      <div className="cx-bloco crm-bloco-tarefas">
        <CrmNovaTarefa pessoas={pessoas} aoCriar={(t) => { if (mostrar === 'abertas') setTarefas((l) => [t, ...(l ?? [])]); }} />
        {tarefas === null ? <p className="cx-vazio">Carregando…</p> : <CrmListaTarefas tarefas={lista} pessoaNome={pessoaNome} aoMudar={(fn) => setTarefas((l) => fn(l ?? []))} />}
      </div>
    </>
  );
};

export default CrmTarefas;
