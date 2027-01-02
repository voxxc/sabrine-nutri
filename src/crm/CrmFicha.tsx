// CRM · ficha lateral do contato, no modelo do ContactDrawer do CRM Solvenza: desliza da direita por cima da tela,
// com iniciais, etapa e origem, atalhos, abas (Formulário, Notas, Histórico, Ligações…) e "Excluir ficha" no rodapé.
// A página inteira continua em /crm/contatos/:id (botão de expandir).
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Archive, Baby, CalendarCheck, ChevronDown, ClipboardList, Columns3, Download, FileText, Mail, MapPin, Maximize2, Megaphone, MessageCircle,
  Paperclip, Pencil, Phone, Trash2, UserPlus, UserRound, X,
} from 'lucide-react';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { CorEtapa, CrmJanela } from './CrmUi';
import { CrmListaTarefas, CrmNovaTarefa } from './CrmTarefas';
import { CrmConsultasContato } from './CrmConsultasContato';
import { CrmTriagem } from './CrmTriagem';
import { avisarContato } from './fichaLink';
import { OFF_TRAFEGO, origemDe,
  carregarConfig, carregarPessoas, chamarFuncao, crm, dataHora, dinheiro, EVENTO_ROTULO, EVENTOS_MANUAIS, idadeTexto, numeroOuNulo, telefoneBonito, telefoneCanonico,
  type CrmContato, type CrmEtapa, type CrmEvento, type CrmFunil, type CrmOrigem, type CrmPessoa, type CrmTarefa, type CrmTipoEvento, type MetaLead,
} from './crmClient';
import './ficha.css';
import { confirmar } from '@/lib/dialogo';

