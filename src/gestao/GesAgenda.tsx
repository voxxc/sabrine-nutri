// Agenda da clínica, usada nos dois sistemas com os MESMOS dados: dentro da Gestão (/gestao) e dentro do CRM
// (/crm/agenda, sistema="crm"). Quem está no CRM não sai do CRM para ver a agenda. Semana ou dia, com as consultas (as mesmas do CRM), os horários de atendimento
// e os bloqueios. Clicar num horário vazio marca consulta; clicar numa consulta abre os detalhes.
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { LinkFicha, useAbrirFicha } from '@/crm/fichaLink';
import { useAbrirPaciente } from './pacienteLink';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Lock } from 'lucide-react';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { CrmCabecalho, CrmJanela } from '@/crm/CrmUi';
import {
  avancarEtapaPara, carregarPessoas, telefoneBonito, carregarTiposConsulta, crm, dinheiro, idadeTexto, OBJETIVO_ROTULO, STATUS_CONSULTA,
  type ConsultaStatus, type CrmConsulta, type CrmContato, type CrmPessoa, type GesBloqueio, type GesHorario, type GesTipoConsulta,
} from '@/crm/crmClient';
import './gestao.css';
import { confirmar, avisar } from '@/lib/dialogo';

type Sistema = 'crm' | 'gestao';
type ContatoMini = Pick<CrmContato, 'id' | 'nome' | 'crianca_nome' | 'crianca_nascimento' | 'telefone' | 'objetivo' | 'parentesco' | 'cidade' | 'modalidade' | 'encaminhado_por' | 'triagem_resumo'>;
type Consulta = CrmConsulta & { criado_por?: string | null; crm_contatos: ContatoMini | null };
const CONTATO = 'id, nome, crianca_nome, crianca_nascimento, telefone, objetivo, parentesco, cidade, modalidade, encaminhado_por, triagem_resumo';

/** Consulta que a IA marcou no Simulador: aparece por cima da agenda, com a etiqueta "Teste", e não conta em nada. */
type ConsultaTeste = { id: string; crianca_nome: string | null; inicio: string; duracao_min: number; tipo: CrmConsulta['tipo']; confirmada_em: string | null; created_at: string };

const PX_HORA = 56;
const dia0 = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const somaDias = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const segunda = (d: Date) => somaDias(dia0(d), -((d.getDay() + 6) % 7));
const mesmoDia = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const minutosDe = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + (m || 0); };
const doisDig = (n: number) => String(n).padStart(2, '0');
const paraData = (d: Date) => `${d.getFullYear()}-${doisDig(d.getMonth() + 1)}-${doisDig(d.getDate())}`;
const paraHora = (d: Date) => `${doisDig(d.getHours())}:${doisDig(d.getMinutes())}`;
const horaTxt = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** ?dia=AAAA-MM-DD abre a agenda já naquele dia (vindo de uma conversa, por exemplo). */
const diaDoLink = (v: string | null) => {
  const m = v?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
};

