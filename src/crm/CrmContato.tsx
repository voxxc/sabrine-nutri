// CRM · ficha do contato: dados, etapa, histórico e tarefas.
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { CorEtapa, CrmCabecalho } from './CrmUi';
import { CrmListaTarefas, CrmNovaTarefa } from './CrmTarefas';
import { CrmConsultasContato } from './CrmConsultasContato';
import { CrmTriagem } from './CrmTriagem';
import {
  OFF_TRAFEGO, carregarConfig, carregarPessoas, crm, dataHora, dinheiro, EVENTO_ROTULO, EVENTOS_MANUAIS, idadeTexto, linkWhatsApp,
  numeroOuNulo, telefoneBonito, telefoneCanonico,
  type CrmContato as Contato, type CrmEtapa, type CrmEvento, type CrmFunil, type CrmOrigem, type CrmPessoa, type CrmTarefa, type CrmTipoEvento, type MetaLead,
  patchDaEtapa,
} from './crmClient';
import { confirmar } from '@/lib/dialogo';

type Form = Record<'nome' | 'telefone' | 'email' | 'cidade' | 'crianca_nome' | 'crianca_nascimento' | 'queixa' | 'origem_id'
  | 'indicado_por' | 'valor_previsto' | 'valor_fechado' | 'motivo_perda' | 'observacoes', string>;

const paraForm = (c: Contato): Form => ({
  nome: c.nome, telefone: c.telefone ?? '', email: c.email ?? '', cidade: c.cidade ?? '',
  crianca_nome: c.crianca_nome ?? '', crianca_nascimento: c.crianca_nascimento ?? '', queixa: c.queixa ?? '',
  origem_id: c.origem_id ?? '', indicado_por: c.indicado_por ?? '',
  valor_previsto: c.valor_previsto == null ? '' : String(c.valor_previsto).replace('.', ','),
  valor_fechado: c.valor_fechado == null ? '' : String(c.valor_fechado).replace('.', ','),
  motivo_perda: c.motivo_perda ?? '', observacoes: c.observacoes ?? '',
});