type Doc = { id: string; nome: string; caminho: string; tamanho: number | null; enviado_por: string | null; created_at: string };
type Aba = 'form' | 'notas' | 'historico' | 'ligacoes' | 'docs' | 'negocio' | 'consultas' | 'tarefas' | 'triagem';
type Menu = 'origem' | 'resp' | 'funil' | null;
const BUCKET = 'crm-documentos';
const iniciais = (n: string) => n.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '·';
const tamanhoTxt = (b: number | null) => (b == null ? '' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`);
const valorTxt = (v: number | null) => (v == null ? '' : String(v).replace('.', ','));

const Registrar = ({ rotulo, dica, aoSalvar }: { rotulo: string; dica: string; aoSalvar: (t: string) => Promise<boolean> }) => {
  const [t, setT] = useState('');
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const x = t.trim(); if (!x) return;
    setT('');
    if (!(await aoSalvar(x))) setT(x);
  };
  return (
    <form className="fc-registrar" onSubmit={(e) => void enviar(e)}>
      <textarea className="cx-input cx-textarea" rows={3} value={t} onChange={(e) => setT(e.target.value)} placeholder={dica} aria-label={dica} maxLength={4000} />
      <button type="submit" className="cx-btn cheio" disabled={!t.trim()}>{rotulo}</button>
    </form>
  );
};

const Dado = ({ rot, children }: { rot: string; children: ReactNode }) => <div><dt>{rot}</dt><dd>{children || '—'}</dd></div>;

/** Prévia oficial do anúncio de onde o lead veio. */
const AnuncioDoLead = ({ lead, aoFechar }: { lead: MetaLead; aoFechar: () => void }) => {
  const [src, setSrc] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!lead.conexao_id || !lead.ad_id) { setSrc(null); return; }
    void chamarFuncao<{ src: string | null }>('meta-ads', { action: 'previa', conexao_id: lead.conexao_id, ad_id: lead.ad_id }).then((r) => setSrc(r.data?.src ?? null));
  }, [lead]);
  return (
    <CrmJanela titulo={lead.ad_nome ?? 'Anúncio'} aoFechar={aoFechar}>
      <p className="fc-sutil">{lead.campanha_nome ? `Campanha: ${lead.campanha_nome}` : 'Anúncio da Meta'}{lead.form_nome ? ` · Formulário: ${lead.form_nome}` : ''}</p>
      {src === undefined ? <p className="fc-vazio">Abrindo o anúncio…</p>
        : src ? <iframe className="fc-anuncio" src={src} title="Prévia do anúncio" sandbox="allow-scripts allow-same-origin allow-popups" />
          : <p className="fc-vazio">A Meta não liberou a prévia deste anúncio.</p>}
    </CrmJanela>
  );
};

export const CrmFicha = ({ id, aoFechar }: { id: string; aoFechar: () => void }) => {
  const { user, ehAdmin } = useNpAuth();
  const nav = useNavigate();
  const painel = useRef<HTMLDivElement>(null);
  const [saindo, setSaindo] = useState(false);
  const [c, setC] = useState<CrmContato | null | undefined>(undefined);
  const [funis, setFunis] = useState<CrmFunil[]>([]);
  const [etapas, setEtapas] = useState<CrmEtapa[]>([]);
  const [origens, setOrigens] = useState<CrmOrigem[]>([]);
  const [pessoas, setPessoas] = useState<CrmPessoa[]>([]);
  const [eventos, setEventos] = useState<CrmEvento[]>([]);
  const [tarefas, setTarefas] = useState<CrmTarefa[]>([]);
  const [leads, setLeads] = useState<MetaLead[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [aba, setAba] = useState<Aba | null>(null);
  const [menu, setMenu] = useState<Menu>(null);
  const [editando, setEditando] = useState(false);
  const [f, setF] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [anuncio, setAnuncio] = useState(false);
  const [agendar, setAgendar] = useState(0);
  const [enviando, setEnviando] = useState(false);

  const fechar = useCallback(() => { setSaindo(true); setTimeout(aoFechar, 190); }, [aoFechar]);

  const recarregarEventos = useCallback(async () => {
    const { data } = await crm.from('crm_eventos').select('*').eq('contato_id', id).order('created_at', { ascending: false }).limit(200);
    setEventos((data ?? []) as CrmEvento[]);
  }, [id]);

  useEffect(() => {
    let vivo = true;
    setC(undefined); setAba(null); setEditando(false); setMenu(null); setMsg(null);
    setEventos([]); setTarefas([]); setLeads([]); setDocs([]);
    void Promise.all([
      crm.from('crm_contatos').select('*').eq('id', id).maybeSingle(), carregarConfig(), carregarPessoas(),
      crm.from('meta_leads').select('*').eq('contato_id', id).order('created_at', { ascending: false }),
    ]).then(([r, cfg, p, l]) => {
      if (!vivo) return;
      setC((r.data ?? null) as CrmContato | null);
      setFunis(cfg.funis); setEtapas(cfg.etapas); setOrigens(cfg.origens); setPessoas(p);
      const ls = (l.data ?? []) as MetaLead[];
      setLeads(ls); setAba((a) => a ?? (ls.length ? 'form' : 'notas'));
    });
    void crm.from('crm_eventos').select('*').eq('contato_id', id).order('created_at', { ascending: false }).limit(200)
      .then(({ data }: { data: CrmEvento[] | null }) => { if (vivo) setEventos(data ?? []); });
    void crm.from('crm_tarefas').select('*').eq('contato_id', id).order('concluida_em', { nullsFirst: true }).order('prazo', { nullsFirst: false })
      .then(({ data }: { data: CrmTarefa[] | null }) => { if (vivo) setTarefas(data ?? []); });
    void crm.from('crm_documentos').select('*').eq('contato_id', id).order('created_at', { ascending: false })
      .then(({ data }: { data: Doc[] | null }) => { if (vivo) setDocs(data ?? []); });
    return () => { vivo = false; };
  }, [id]);

  // Esc fecha (menu aberto primeiro; janela por cima cuida do próprio Esc); foco vai para o painel e a tela de trás não rola
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.cx-janela-fundo')) return;
      if (menu) setMenu(null); else fechar();
    };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [fechar, menu]);
  useEffect(() => {
    const antes = document.body.style.overflow; const foco = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    painel.current?.focus();
    return () => { document.body.style.overflow = antes; foco?.focus?.(); };
  }, []);

  const pessoaNome = useMemo(() => Object.fromEntries(pessoas.map((p) => [p.user_id, p.nome])), [pessoas]);

  const receber = (novo: CrmContato) => { setC(novo); avisarContato({ id: novo.id, contato: novo }); };
  const mudar = async (patch: Partial<CrmContato>, ok?: string) => {
    if (!c) return false;
    const antes = c;
    receber({ ...c, ...patch }); setMsg(null); // na hora
    const { data, error } = await crm.from('crm_contatos').update(patch).eq('id', c.id).select('*').single();
    if (error || !data) { receber(antes); setMsg({ ok: false, t: 'Não foi possível salvar. Tente de novo.' }); return false; }
    receber(data as CrmContato); void recarregarEventos();
    if (ok) setMsg({ ok: true, t: ok });
    return true;
  };
  const moverPara = async (e: CrmEtapa) => {
    setMenu(null);
    if (!c || e.id === c.etapa_id) return;
    const { data } = await crm.from('crm_contatos').select('posicao').eq('etapa_id', e.id).order('posicao', { ascending: false }).limit(1);
    const ult = ((data ?? [])[0] as { posicao: number } | undefined)?.posicao ?? 0;
    await mudar({ funil_id: e.funil_id, etapa_id: e.id, posicao: ult + 1000, etapa_desde: new Date().toISOString() }, `Movido para ${e.nome}.`);
  };
  const recarregarContato = async () => {
    const { data } = await crm.from('crm_contatos').select('*').eq('id', id).maybeSingle();
    if (data) receber(data as CrmContato);
    void recarregarEventos();
  };
  const registrar = async (tipo: CrmTipoEvento, texto: string) => {
    const prov: CrmEvento = { id: `tmp-${Date.now()}`, contato_id: id, tipo, texto, autor_id: user?.id ?? null, created_at: new Date().toISOString() };
    setEventos((l) => [prov, ...l]); setMsg(null);
    const { error } = await crm.from('crm_eventos').insert({ contato_id: id, tipo, texto, autor_id: user?.id });
    if (error) { setEventos((l) => l.filter((x) => x.id !== prov.id)); setMsg({ ok: false, t: 'Não foi possível registrar. Tente de novo.' }); return false; }
    void recarregarEventos();
    return true;
  };
  const apagarEvento = async (ev: CrmEvento) => {
    if (!await confirmar('Apagar este registro?')) return;
    setEventos((l) => l.filter((x) => x.id !== ev.id));
    const { error } = await crm.from('crm_eventos').delete().eq('id', ev.id);
    if (error) void recarregarEventos();
  };

  const enviarDocs = async (arquivos: FileList | null) => {
    if (!arquivos?.length) return;
    setEnviando(true); setMsg(null);
    for (const a of Array.from(arquivos)) {
      if (a.size > 25 * 1024 * 1024) { setMsg({ ok: false, t: `${a.name}: o limite é 25 MB.` }); continue; }
      const ext = (/\.([a-z0-9]{1,8})$/i.exec(a.name)?.[1] ?? 'bin').toLowerCase();
      const caminho = `${id}/${crypto.randomUUID()}.${ext}`;
      const up = await crm.storage.from(BUCKET).upload(caminho, a, { contentType: a.type || 'application/octet-stream' });
      if (up.error) { setMsg({ ok: false, t: `Não foi possível enviar ${a.name}.` }); continue; }
      const { data, error } = await crm.from('crm_documentos').insert({ contato_id: id, nome: a.name.slice(0, 200), caminho, tamanho: a.size, mime: a.type || null, enviado_por: user?.id }).select('*').single();
      if (error || !data) { await crm.storage.from(BUCKET).remove([caminho]); setMsg({ ok: false, t: `Não foi possível salvar ${a.name}.` }); continue; }
      setDocs((l) => [data as Doc, ...l]);
    }
    setEnviando(false);
  };
  const baixarDoc = async (d: Doc) => {
    const { data } = await crm.storage.from(BUCKET).createSignedUrl(d.caminho, 120, { download: d.nome });
    if (data?.signedUrl) window.location.href = data.signedUrl; else setMsg({ ok: false, t: 'Não foi possível abrir o documento.' });
  };
  const apagarDoc = async (d: Doc) => {
    if (!await confirmar(`Apagar "${d.nome}"?`)) return;
    setDocs((l) => l.filter((x) => x.id !== d.id));
    const { error } = await crm.from('crm_documentos').delete().eq('id', d.id);
    if (error) { setDocs((l) => [d, ...l]); setMsg({ ok: false, t: 'Não foi possível apagar o documento.' }); return; }
    await crm.storage.from(BUCKET).remove([d.caminho]);
  };

  const virarPaciente = async () => {
    if (!c) return;
    if (!c.crianca_nome?.trim()) { setMsg({ ok: false, t: 'Preencha o nome da criança antes (lápis, no topo).' }); return; }
    if (!await confirmar(`Cadastrar ${c.crianca_nome} como paciente no NeuroPaladar?`)) return;
    const { data, error } = await crm.rpc('crm_virar_paciente', { _contato: c.id });
    if (error || !data) { setMsg({ ok: false, t: 'Não foi possível cadastrar a criança.' }); return; }
    receber({ ...c, paciente_id: data as string }); void recarregarEventos();
    setMsg({ ok: true, t: 'Criança cadastrada no NeuroPaladar.' });
  };
  const arquivar = async () => {
    if (!c) return;
    const arq = !c.arquivado_em;
    if (arq && !await confirmar('Arquivar esta ficha? Ela sai do funil, mas continua em Contatos.')) return;
    await mudar({ arquivado_em: arq ? new Date().toISOString() : null }, arq ? 'Ficha arquivada.' : 'De volta ao funil.');
  };
  const excluir = async () => {
    if (!c || !await confirmar(`Excluir a ficha de ${c.nome} de vez? Histórico, tarefas, consultas e documentos também somem. Não dá para desfazer.`)) return;
    const { error } = await crm.from('crm_contatos').delete().eq('id', c.id);
    if (error) { setMsg({ ok: false, t: 'Não foi possível excluir.' }); return; }
    if (docs.length) await crm.storage.from(BUCKET).remove(docs.map((d) => d.caminho));
    avisarContato({ id: c.id, contato: null });
    fechar();
  };

  const abrirEdicao = () => {
    if (!c) return;
    setF({ nome: c.nome, telefone: c.telefone ?? '', email: c.email ?? '', cidade: c.cidade ?? '', crianca_nome: c.crianca_nome ?? '', crianca_nascimento: c.crianca_nascimento ?? '', origem_id: c.origem_id ?? '', indicado_por: c.indicado_por ?? '', queixa: c.queixa ?? '', observacoes: c.observacoes ?? '' });
    setEditando((v) => !v);
  };
  const campo = (k: string) => ({ value: f[k] ?? '', onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value })) });
  const salvarEdicao = async (e: FormEvent) => {
    e.preventDefault();
    if ((f.nome ?? '').trim().length < 2) { setMsg({ ok: false, t: 'O nome é obrigatório.' }); return; }
    const t = (k: string) => (f[k] ?? '').trim() || null;
    if (await mudar({
      nome: f.nome.trim(), telefone: t('telefone'), email: t('email')?.toLowerCase() ?? null, cidade: t('cidade'), crianca_nome: t('crianca_nome'),
      crianca_nascimento: t('crianca_nascimento'), origem_id: t('origem_id'), indicado_por: t('indicado_por'), queixa: t('queixa'), observacoes: t('observacoes'),
    }, 'Dados salvos.')) setEditando(false);
  };

  const etapa = etapas.find((e) => e.id === c?.etapa_id);
  const origem = c ? origemDe(c, origens) : null;
  const trocarOrigem = async (o: { id: string; nome: string }) => {
    setMenu(null);
    if (!c || o.id === origem?.id) return;
    // indicação precisa dizer quem indicou: abre a edição já com a origem escolhida
    if (/^indica/i.test(o.nome) && !c.indicado_por?.trim()) { if (!editando) abrirEdicao(); setF((x) => ({ ...x, origem_id: o.id })); setMsg({ ok: true, t: 'Preencha "Indicado por" e salve.' }); return; }
    if (!await confirmar(`Trocar a origem de ${origem?.nome} para ${o.nome}? Isso muda em qual origem este lead conta no Dashboard.`)) return;
    void mudar(o.id === 'off' ? { origem_id: null, indicado_por: null } : { origem_id: o.id }, `Origem alterada para ${o.nome}.`);
  };
  const lead = leads[0];
  const notas = eventos.filter((e) => e.tipo === 'nota');
  const ligacoes = eventos.filter((e) => e.tipo === 'ligacao');
  const pendentes = tarefas.filter((t) => !t.concluida_em).length;
  const abas: [Aba, string, number?][] = [
    ...(leads.length ? [['form', 'Formulário'] as [Aba, string]] : []),
    ['notas', 'Notas'], ['historico', 'Histórico'], ['ligacoes', 'Ligações'], ['docs', 'Documentos'], ['negocio', 'Negócio'],
    ['consultas', 'Consultas'], ['tarefas', 'Tarefas', pendentes], ['triagem', 'Triagem'],
  ];

  const listaEventos = (l: CrmEvento[], vazio: string, comTipo: boolean) => (l.length === 0 ? <p className="fc-vazio">{vazio}</p> : (
    <ol className={comTipo ? 'crm-linha' : 'fc-notas'}>
      {l.map((ev) => (
        <li key={ev.id} className={`crm-ev ${ev.tipo}`}>
          <div className="crm-ev-cab">
            {comTipo && <span className="crm-ev-tipo">{EVENTO_ROTULO[ev.tipo]}</span>}
            {ev.autor_id && <span className="crm-ev-autor">{pessoaNome[ev.autor_id] ?? ''}</span>}
            <time dateTime={ev.created_at}>{dataHora(ev.created_at)}</time>
            {EVENTOS_MANUAIS.includes(ev.tipo) && (ev.autor_id === user?.id || ehAdmin) && !ev.id.startsWith('tmp-') && <button type="button" className="crm-ev-x" onClick={() => void apagarEvento(ev)} aria-label="Apagar registro">×</button>}
          </div>
          {ev.texto && <p>{ev.texto}</p>}
        </li>
      ))}
    </ol>
  ));

  return (
    <div className={`fc-fundo${saindo ? ' saindo' : ''}`} onMouseDown={(e) => { if (e.target === e.currentTarget) fechar(); }}>
      <div className="fc-painel" role="dialog" aria-modal="true" aria-label={c ? `Ficha de ${c.nome}` : 'Ficha do contato'} tabIndex={-1} ref={painel}
        onMouseDown={(e) => { if (menu && !(e.target as HTMLElement).closest('.fc-menu-raiz')) setMenu(null); }}>
        <button type="button" className="fc-x" onClick={fechar} aria-label="Fechar ficha"><X /></button>
        {c === undefined ? <p className="fc-vazio">Carregando…</p> : c === null ? <p className="fc-vazio">Esta ficha não existe mais.</p> : (
          <>
            <div className="fc-rolagem">
              <header className="fc-cab">
                <span className="fc-avatar" aria-hidden="true">{iniciais(c.nome)}</span>
                <div className="fc-quem">
                  <h2>{c.nome}</h2>
                  <div className="fc-selos">
                    {etapa && <span className="fc-etapa"><CorEtapa cor={etapa.cor} />{etapa.nome}</span>}
                    {lead ? <button type="button" className="fc-selo" onClick={() => setAnuncio(true)} title="Ver o anúncio de onde o lead veio"><Megaphone /> META</button>
                      : origem && <span className="fc-menu-raiz"><button type="button" className="fc-selo" onClick={() => setMenu(menu === 'origem' ? null : 'origem')} aria-expanded={menu === 'origem'} title="Clique para alterar a origem">{origem.nome}</button>
                        {menu === 'origem' && <div className="fc-menu esq"><p>Origem do lead</p>{[...origens.filter((o) => o.ativo || o.id === origem.id), { id: 'off', nome: OFF_TRAFEGO }].map((o) => <button key={o.id} type="button" className={o.id === origem.id ? 'ativo' : ''} onClick={() => trocarOrigem(o)}>{o.nome}</button>)}</div>}</span>}
                    {c.paciente_id && <Link className="fc-selo" to={`/app/pacientes/${c.paciente_id}`}>Paciente</Link>}
                    {c.arquivado_em && <span className="fc-selo">Arquivado</span>}
                  </div>
                </div>
                <div className="fc-cab-acoes">
                  <div className="fc-menu-raiz">
                    <button type="button" className="fc-ico redondo" onClick={() => setMenu(menu === 'resp' ? null : 'resp')} aria-expanded={menu === 'resp'} aria-label="Responsável" title={c.responsavel_id ? `Responsável: ${pessoaNome[c.responsavel_id] ?? ''}` : 'Escolher responsável'}>
                      {c.responsavel_id ? <b>{iniciais(pessoaNome[c.responsavel_id] ?? '')}</b> : <UserPlus />}
                    </button>
                    {menu === 'resp' && (
                      <div className="fc-menu">
                        <p>Responsável</p>
                        {[{ user_id: '', nome: 'Ninguém' }, ...pessoas].map((p) => <button key={p.user_id} type="button" className={(c.responsavel_id ?? '') === p.user_id ? 'ativo' : ''} onClick={() => { setMenu(null); void mudar({ responsavel_id: p.user_id || null }, 'Responsável alterado.'); }}>{p.nome}</button>)}
                      </div>
                    )}
                  </div>
                  <button type="button" className="fc-ico" onClick={abrirEdicao} aria-pressed={editando} aria-label="Editar dados" title="Editar dados"><Pencil /></button>
                  <Link className="fc-ico" to={`/crm/contatos/${c.id}`} aria-label="Abrir em página inteira" title="Abrir em página inteira"><Maximize2 /></Link>
                </div>
              </header>

              <section className="fc-dados">
                {editando ? (
                  <form className="fc-form" onSubmit={(e) => void salvarEdicao(e)}>
                    <label className="cx-campo"><span>Nome</span><input className="cx-input" {...campo('nome')} maxLength={120} /></label>
                    <label className="cx-campo"><span>WhatsApp / telefone</span><input className="cx-input" {...campo('telefone')} inputMode="tel" /></label>
                    <label className="cx-campo"><span>E-mail</span><input className="cx-input" type="email" {...campo('email')} /></label>
                    <label className="cx-campo"><span>Cidade</span><input className="cx-input" {...campo('cidade')} maxLength={80} /></label>
                    <label className="cx-campo"><span>Nome da criança</span><input className="cx-input" {...campo('crianca_nome')} maxLength={120} /></label>
                    <label className="cx-campo"><span>Nascimento da criança</span><input className="cx-input" type="date" {...campo('crianca_nascimento')} /></label>
                    <label className="cx-campo"><span>Origem</span>
                      <select className="cx-input" {...campo('origem_id')} disabled={leads.length > 0} title={leads.length > 0 ? 'Veio de formulário da Meta: a origem não muda' : undefined}><option value="">{(f.indicado_por ?? '').trim() ? 'Indicação' : OFF_TRAFEGO}</option>{origens.filter((o) => o.ativo || o.id === c.origem_id).map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</select>
                    </label>
                    <label className="cx-campo"><span>Indicado por</span><input className="cx-input" {...campo('indicado_por')} maxLength={120} /></label>
                    <label className="cx-campo inteiro"><span>Queixa / motivo do contato</span><textarea className="cx-input cx-textarea" rows={2} {...campo('queixa')} maxLength={2000} /></label>
                    <label className="cx-campo inteiro"><span>Observações</span><textarea className="cx-input cx-textarea" rows={2} {...campo('observacoes')} maxLength={4000} /></label>
                    <div className="fc-form-acoes inteiro"><button type="button" className="cx-btn" onClick={() => setEditando(false)}>Cancelar</button><button type="submit" className="cx-btn cheio">Salvar</button></div>
                  </form>
                ) : (
                  <ul>
                    {c.telefone && <li><Phone />{telefoneBonito(c.telefone)}</li>}
                    {c.email && <li><Mail /><a href={`mailto:${c.email}`}>{c.email}</a></li>}
                    {c.cidade && <li><MapPin />{c.cidade}</li>}
                    {c.crianca_nome && <li><Baby />{c.crianca_nome}{c.crianca_nascimento ? ` · ${idadeTexto(c.crianca_nascimento)}` : ''}</li>}
                    {c.queixa && <li><ClipboardList /><span>{c.queixa}</span></li>}
                    {c.observacoes && <li><FileText /><span>{c.observacoes}</span></li>}
                    <li><span className="fc-sutil">Criado em</span> {new Date(c.created_at).toLocaleDateString('pt-BR')}{c.indicado_por ? <span className="fc-sutil">· indicado por {c.indicado_por}</span> : null}</li>
                  </ul>
                )}
              </section>

              <div className="fc-atalhos">
                {lead && <button type="button" onClick={() => setAnuncio(true)}><Megaphone /> Meta</button>}
                <button type="button" onClick={() => { setAba('consultas'); setAgendar((n) => n + 1); }}><CalendarCheck /> Consulta</button>
                {c.telefone && <a href={`tel:+${telefoneCanonico(c.telefone)}`} onClick={() => setAba('ligacoes')}><Phone /> Ligação</a>}
                <div className="fc-menu-raiz">
                  <button type="button" onClick={() => setMenu(menu === 'funil' ? null : 'funil')} aria-expanded={menu === 'funil'}><Columns3 /> Funil <ChevronDown /></button>
                  {menu === 'funil' && (
                    <div className="fc-menu">
                      {funis.filter((x) => !x.arquivado || x.id === c.funil_id).map((x) => (
                        <div key={x.id}><p>{x.nome}</p>
                          {etapas.filter((e) => e.funil_id === x.id).sort((a, b) => a.ordem - b.ordem).map((e) => <button key={e.id} type="button" className={e.id === c.etapa_id ? 'ativo' : ''} onClick={() => void moverPara(e)}><CorEtapa cor={e.cor} />{e.nome}</button>)}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                {c.telefone && <button type="button" onClick={() => nav(`/crm/conversas?contato=${c.id}`)}><MessageCircle /> WhatsApp</button>}
              </div>

              {msg && <p className={msg.ok ? 'fc-ok' : 'cx-erro fc-msg'} role={msg.ok ? 'status' : 'alert'}>{msg.t}</p>}

              <div className="fc-corpo">
                <div className="fc-abas" role="tablist" aria-label="Seções da ficha">
                  {abas.map(([k, rot, n]) => <button key={k} type="button" role="tab" aria-selected={aba === k} onClick={() => setAba(k)}>{rot}{n ? <em>{n}</em> : null}</button>)}
                </div>

                {aba === 'form' && leads.map((l) => (
                  <div key={l.id} className="fc-pilha">
                    <p className="fc-origem"><span>Meta · Lead Ads</span>{l.form_nome && <code>{l.form_nome}</code>}</p>
                    <section className="fc-cartao">
                      <h3><UserRound /> Informações de contato</h3>
                      <dl className="fc-grade"><Dado rot="Nome">{l.nome}</Dado><Dado rot="Telefone">{telefoneBonito(l.telefone)}</Dado><Dado rot="E-mail">{l.email}</Dado><Dado rot="Cidade">{c.cidade}</Dado></dl>
                    </section>
                    <section className="fc-cartao">
                      <h3><ClipboardList /> Respostas do formulário</h3>
                      <p className="fc-sutil">Enviado em {new Date(l.criado_em_meta ?? l.created_at).toLocaleString('pt-BR')}{l.campanha_nome ? ` · ${l.campanha_nome}` : ''}</p>
                      <dl>{l.respostas.map((r, i) => <Dado key={i} rot={r.campo}>{r.valor}</Dado>)}</dl>
                    </section>
                  </div>
                ))}
                {aba === 'notas' && <div className="fc-pilha"><Registrar rotulo="Salvar nota" dica="Escreva uma nota sobre esta família…" aoSalvar={(t) => registrar('nota', t)} />{listaEventos(notas, 'Nenhuma nota ainda.', false)}</div>}
                {aba === 'historico' && listaEventos(eventos, 'Nada no histórico ainda.', true)}
                {aba === 'ligacoes' && <div className="fc-pilha"><Registrar rotulo="Registrar ligação" dica="Como foi a ligação?" aoSalvar={(t) => registrar('ligacao', t)} />{listaEventos(ligacoes, 'Nenhuma ligação registrada.', false)}</div>}
                {aba === 'docs' && (
                  <div className="fc-pilha">
                    <label className={`fc-enviar${enviando ? ' ocupado' : ''}`}><Paperclip /> {enviando ? 'Enviando…' : 'Enviar documento (até 25 MB)'}<input type="file" multiple disabled={enviando} onChange={(e) => { const el = e.target; void enviarDocs(el.files).then(() => { el.value = ''; }); }} /></label>
                    {docs.length === 0 ? <p className="fc-vazio">Nenhum documento ainda.</p> : (
                      <ul className="fc-docs">{docs.map((d) => (
                        <li key={d.id}><FileText /><span><b>{d.nome}</b><small>{[tamanhoTxt(d.tamanho), dataHora(d.created_at), d.enviado_por ? pessoaNome[d.enviado_por] : ''].filter(Boolean).join(' · ')}</small></span>
                          <button type="button" className="fc-ico" onClick={() => void baixarDoc(d)} aria-label={`Baixar ${d.nome}`}><Download /></button>
                          {(ehAdmin || d.enviado_por === user?.id) && <button type="button" className="fc-ico" onClick={() => void apagarDoc(d)} aria-label={`Apagar ${d.nome}`}><Trash2 /></button>}
                        </li>
                      ))}</ul>
                    )}
                  </div>
                )}
                {aba === 'negocio' && <Negocio key={`${c.id}-${c.updated_at}`} c={c} etapa={etapa} mudar={mudar} aoVirarPaciente={() => void virarPaciente()} />}
                {aba === 'consultas' && <div className="fc-embutido"><CrmConsultasContato key={agendar} iniciarAgendando={agendar > 0} contatoId={c.id} funilId={c.funil_id} etapaId={c.etapa_id} etapas={etapas} pessoas={pessoas} aoMudarEtapa={() => void recarregarContato()} /></div>}
                {aba === 'tarefas' && <div className="fc-pilha"><CrmNovaTarefa contatoId={c.id} pessoas={pessoas} aoCriar={(t) => setTarefas((l) => [t, ...l])} /><CrmListaTarefas tarefas={tarefas} pessoaNome={pessoaNome} aoMudar={setTarefas} semContato /></div>}
                {aba === 'triagem' && <div className="fc-embutido"><CrmTriagem contato={c} salvar={mudar} /></div>}
              </div>
            </div>
            <footer className="fc-pe">
              {ehAdmin && <button type="button" className="perigo" onClick={() => void excluir()}><Trash2 /> Excluir ficha</button>}
              <button type="button" onClick={() => void arquivar()}><Archive /> {c.arquivado_em ? 'Voltar ao funil' : 'Arquivar'}</button>
            </footer>
          </>
        )}
      </div>
      {anuncio && lead && <AnuncioDoLead lead={lead} aoFechar={() => setAnuncio(false)} />}
    </div>
  );
};

const Negocio = ({ c, etapa, mudar, aoVirarPaciente }: { c: CrmContato; etapa?: CrmEtapa; mudar: (p: Partial<CrmContato>, ok?: string) => Promise<boolean>; aoVirarPaciente: () => void }) => {
  const [prev, setPrev] = useState(valorTxt(c.valor_previsto));
  const [fech, setFech] = useState(valorTxt(c.valor_fechado));
  const [motivo, setMotivo] = useState(c.motivo_perda ?? '');
  return (
    <form className="fc-pilha" onSubmit={(e) => { e.preventDefault(); void mudar({ valor_previsto: numeroOuNulo(prev), valor_fechado: numeroOuNulo(fech), motivo_perda: motivo.trim() || null }, 'Negócio salvo.'); }}>
      <div className="fc-form">
        <label className="cx-campo"><span>Valor previsto (R$)</span><input className="cx-input" value={prev} onChange={(e) => setPrev(e.target.value)} inputMode="decimal" /></label>
        <label className="cx-campo"><span>Valor fechado (R$)</span><input className="cx-input" value={fech} onChange={(e) => setFech(e.target.value)} inputMode="decimal" /></label>
        {etapa?.tipo === 'perdido' && <label className="cx-campo inteiro"><span>Por que não seguiu</span><input className="cx-input" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} placeholder="Ex.: preço, distância, sem resposta" /></label>}
      </div>
      {c.fechado_em && <p className="fc-sutil">Fechou em {dataHora(c.fechado_em)}{c.valor_fechado ? ` · ${dinheiro(c.valor_fechado)}` : ''}</p>}
      <div className="fc-form-acoes">
        {c.paciente_id ? <Link className="cx-btn" to={`/app/pacientes/${c.paciente_id}`}>Abrir paciente no NeuroPaladar</Link> : <button type="button" className="cx-btn" onClick={aoVirarPaciente}>Virar paciente no NeuroPaladar</button>}
        <button type="submit" className="cx-btn cheio">Salvar</button>
      </div>
    </form>
  );
};

export default CrmFicha;