const GesAgenda = ({ sistema = 'gestao' }: { sistema?: Sistema }) => {
  const { user, ehAdmin } = useNpAuth();
  const [params] = useSearchParams();
  const [modo, setModo] = useState<'semana' | 'dia'>(() => (window.innerWidth < 760 ? 'dia' : 'semana'));
  const [ref, setRef] = useState(() => diaDoLink(params.get('dia')) ?? dia0(new Date()));
  const [consultas, setConsultas] = useState<Consulta[] | null>(null);
  const [testes, setTestes] = useState<ConsultaTeste[]>([]);
  const [testeAberto, setTesteAberto] = useState<ConsultaTeste | null>(null);
  const [horarios, setHorarios] = useState<GesHorario[]>([]);
  const [bloqueios, setBloqueios] = useState<GesBloqueio[]>([]);
  const [tipos, setTipos] = useState<GesTipoConsulta[]>([]);
  const [pessoas, setPessoas] = useState<CrmPessoa[]>([]);
  const [nova, setNova] = useState<{ data: string; hora: string } | null>(null);
  const [aberta, setAberta] = useState<Consulta | null>(null);
  const [bloquear, setBloquear] = useState(false);
  const [bloqueioAberto, setBloqueioAberto] = useState<GesBloqueio | null>(null);

  const dias = useMemo(() => (modo === 'dia' ? [ref] : Array.from({ length: 7 }, (_, i) => somaDias(segunda(ref), i))), [modo, ref]);
  const ini = dias[0];
  const fim = somaDias(dias[dias.length - 1], 1);

  const carregar = useCallback(async () => {
    const [c, b, t] = await Promise.all([
      crm.from('crm_consultas').select(`*, crm_contatos(${CONTATO})`)
        .gte('inicio', ini.toISOString()).lt('inicio', fim.toISOString()).order('inicio'),
      crm.from('ges_bloqueios').select('*').lt('inicio', fim.toISOString()).gt('fim', ini.toISOString()),
      crm.from('ia_treino_consultas').select('*').eq('status', 'agendada').gte('inicio', ini.toISOString()).lt('inicio', fim.toISOString()).order('inicio'),
    ]);
    setTestes((t.data ?? []) as ConsultaTeste[]);
    setConsultas((c.data ?? []) as Consulta[]);
    setBloqueios((b.data ?? []) as GesBloqueio[]);
  }, [ini.getTime(), fim.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { void carregar(); }, [carregar]);
  // a mesma agenda aparece no CRM e na Gestão (e a IA também marca): ao voltar para a aba, busca de novo
  useEffect(() => {
    const f = () => { void carregar(); };
    window.addEventListener('focus', f);
    return () => window.removeEventListener('focus', f);
  }, [carregar]);
  useEffect(() => {
    void crm.from('ges_horarios').select('*').order('dia_semana').order('inicio').then(({ data }: { data: GesHorario[] | null }) => setHorarios(data ?? []));
    void carregarTiposConsulta().then(setTipos);
    void carregarPessoas().then(setPessoas);
  }, []);

  // faixa de horas mostrada: cobre os horários de atendimento e as consultas, no mínimo 8h–19h
  const [hIni, hFim] = useMemo(() => {
    let a = 8 * 60, z = 19 * 60;
    for (const h of horarios) { a = Math.min(a, minutosDe(h.inicio)); z = Math.max(z, minutosDe(h.fim)); }
    for (const k of [...(consultas ?? []), ...testes]) {
      const d = new Date(k.inicio); const m = d.getHours() * 60 + d.getMinutes();
      a = Math.min(a, m); z = Math.max(z, m + k.duracao_min);
    }
    return [Math.floor(a / 60), Math.min(24, Math.ceil(z / 60))];
  }, [horarios, consultas, testes]);
  const horas = Array.from({ length: hFim - hIni }, (_, i) => hIni + i);
  const topo = (min: number) => ((min - hIni * 60) / 60) * PX_HORA;

  const mover = (n: number) => setRef((r) => somaDias(r, modo === 'dia' ? n : 7 * n));
  const tituloBruto = modo === 'dia'
    ? ref.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })
    : `${ini.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })} a ${somaDias(fim, -1).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}`;
  const titulo = tituloBruto.charAt(0).toUpperCase() + tituloBruto.slice(1);

  const nomeTipo = (t: CrmConsulta['tipo']) => tipos.find((x) => x.codigo === t)?.nome ?? t;
  const clicarColuna = (dia: Date, e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.ges-evento')) return;
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
    const min = Math.max(0, Math.round(((y / PX_HORA) * 60) / 30) * 30) + hIni * 60;
    const d = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), Math.floor(min / 60), min % 60);
    setNova({ data: paraData(d), hora: paraHora(d) });
  };

  const apagarTestes = async (id?: string) => {
    if (!id && !await confirmar('Apagar todas as consultas de teste da IA (de todos os dias)? As consultas de verdade não mudam.')) return;
    const q = crm.from('ia_treino_consultas').delete();
    setTestes((l) => (id ? l.filter((x) => x.id !== id) : [])); setTesteAberto(null); // na hora
    const { error } = await (id ? q.eq('id', id) : q.not('id', 'is', null));
    if (error) { void avisar('Não foi possível apagar.'); void carregar(); }
  };

  const hoje = new Date();
  const total = (consultas ?? []).filter((k) => k.status !== 'cancelada').length;

  return (
    <>
      <CrmCabecalho
        titulo="Agenda" enfase="da clínica." atual="Agenda"
        sub={consultas ? `${total} ${total === 1 ? 'consulta' : 'consultas'} ${modo === 'dia' ? 'neste dia' : 'nesta semana'}` : undefined}
        acoes={(
          <>
            <button type="button" className="cx-btn vazado" onClick={() => setBloquear(true)}><Lock className="cx-ico" /> Bloquear horário</button>
            <button type="button" className="cx-btn cheio" onClick={() => {
              const d = new Date(Date.now() + 86_400_000);
              setNova({ data: paraData(d), hora: '09:00' });
            }}>Nova consulta</button>
          </>
        )}
      />

      <div className="ges-barra">
        <div className="ges-nav">
          <button type="button" className="cx-icone-btn" onClick={() => mover(-1)} aria-label="Anterior"><ChevronLeft className="cx-ico" /></button>
          <button type="button" className="cx-btn vazado" onClick={() => setRef(dia0(new Date()))}>Hoje</button>
          <button type="button" className="cx-icone-btn" onClick={() => mover(1)} aria-label="Próximo"><ChevronRight className="cx-ico" /></button>
          <b className="ges-periodo">{titulo}</b>
        </div>
        <div className="cx-abas-pilula" role="group" aria-label="Visão">
          <button type="button" aria-pressed={modo === 'dia'} className={modo === 'dia' ? 'ativo' : ''} onClick={() => setModo('dia')}>Dia</button>
          <button type="button" aria-pressed={modo === 'semana'} className={modo === 'semana' ? 'ativo' : ''} onClick={() => setModo('semana')}>Semana</button>
        </div>
      </div>

      {horarios.length === 0 && (
        <p className="cx-aviso">Os horários de atendimento ainda não foram cadastrados. {ehAdmin && <Link to="/gestao/config">{sistema === 'crm' ? 'Cadastrar na Gestão' : 'Cadastrar em Configurações'}</Link>} (a IA só oferece horários dentro deles).</p>
      )}

      {testes.length > 0 && (
        <p className="cx-aviso ges-aviso-teste">
          <span><b>{testes.length} {testes.length === 1 ? 'consulta de teste' : 'consultas de teste'}</b> do Simulador da IA {modo === 'dia' ? 'neste dia' : 'nesta semana'}. Não {testes.length === 1 ? 'é de verdade e não conta' : 'são de verdade e não contam'} nos números.</span>
          <button type="button" className="cx-btn vazado" onClick={() => void apagarTestes()}>Apagar testes</button>
        </p>
      )}

      <div className="cx-card ges-agenda" style={{ '--ges-dias': dias.length } as React.CSSProperties}>
        <div className="ges-cab">
          <span />
          {dias.map((d) => (
            <button key={d.toISOString()} type="button" className={`ges-cab-dia ${mesmoDia(d, hoje) ? 'hoje' : ''}`}
              onClick={() => { setRef(d); setModo('dia'); }} title="Ver só este dia">
              <small>{d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}</small><b>{d.getDate()}</b>
            </button>
          ))}
        </div>
        <div className="ges-grade" style={{ height: horas.length * PX_HORA }}>
          <div className="ges-horas">
            {horas.map((h) => <span key={h} style={{ top: (h - hIni) * PX_HORA }}>{doisDig(h)}:00</span>)}
          </div>
          {dias.map((d) => {
            const doDia = (consultas ?? []).filter((k) => mesmoDia(new Date(k.inicio), d));
            const abertos = horarios.filter((h) => h.dia_semana === d.getDay());
            const blq = bloqueios.filter((b) => new Date(b.inicio) < somaDias(d, 1) && new Date(b.fim) > d);
            return (
              <div key={d.toISOString()} className={`ges-col ${mesmoDia(d, hoje) ? 'hoje' : ''}`} onClick={(e) => clicarColuna(d, e)}>
                {horas.map((h) => <i key={h} className="ges-linha" style={{ top: (h - hIni) * PX_HORA }} />)}
                {abertos.map((h) => (
                  <i key={h.id} className="ges-aberto" style={{ top: topo(minutosDe(h.inicio)), height: topo(minutosDe(h.fim)) - topo(minutosDe(h.inicio)) }} />
                ))}
                {blq.map((b) => {
                  const a = Math.max(new Date(b.inicio).getTime(), d.getTime());
                  const z = Math.min(new Date(b.fim).getTime(), somaDias(d, 1).getTime());
                  const ma = (a - d.getTime()) / 60000, mz = (z - d.getTime()) / 60000;
                  const t = Math.max(0, topo(ma)), alt = Math.min(topo(mz), horas.length * PX_HORA) - t;
                  return alt > 0 ? (
                    <button key={b.id} type="button" className="ges-evento ges-bloqueio" style={{ top: t, height: alt }} onClick={() => setBloqueioAberto(b)}>
                      <b>Bloqueado</b>{b.motivo && <small>{b.motivo}</small>}
                    </button>
                  ) : null;
                })}
                {doDia.map((k) => {
                  const ini2 = new Date(k.inicio);
                  const m = ini2.getHours() * 60 + ini2.getMinutes();
                  return (
                    <button key={k.id} type="button" className={`ges-evento ges-consulta ${k.status} t-${k.tipo} ${k.duracao_min <= 60 ? 'curta' : ''}`}
                      style={{ top: topo(m), height: Math.max(26, (k.duracao_min / 60) * PX_HORA - 2) }} onClick={() => setAberta(k)}
                      title={`${horaTxt(k.inicio)} · ${[k.crm_contatos?.crianca_nome, k.crm_contatos?.nome].filter(Boolean).join(' · ') || 'Contato'}`}>
                      <b>{horaTxt(k.inicio)}</b>
                      <b className="ges-quem">{k.crm_contatos?.crianca_nome || k.crm_contatos?.nome || 'Contato'}</b>
                      {k.crm_contatos?.crianca_nome && modo === 'dia' && <small>{k.crm_contatos.nome}{k.crm_contatos.telefone ? ` · ${telefoneBonito(k.crm_contatos.telefone)}` : ''}</small>}
                      <small>{nomeTipo(k.tipo)}{k.status !== 'agendada' ? ` · ${STATUS_CONSULTA[k.status]}` : k.confirmada_em ? ' · Confirmada' : ''}{k.marcada_por === 'ia' ? ' · pela IA' : ''}</small>
                    </button>
                  );
                })}
                {testes.filter((k) => mesmoDia(new Date(k.inicio), d)).map((k) => {
                  const q = new Date(k.inicio);
                  return (
                    <button key={k.id} type="button" className={`ges-evento ges-teste ${k.duracao_min <= 60 ? 'curta' : ''}`}
                      style={{ top: topo(q.getHours() * 60 + q.getMinutes()), height: Math.max(26, (k.duracao_min / 60) * PX_HORA - 2) }}
                      onClick={() => setTesteAberto(k)} title={`${horaTxt(k.inicio)} · consulta de teste`}>
                      <b>{horaTxt(k.inicio)} <i>Teste</i></b>
                      <b className="ges-quem">{k.crianca_nome || 'Cliente de teste'}</b>
                      <small>{nomeTipo(k.tipo)}{k.confirmada_em ? ' · Confirmada' : ''}</small>
                    </button>
                  );
                })}
                {mesmoDia(d, hoje) && hoje.getHours() >= hIni && hoje.getHours() < hFim && (
                  <i className="ges-agora" style={{ top: topo(hoje.getHours() * 60 + hoje.getMinutes()) }} />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {nova && (
        <NovaConsulta inicial={nova} tipos={tipos} pessoas={pessoas} userId={user?.id ?? ''} aoFechar={() => setNova(null)}
          aoCriar={(k) => { setNova(null); setConsultas((l) => [...(l ?? []), k]); }} />
      )}
      {aberta && (
        <DetalheConsulta sistema={sistema} consulta={aberta} nomeTipo={nomeTipo} pessoas={pessoas} aoFechar={() => setAberta(null)}
          aoMudar={(k) => { setConsultas((l) => (l ?? []).map((x) => (x.id === k.id ? k : x))); setAberta(k); }}
          aoApagar={(id) => { setConsultas((l) => (l ?? []).filter((x) => x.id !== id)); setAberta(null); }} />
      )}
      {bloquear && <NovoBloqueio data={paraData(ref)} aoFechar={() => setBloquear(false)} aoCriar={(b) => { setBloquear(false); setBloqueios((l) => [...l, b]); }} />}
      {testeAberto && (
        <CrmJanela titulo={`${testeAberto.crianca_nome || 'Cliente de teste'} (teste)`} aoFechar={() => setTesteAberto(null)}>
          <dl className="ges-detalhe">
            <div><dt>Quando</dt><dd>{new Date(testeAberto.inicio).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })} às {horaTxt(testeAberto.inicio)} ({testeAberto.duracao_min} min)</dd></div>
            <div><dt>Tipo</dt><dd>{nomeTipo(testeAberto.tipo)}</dd></div>
            <div><dt>Marcada</dt><dd>Em {new Date(testeAberto.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}, pela IA no Simulador</dd></div>
            <div><dt>Confirmação</dt><dd>{testeAberto.confirmada_em ? 'Confirmada na conversa' : 'Ainda não confirmada'}</dd></div>
          </dl>
          <p className="cx-dica-esq">É um treino: não cria paciente, não entra no Dashboard e não ocupa horário para as famílias de verdade.</p>
          <div className="crm-form-acoes">
            <button type="button" className="cx-btn vazado crm-apagar" onClick={() => void apagarTestes(testeAberto.id)}>Apagar teste</button>
            {sistema === 'crm' && <Link className="cx-btn cheio" to="/crm/simulador-ia">Abrir o Simulador</Link>}
          </div>
        </CrmJanela>
      )}
      {bloqueioAberto && (
        <CrmJanela titulo="Horário bloqueado" aoFechar={() => setBloqueioAberto(null)}>
          <p>{new Date(bloqueioAberto.inicio).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} até {new Date(bloqueioAberto.fim).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</p>
          {bloqueioAberto.motivo && <p className="cx-sub">{bloqueioAberto.motivo}</p>}
          <div className="crm-form-acoes">
            <button type="button" className="cx-btn vazado crm-apagar" onClick={() => {
              const b = bloqueioAberto;
              setBloqueios((l) => l.filter((x) => x.id !== b.id)); setBloqueioAberto(null);
              void crm.from('ges_bloqueios').delete().eq('id', b.id).then(({ error }: { error: unknown }) => { if (error) void carregar(); });
            }}>Liberar horário</button>
          </div>
        </CrmJanela>
      )}
    </>
  );
};

// ------------------------------------------------------------------ nova consulta
const NovaConsulta = ({ inicial, tipos, pessoas, userId, aoFechar, aoCriar }: {
  inicial: { data: string; hora: string }; tipos: GesTipoConsulta[]; pessoas: CrmPessoa[]; userId: string;
  aoFechar: () => void; aoCriar: (k: Consulta) => void;
}) => {
  const padrao = pessoas.find((p) => p.papel === 'admin' && /sabrine/i.test(p.nome))?.user_id ?? userId;
  const ativos = tipos.filter((t) => t.ativo);
  const [f, setF] = useState({ ...inicial, tipo: (ativos[0]?.codigo ?? 'primeira') as CrmConsulta['tipo'], profissional: padrao });
  const [busca, setBusca] = useState('');
  const [achados, setAchados] = useState<ContatoMini[]>([]);
  const [contato, setContato] = useState<ContatoMini | null>(null);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => { if (!f.profissional && padrao) setF((x) => ({ ...x, profissional: padrao })); }, [padrao]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const q = busca.trim();
    if (q.length < 2 || contato) { setAchados([]); return; }
    const t = setTimeout(() => {
      const termo = q.replace(/[%,()]/g, ' ');
      void crm.from('crm_contatos').select(CONTATO)
        .or(`nome.ilike.%${termo}%,crianca_nome.ilike.%${termo}%,telefone.ilike.%${termo}%`).is('arquivado_em', null).limit(8)
        .then(({ data }: { data: ContatoMini[] | null }) => setAchados(data ?? []));
    }, 200);
    return () => clearTimeout(t);
  }, [busca, contato]);

  const tipo = tipos.find((t) => t.codigo === f.tipo);
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!contato) { setErro('Escolha o paciente.'); return; }
    setSalvando(true); setErro('');
    const { data, error } = await crm.from('crm_consultas').insert({
      contato_id: contato.id, profissional_id: f.profissional || null, tipo: f.tipo, marcada_por: 'equipe',
      inicio: new Date(`${f.data}T${f.hora}:00`).toISOString(), duracao_min: tipo?.duracao_min ?? 60,
    }).select(`*, crm_contatos(${CONTATO})`).single();
    setSalvando(false);
    if (error || !data) { setErro('Não foi possível marcar a consulta.'); return; }
    void avancarEtapaPara(contato.id, /consulta agendada/i);
    aoCriar(data as Consulta);
  };

  return (
    <CrmJanela titulo="Nova consulta" aoFechar={aoFechar}>
      <form className="cx-form" onSubmit={enviar}>
        {contato ? (
          <div className="ges-escolhido">
            <div><b>{contato.crianca_nome || contato.nome}</b><small>{contato.crianca_nome ? `${contato.nome} · ` : ''}{telefoneBonito(contato.telefone)}</small></div>
            <button type="button" className="cx-btn vazado" onClick={() => { setContato(null); setBusca(''); }}>Trocar</button>
          </div>
        ) : (
          <label className="cx-campo"><span>Paciente</span>
            <input className="cx-input" type="search" autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome da criança, do responsável ou telefone" />
            {achados.length > 0 && (
              <ul className="ges-achados">
                {achados.map((a) => (
                  <li key={a.id}><button type="button" onClick={() => setContato(a)}>
                    <b>{a.crianca_nome || a.nome}</b><small>{a.crianca_nome ? a.nome : ''}{a.crianca_nascimento ? ` · ${idadeTexto(a.crianca_nascimento)}` : ''}</small>
                  </button></li>
                ))}
              </ul>
            )}
            {busca.trim().length >= 2 && achados.length === 0 && <small className="cx-dica-esq">Ninguém com esse nome. Cadastre o contato no CRM primeiro.</small>}
          </label>
        )}
        <div className="cx-form-grade">
          <label className="cx-campo"><span>Dia</span><input className="cx-input" type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} required /></label>
          <label className="cx-campo"><span>Hora</span><input className="cx-input" type="time" step={900} value={f.hora} onChange={(e) => setF({ ...f, hora: e.target.value })} required /></label>
          <label className="cx-campo"><span>Tipo</span>
            <select className="cx-input" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as CrmConsulta['tipo'] })}>
              {ativos.map((t) => <option key={t.codigo} value={t.codigo}>{t.nome}</option>)}
            </select>
          </label>
          <label className="cx-campo"><span>Com</span>
            <select className="cx-input" value={f.profissional} onChange={(e) => setF({ ...f, profissional: e.target.value })}>
              {pessoas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nome}</option>)}
            </select>
          </label>
        </div>
        {tipo && <p className="cx-dica-esq">{tipo.duracao_min} minutos{tipo.valor != null ? ` · ${dinheiro(Number(tipo.valor))}` : ''}</p>}
        {erro && <p className="cx-erro">{erro}</p>}
        <div className="crm-form-acoes">
          <button type="button" className="cx-btn" onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="cx-btn cheio" disabled={salvando}>{salvando ? 'Marcando…' : 'Marcar consulta'}</button>
        </div>
      </form>
    </CrmJanela>
  );
};