const CrmContato = () => {
  const { id } = useParams();
  const { ehCrm, ehAdmin, user } = useNpAuth();
  const nav = useNavigate();
  const [c, setC] = useState<Contato | null | undefined>(undefined);
  const [funis, setFunis] = useState<CrmFunil[]>([]);
  const [etapas, setEtapas] = useState<CrmEtapa[]>([]);
  const [origens, setOrigens] = useState<CrmOrigem[]>([]);
  const [pessoas, setPessoas] = useState<CrmPessoa[]>([]);
  const [eventos, setEventos] = useState<CrmEvento[]>([]);
  const [tarefas, setTarefas] = useState<CrmTarefa[]>([]);
  const [leads, setLeads] = useState<MetaLead[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [nota, setNota] = useState<{ tipo: CrmTipoEvento; texto: string }>({ tipo: 'nota', texto: '' });

  const recarregarEventos = async () => {
    const { data } = await crm.from('crm_eventos').select('*').eq('contato_id', id).order('created_at', { ascending: false }).limit(200);
    setEventos((data ?? []) as CrmEvento[]);
  };
  const recarregarTarefas = async () => {
    const { data } = await crm.from('crm_tarefas').select('*').eq('contato_id', id).order('concluida_em', { nullsFirst: true }).order('prazo', { nullsFirst: false });
    setTarefas((data ?? []) as CrmTarefa[]);
  };

  useEffect(() => {
    if (!id) return;
    void Promise.all([
      crm.from('crm_contatos').select('*').eq('id', id).maybeSingle(),
      carregarConfig(),
      carregarPessoas(),
    ]).then(([r, cfg, p]: [{ data: Contato | null }, Awaited<ReturnType<typeof carregarConfig>>, CrmPessoa[]]) => {
      setC(r.data ?? null);
      if (r.data) setForm(paraForm(r.data));
      setFunis(cfg.funis); setEtapas(cfg.etapas); setOrigens(cfg.origens); setPessoas(p);
    });
    void recarregarEventos();
    void recarregarTarefas();
    void crm.from('meta_leads').select('*').eq('contato_id', id).order('created_at', { ascending: false })
      .then(({ data }: { data: MetaLead[] | null }) => setLeads(data ?? []));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const pessoaNome = useMemo(() => Object.fromEntries(pessoas.map((p) => [p.user_id, p.nome])), [pessoas]);

  if (!ehCrm) return <Navigate to="/app" replace />;
  if (c === undefined) return <p className="cx-lead">Carregando…</p>;
  if (c === null || !form) {
    return (
      <>
        <CrmCabecalho titulo="Contato" enfase="não encontrado." atual="Contato" />
        <article className="cx-card"><p>Este contato não existe mais. <Link to="/crm/pipelines">Voltar às pipelines</Link></p></article>
      </>
    );
  }

  const etapa = etapas.find((e) => e.id === c.etapa_id);
  const funilVisto = c.funil_id ?? (funis.find((f) => f.padrao && !f.arquivado) ?? funis[0])?.id;
  const etapasDoFunil = etapas.filter((e) => e.funil_id === funilVisto).sort((a, b) => a.ordem - b.ordem);
  const wa = linkWhatsApp(c.telefone);
  const campo = (k: keyof Form) => ({
    value: form[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => (f ? { ...f, [k]: e.target.value } : f)),
  });

  // muda algo na hora (otimista) e grava; se falhar, volta
  const mudar = async (patch: Partial<Contato>, ok?: string) => {
    const antes = c;
    setC({ ...c, ...patch });
    setMsg(null);
    const { data, error } = await crm.from('crm_contatos').update(patch).eq('id', c.id).select('*').single();
    if (error || !data) { setC(antes); setMsg({ tipo: 'erro', texto: 'Não foi possível salvar. Tente de novo.' }); return false; }
    setC(data as Contato);
    void recarregarEventos();
    if (ok) setMsg({ tipo: 'ok', texto: ok });
    return true;
  };

  const salvarDados = async (e: FormEvent) => {
    e.preventDefault();
    if (form.nome.trim().length < 2) { setMsg({ tipo: 'erro', texto: 'O nome é obrigatório.' }); return; }
    setSalvando(true);
    await mudar({
      nome: form.nome.trim(),
      telefone: form.telefone.trim() || null,
      email: form.email.trim().toLowerCase() || null,
      cidade: form.cidade.trim() || null,
      crianca_nome: form.crianca_nome.trim() || null,
      crianca_nascimento: form.crianca_nascimento || null,
      queixa: form.queixa.trim() || null,
      origem_id: form.origem_id || null,
      indicado_por: form.indicado_por.trim() || null,
      valor_previsto: numeroOuNulo(form.valor_previsto),
      valor_fechado: numeroOuNulo(form.valor_fechado),
      motivo_perda: form.motivo_perda.trim() || null,
      observacoes: form.observacoes.trim() || null,
    }, 'Dados salvos.');
    setSalvando(false);
  };

  const mudarEtapa = async (etapaId: string | null) => {
    await mudar(await patchDaEtapa(etapas.find((x) => x.id === etapaId) ?? null), etapaId ? 'Etapa alterada.' : 'Saiu da pipeline.');
  };

  const registrar = async (e: FormEvent) => {
    e.preventDefault();
    if (!nota.texto.trim()) return;
    const provisorio: CrmEvento = { id: `tmp-${Date.now()}`, contato_id: c.id, tipo: nota.tipo, texto: nota.texto.trim(), autor_id: user?.id ?? null, created_at: new Date().toISOString() };
    setEventos((l) => [provisorio, ...l]);
    setNota((n) => ({ ...n, texto: '' }));
    const { error } = await crm.from('crm_eventos').insert({ contato_id: c.id, tipo: provisorio.tipo, texto: provisorio.texto, autor_id: user?.id });
    if (error) { setEventos((l) => l.filter((x) => x.id !== provisorio.id)); setMsg({ tipo: 'erro', texto: 'Não foi possível registrar. Tente de novo.' }); return; }
    void recarregarEventos();
  };

  const apagarEvento = async (ev: CrmEvento) => {
    if (!await confirmar('Apagar este registro do histórico?')) return;
    setEventos((l) => l.filter((x) => x.id !== ev.id));
    const { error } = await crm.from('crm_eventos').delete().eq('id', ev.id);
    if (error) void recarregarEventos();
  };

  const virarPaciente = async () => {
    if (!c.crianca_nome?.trim()) { setMsg({ tipo: 'erro', texto: 'Preencha e salve o nome da criança antes.' }); return; }
    if (!await confirmar(`Cadastrar ${c.crianca_nome} como paciente no NeuroPaladar?`)) return;
    const { data, error } = await crm.rpc('crm_virar_paciente', { _contato: c.id });
    if (error || !data) { setMsg({ tipo: 'erro', texto: 'Não foi possível cadastrar a criança. Tente de novo.' }); return; }
    setC({ ...c, paciente_id: data as string });
    void recarregarEventos();
    setMsg({ tipo: 'ok', texto: 'Criança cadastrada no NeuroPaladar.' });
  };

  const arquivar = async () => {
    const arq = !c.arquivado_em;
    if (arq && !await confirmar('Arquivar este contato? Ele sai do funil, mas continua na lista de contatos.')) return;
    await mudar({ arquivado_em: arq ? new Date().toISOString() : null }, arq ? 'Contato arquivado.' : 'Contato de volta ao funil.');
  };

  const apagar = async () => {
    if (!await confirmar(`Apagar ${c.nome} de vez? O histórico e as tarefas também somem. Não dá para desfazer.`)) return;
    const { error } = await crm.from('crm_contatos').delete().eq('id', c.id);
    if (error) { setMsg({ tipo: 'erro', texto: 'Não foi possível apagar.' }); return; }
    nav('/crm/contatos', { replace: true });
  };

  const origemNome = origens.find((o) => o.id === form.origem_id)?.nome ?? '';

  return (
    <>
      <CrmCabecalho
        titulo={c.nome} enfase={c.crianca_nome ? `· ${c.crianca_nome}` : ''} atual={c.nome}
        acoes={(
          <>
            {c.telefone && <Link className="cx-btn cheio" to={`/crm/conversas?contato=${c.id}`}>Conversar</Link>}
            {wa && <a className="cx-btn vazado" href={wa} target="_blank" rel="noreferrer" title="Abre no WhatsApp deste computador/celular">WhatsApp Web</a>}
            {c.telefone && <a className="cx-btn vazado" href={`tel:+${telefoneCanonico(c.telefone)}`}>Ligar</a>}
          </>
        )}
      />

      {c.arquivado_em && <p className="cx-aviso">Este contato está <b>arquivado</b> e não aparece no funil.</p>}
      {msg && <p className={msg.tipo === 'erro' ? 'cx-erro' : 'crm-ok'} role={msg.tipo === 'erro' ? 'alert' : 'status'}>{msg.texto}</p>}

      <div className="cx-ficha crm-ficha">
        <div className="cx-ficha-principal">
          <section className="cx-bloco">
            <div className="cx-bloco-cab">
              <h2>Etapa</h2>
              {etapa && <span className="crm-etapa-atual"><CorEtapa cor={etapa.cor} />{etapa.nome}</span>}
            </div>
            <div className="crm-etapas-trilho" role="group" aria-label="Mudar etapa">
              <button type="button" className="crm-etapa-btn" aria-pressed={!c.etapa_id} onClick={() => c.etapa_id && void mudarEtapa(null)}>Nenhum</button>
              {etapasDoFunil.map((e) => (
                <button key={e.id} type="button" className={`crm-etapa-btn ${e.tipo}`} aria-pressed={e.id === c.etapa_id} onClick={() => e.id !== c.etapa_id && void mudarEtapa(e.id)}>
                  <CorEtapa cor={e.cor} />{e.nome}
                </button>
              ))}
            </div>
            <div className="cx-form-grade">
              <label className="cx-campo"><span>Responsável</span>
                <select className="cx-input" value={c.responsavel_id ?? ''} onChange={(e) => void mudar({ responsavel_id: e.target.value || null }, 'Responsável alterado.')}>
                  <option value="">Ninguém</option>
                  {pessoas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nome}</option>)}
                </select>
              </label>
              {c.funil_id && funis.filter((f) => !f.arquivado).length > 1 && (
                <label className="cx-campo"><span>Funil</span>
                  <select className="cx-input" value={c.funil_id} onChange={(e) => {
                    const prim = etapas.filter((x) => x.funil_id === e.target.value).sort((a, b) => a.ordem - b.ordem)[0];
                    if (prim) void mudar({ funil_id: e.target.value, etapa_id: prim.id }, 'Funil alterado.');
                  }}>
                    {funis.filter((f) => !f.arquivado).map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                  </select>
                </label>
              )}
            </div>
            {c.paciente_id ? (
              <Link className="cx-aviso cx-aviso-link" to={`/app/pacientes/${c.paciente_id}`}><b>Paciente no NeuroPaladar.</b> Abrir a ficha da criança →</Link>
            ) : (
              <button type="button" className="cx-btn caramelo crm-virar" onClick={() => void virarPaciente()}>Virar paciente no NeuroPaladar</button>
            )}
          </section>

          <CrmTriagem contato={c} salvar={mudar} />

          <CrmConsultasContato contatoId={c.id} funilId={c.funil_id} etapaId={c.etapa_id} etapas={etapas} pessoas={pessoas}
            aoMudarEtapa={() => { void crm.from('crm_contatos').select('*').eq('id', c.id).maybeSingle().then(({ data }: { data: Contato | null }) => { if (data) setC(data); }); void recarregarEventos(); }} />

          <form className="cx-bloco" onSubmit={salvarDados}>
            <div className="cx-bloco-cab"><h2>Dados</h2></div>
            <div className="cx-form-grade">
              <label className="cx-campo"><span>Nome</span><input className="cx-input" {...campo('nome')} maxLength={120} /></label>
              <label className="cx-campo"><span>WhatsApp / telefone</span><input className="cx-input" {...campo('telefone')} inputMode="tel" /></label>
              <label className="cx-campo"><span>E-mail</span><input className="cx-input" type="email" {...campo('email')} /></label>
              <label className="cx-campo"><span>Cidade</span><input className="cx-input" {...campo('cidade')} maxLength={80} /></label>
              <label className="cx-campo"><span>Nome da criança</span><input className="cx-input" {...campo('crianca_nome')} maxLength={120} /></label>
              <label className="cx-campo"><span>Nascimento {form.crianca_nascimento ? `(${idadeTexto(form.crianca_nascimento)})` : ''}</span><input className="cx-input" type="date" {...campo('crianca_nascimento')} /></label>
              <label className="cx-campo"><span>Origem</span>
                <select className="cx-input" {...campo('origem_id')}>
                  <option value="">{form.indicado_por.trim() ? 'Indicação' : OFF_TRAFEGO}</option>
                  {origens.filter((o) => o.ativo || o.id === form.origem_id).map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
                </select>
              </label>
              {(origemNome.toLowerCase().startsWith('indica') || form.indicado_por) && (
                <label className="cx-campo"><span>Indicado por</span><input className="cx-input" {...campo('indicado_por')} maxLength={120} /></label>
              )}
              <label className="cx-campo"><span>Valor previsto (R$)</span><input className="cx-input" {...campo('valor_previsto')} inputMode="decimal" /></label>
              <label className="cx-campo"><span>Valor fechado (R$)</span><input className="cx-input" {...campo('valor_fechado')} inputMode="decimal" /></label>
            </div>
            <label className="cx-campo"><span>Queixa / motivo do contato</span><textarea className="cx-input cx-textarea" {...campo('queixa')} rows={2} maxLength={2000} /></label>
            {etapa?.tipo === 'perdido' && (
              <label className="cx-campo"><span>Por que não seguiu</span><input className="cx-input" {...campo('motivo_perda')} maxLength={300} placeholder="Ex.: preço, distância, sem resposta" /></label>
            )}
            <label className="cx-campo"><span>Observações</span><textarea className="cx-input cx-textarea" {...campo('observacoes')} rows={3} maxLength={4000} /></label>
            <div className="crm-form-acoes">
              <button className="cx-btn cheio" type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar dados'}</button>
            </div>
            <p className="cx-dica-esq">
              Criado em {dataHora(c.created_at)}{c.fechado_em ? ` · fechou em ${dataHora(c.fechado_em)}` : ''}
              {c.valor_fechado ? ` · ${dinheiro(c.valor_fechado)}` : ''}{c.telefone ? ` · ${telefoneBonito(c.telefone)}` : ''}
            </p>
          </form>

          <div className="crm-perigo">
            <button type="button" className="cx-btn vazado" onClick={() => void arquivar()}>{c.arquivado_em ? 'Voltar ao funil' : 'Arquivar'}</button>
            {ehAdmin && <button type="button" className="cx-btn vazado crm-apagar" onClick={() => void apagar()}>Apagar de vez</button>}
          </div>
        </div>

        <aside className="cx-ficha-lado crm-lado">
          {leads.length > 0 && (
            <section className="cx-bloco">
              <div className="cx-bloco-cab"><h3>Formulário do anúncio</h3></div>
              {leads.map((l) => (
                <div key={l.id} className="crm-lead-respostas">
                  <p className="cx-dica-esq">{dataHora(l.criado_em_meta ?? l.created_at)}{l.form_nome ? ` · ${l.form_nome}` : ''}{l.campanha_nome ? ` · ${l.campanha_nome}` : ''}</p>
                  <dl>{l.respostas.map((r, i) => <div key={i}><dt>{r.campo}</dt><dd>{r.valor}</dd></div>)}</dl>
                </div>
              ))}
            </section>
          )}

          <section className="cx-bloco">
            <div className="cx-bloco-cab"><h3>Tarefas</h3></div>
            <CrmNovaTarefa contatoId={c.id} pessoas={pessoas} aoCriar={(t) => setTarefas((l) => [t, ...l])} />
            <CrmListaTarefas tarefas={tarefas} pessoaNome={pessoaNome} aoMudar={setTarefas} semContato />
          </section>

          <section className="cx-bloco">
            <div className="cx-bloco-cab"><h3>Histórico</h3></div>
            <form className="crm-registrar" onSubmit={registrar}>
              <select className="cx-input" value={nota.tipo} onChange={(e) => setNota((n) => ({ ...n, tipo: e.target.value as CrmTipoEvento }))} aria-label="Tipo">
                {EVENTOS_MANUAIS.map((t) => <option key={t} value={t}>{EVENTO_ROTULO[t]}</option>)}
              </select>
              <textarea className="cx-input cx-textarea" rows={2} value={nota.texto} onChange={(e) => setNota((n) => ({ ...n, texto: e.target.value }))} placeholder="O que aconteceu?" maxLength={4000} aria-label="Texto" />
              <button className="cx-btn cheio" type="submit" disabled={!nota.texto.trim()}>Registrar</button>
            </form>
            <ol className="crm-linha">
              {eventos.map((ev) => (
                <li key={ev.id} className={`crm-ev ${ev.tipo}`}>
                  <div className="crm-ev-cab">
                    <span className="crm-ev-tipo">{EVENTO_ROTULO[ev.tipo]}</span>
                    <time dateTime={ev.created_at}>{dataHora(ev.created_at)}</time>
                    {ev.autor_id && <span className="crm-ev-autor">{pessoaNome[ev.autor_id] ?? ''}</span>}
                    {EVENTOS_MANUAIS.includes(ev.tipo) && (ev.autor_id === user?.id || ehAdmin) && !ev.id.startsWith('tmp-') && (
                      <button type="button" className="crm-ev-x" onClick={() => void apagarEvento(ev)} aria-label="Apagar registro">×</button>
                    )}
                  </div>
                  {ev.texto && <p>{ev.texto}</p>}
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </>
  );
};

export default CrmContato;