// ------------------------------------------------------------------ detalhes da consulta
const DetalheConsulta = ({ sistema, consulta: k, nomeTipo, pessoas, aoFechar, aoMudar, aoApagar }: {
  sistema: Sistema; consulta: Consulta; nomeTipo: (t: CrmConsulta['tipo']) => string; pessoas: CrmPessoa[];
  aoFechar: () => void; aoMudar: (k: Consulta) => void; aoApagar: (id: string) => void;
}) => {
  const d = new Date(k.inicio);
  const [remarcar, setRemarcar] = useState<{ data: string; hora: string } | null>(null);
  const [erro, setErro] = useState('');
  const c = k.crm_contatos;
  // na Gestão abre a ficha do paciente; recepção (sem acesso ao prontuário) ou sem cadastro, a do contato
  const abrirContato = useAbrirFicha(); const abrirPaciente = useAbrirPaciente();
  const abrirFicha = async () => {
    const { data } = await crm.from('ges_pacientes').select('id').eq('contato_id', k.contato_id).maybeSingle();
    aoFechar(); if (data) abrirPaciente((data as { id: string }).id); else abrirContato(k.contato_id);
  };
  const quemMarcou = pessoas.find((p) => p.user_id === k.criado_por)?.nome;

  const gravar = async (patch: Partial<CrmConsulta>) => {
    setErro('');
    const antes = k;
    aoMudar({ ...k, ...patch });
    const { error } = await crm.from('crm_consultas').update(patch).eq('id', k.id);
    if (error) { aoMudar(antes); setErro('Não foi possível salvar.'); return false; }
    if (patch.status === 'realizada') void avancarEtapaPara(k.contato_id, /consulta realizada/i);
    return true;
  };

  return (
    <CrmJanela titulo={c?.crianca_nome || c?.nome || 'Consulta'} aoFechar={aoFechar}>
      <dl className="ges-detalhe">
        <div><dt>Quando</dt><dd>{d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })} às {horaTxt(k.inicio)} ({k.duracao_min} min)</dd></div>
        <div><dt>Tipo</dt><dd>{nomeTipo(k.tipo)}{k.valor != null ? ` · ${dinheiro(Number(k.valor))}` : ''}</dd></div>
        {c && <div><dt>Responsável</dt><dd>{c.nome}{c.parentesco ? ` (${c.parentesco.toLowerCase()})` : ''}{c.telefone ? ` · ${telefoneBonito(c.telefone)}` : ''}</dd></div>}
        {c?.crianca_nascimento && <div><dt>Idade</dt><dd>{idadeTexto(c.crianca_nascimento)}</dd></div>}
        {(c?.cidade || c?.modalidade) && <div><dt>Atendimento</dt><dd>{[c.modalidade === 'online' ? 'Online' : c.modalidade === 'presencial' ? 'Presencial' : null, c.cidade].filter(Boolean).join(' · ')}</dd></div>}
        {c?.objetivo && <div><dt>Objetivo</dt><dd>{OBJETIVO_ROTULO[c.objetivo]}{c.encaminhado_por ? ` · por ${c.encaminhado_por}` : ''}</dd></div>}
        {c?.triagem_resumo && <div><dt>Resumo</dt><dd>{c.triagem_resumo}</dd></div>}
        <div><dt>Com</dt><dd>{pessoas.find((p) => p.user_id === k.profissional_id)?.nome ?? '—'}</dd></div>
        <div><dt>Marcada</dt><dd>
          Em {new Date(k.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
          {k.marcada_por === 'ia' ? ', pela IA de atendimento' : quemMarcou ? `, por ${quemMarcou}` : ''}
        </dd></div>
        {k.status === 'agendada' && (
          <div><dt>Confirmação</dt><dd>
            {k.confirmada_em ? `Confirmada em ${new Date(k.confirmada_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`
              : k.confirmacao_enviada_em ? 'Mensagem da véspera enviada, aguardando resposta' : 'Ainda não confirmada'}
            {!k.confirmada_em && <> · <button type="button" className="ges-link" onClick={() => void gravar({ confirmada_em: new Date().toISOString() })}>Marcar como confirmada</button></>}
          </dd></div>
        )}
      </dl>
      <label className="cx-campo"><span>Situação</span>
        <select className="cx-input" value={k.status} onChange={(e) => void gravar({ status: e.target.value as ConsultaStatus })}>
          {Object.entries(STATUS_CONSULTA).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      {remarcar ? (
        <form className="cx-form-grade" onSubmit={async (e) => {
          e.preventDefault();
          if (await gravar({ inicio: new Date(`${remarcar.data}T${remarcar.hora}:00`).toISOString(), confirmada_em: null, confirmacao_enviada_em: null })) setRemarcar(null);
        }}>
          <label className="cx-campo"><span>Novo dia</span><input className="cx-input" type="date" value={remarcar.data} onChange={(e) => setRemarcar({ ...remarcar, data: e.target.value })} required /></label>
          <label className="cx-campo"><span>Nova hora</span><input className="cx-input" type="time" step={900} value={remarcar.hora} onChange={(e) => setRemarcar({ ...remarcar, hora: e.target.value })} required /></label>
          <div className="crm-form-acoes"><button type="button" className="cx-btn" onClick={() => setRemarcar(null)}>Cancelar</button><button type="submit" className="cx-btn cheio">Remarcar</button></div>
        </form>
      ) : null}
      {erro && <p className="cx-erro">{erro}</p>}
      <div className="crm-form-acoes ges-acoes">
        <button type="button" className="cx-btn vazado crm-apagar" onClick={async () => {
          if (!await confirmar('Apagar esta consulta da agenda?')) return;
          const { error } = await crm.from('crm_consultas').delete().eq('id', k.id);
          if (error) { setErro('Não foi possível apagar.'); return; }
          aoApagar(k.id);
        }}>Apagar</button>
        {!remarcar && <button type="button" className="cx-btn vazado" onClick={() => setRemarcar({ data: paraData(d), hora: paraHora(d) })}>Remarcar</button>}
        {sistema === 'crm' && c?.telefone && <Link className="cx-btn vazado" to={`/crm/conversas?contato=${k.contato_id}`}>Conversar</Link>}
        {sistema === 'crm'
          ? <LinkFicha className="cx-btn cheio" id={k.contato_id} onClick={aoFechar}>Abrir ficha</LinkFicha>
          : <button type="button" className="cx-btn cheio" onClick={() => void abrirFicha()}>Abrir ficha</button>}
      </div>
    </CrmJanela>
  );
};

// ------------------------------------------------------------------ bloqueio
const NovoBloqueio = ({ data, aoFechar, aoCriar }: { data: string; aoFechar: () => void; aoCriar: (b: GesBloqueio) => void }) => {
  const [f, setF] = useState({ data, de: '08:00', ate: '18:00', dataFim: data, motivo: '' });
  const [erro, setErro] = useState('');
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const inicio = new Date(`${f.data}T${f.de}:00`), fimB = new Date(`${f.dataFim}T${f.ate}:00`);
    if (fimB <= inicio) { setErro('O fim precisa ser depois do começo.'); return; }
    const { data: b, error } = await crm.from('ges_bloqueios').insert({ inicio: inicio.toISOString(), fim: fimB.toISOString(), motivo: f.motivo.trim() || null }).select('*').single();
    if (error || !b) { setErro('Não foi possível bloquear.'); return; }
    aoCriar(b as GesBloqueio);
  };
  return (
    <CrmJanela titulo="Bloquear horário" aoFechar={aoFechar}>
      <form className="cx-form" onSubmit={enviar}>
        <div className="cx-form-grade">
          <label className="cx-campo"><span>De (dia)</span><input className="cx-input" type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value, dataFim: e.target.value > f.dataFim ? e.target.value : f.dataFim })} required /></label>
          <label className="cx-campo"><span>Hora</span><input className="cx-input" type="time" step={900} value={f.de} onChange={(e) => setF({ ...f, de: e.target.value })} required /></label>
          <label className="cx-campo"><span>Até (dia)</span><input className="cx-input" type="date" value={f.dataFim} onChange={(e) => setF({ ...f, dataFim: e.target.value })} required /></label>
          <label className="cx-campo"><span>Hora</span><input className="cx-input" type="time" step={900} value={f.ate} onChange={(e) => setF({ ...f, ate: e.target.value })} required /></label>
        </div>
        <label className="cx-campo"><span>Motivo (opcional)</span><input className="cx-input" value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} maxLength={120} placeholder="Ex.: férias, congresso" /></label>
        {erro && <p className="cx-erro">{erro}</p>}
        <div className="crm-form-acoes">
          <button type="button" className="cx-btn" onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="cx-btn cheio">Bloquear</button>
        </div>
      </form>
    </CrmJanela>
  );
};

export default GesAgenda;
