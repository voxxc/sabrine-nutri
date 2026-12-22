// CRM · Conversas (WhatsApp por QR code, API oficial da Meta e Instagram), no visual PADRÃO do inbox do CRM Solvenza,
// adaptado à clínica: lista | conversa | controle da conversa (fixo em telas largas, gaveta nas menores).
//  * Entrada (sem responsável) / Abertas / Transferidos / Resolvidas; Minhas | Todas; filtro de agente (administração)
//  * responder ou "Assumir" tira da Entrada; transferir (com histórico); resolver/reabrir; etiquetas
//  * Agente IA por conversa; autoria das mensagens (IA / Nome · CRM / Celular)
//  * painel: ficha, Agenda (consultas do contato), registros, notas e tarefas do contato
// Sem tempo real no servidor: a lista se atualiza a cada 8 s e a conversa aberta a cada 4 s.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle, ArrowDown, Bot, CalendarDays, Check, CheckCheck, ChevronDown, ChevronLeft, CircleCheck, Clock, KeyRound,
  ListTodo, Lock, MessageCircle, MessageCirclePlus, NotebookPen, PanelRight, Phone, Search, SendHorizontal, Smartphone,
  Smile, Tag, UserCircle2, UserRound, X,
} from 'lucide-react';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { carregarMinhasCaixas } from './waPessoa';
import {
  carregarConfig, carregarPessoas, chamarFuncao, crm, telefoneBonito,
  type CrmContato, type CrmPessoa, type WaCanal, type WaConversa, type WaMensagem,
} from './crmClient';

const SELECT_CONV = '*, contato:crm_contatos(id, nome, crianca_nome)';
const JANELA_MS = 24 * 60 * 60 * 1000;
const EMOJIS = '😀 😃 😄 😁 😊 🙂 😉 😍 🥰 😘 😅 😂 🤗 🤔 😌 😴 😢 😭 😮 😱 🙏 👏 👍 👎 👌 ✌️ 🤞 💪 👋 🤝 ❤️ 💚 💛 💙 💜 🧡 ✨ 🌟 🎉 🎈 🍎 🍌 🍓 🥕 🥦 🍚 🥛 🧃 🍽️ ✅ ❌ ⚠️ 📅 ⏰ 📍 📞 💬 👶 👧 👦 👩 👨'.split(' ');

type Filtro = 'whatsapp' | 'meta' | 'instagram';
const TIPOS: Record<Filtro, string[]> = { whatsapp: ['evolution', 'meta'], meta: ['meta'], instagram: ['instagram'] };
const TITULOS: Record<Filtro, string> = { whatsapp: 'Conversas', meta: 'WhatsApp Meta', instagram: 'Instagram' };
const LINK_CONFIG: Record<Filtro, [string, string]> = {
  whatsapp: ['/crm/config/equipe', 'Configurações › Equipe › WhatsApp'],
  meta: ['/crm/whatsapp-meta/config', 'WhatsApp Meta › Configurações'],
  instagram: ['/crm/instagram/config', 'Instagram Chat › Configurações'],
};
const PAPEL: Record<string, string> = { admin: 'administração', profissional: 'nutricionista', atendente: 'atendente' };
type Aba = 'entrada' | 'abertas' | 'transferidos' | 'resolvidas';
type Transf = { id: string; conversa_id: string; de_id: string | null; para_id: string | null; nome: string | null; created_at: string };

// ------------------------------------------------------------------ utilidades
const horaLista = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso); const hoje = new Date(); const ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
  if (d.toDateString() === hoje.toDateString()) return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === ontem.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
};
const horaMsg = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const diaMsg = (iso: string) => {
  const d = new Date(iso); const hoje = new Date(); const ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
  if (d.toDateString() === hoje.toDateString()) return 'Hoje';
  if (d.toDateString() === ontem.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
};
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
const duasLetras = (s: string) => s.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';
const corDe = (s: string) => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 360; return `hsl(${h} 50% 42%)`; };
const nomeConversa = (c: WaConversa) => c.contato?.nome ?? c.nome ?? telefoneBonito(c.telefone);
const primeiro = (n: string) => n.split(' ')[0];

/** *negrito*, _itálico_ e ~riscado~ como no WhatsApp. */
const formatar = (t: string): ReactNode[] => {
  const partes: ReactNode[] = [];
  const re = /\*([^*\n]+)\*|_([^_\n]+)_|~([^~\n]+)~/g;
  let i = 0; let m: RegExpExecArray | null; let k = 0;
  while ((m = re.exec(t))) {
    if (m.index > i) partes.push(t.slice(i, m.index));
    partes.push(m[1] ? <b key={k++}>{m[1]}</b> : m[2] ? <i key={k++}>{m[2]}</i> : <s key={k++}>{m[3]}</s>);
    i = m.index + m[0].length;
  }
  if (i < t.length) partes.push(t.slice(i));
  return partes;
};

const Midia = ({ m, url }: { m: WaMensagem; url?: string }) => {
  if (!m.midia_path) return m.tipo !== 'texto' && !m.texto ? <i className="cv-msg-tipo">[{m.tipo}]</i> : null;
  if (!url) return <i className="cv-msg-tipo">carregando {m.tipo}…</i>;
  if (m.tipo === 'imagem' || m.tipo === 'figurinha') return <a href={url} target="_blank" rel="noreferrer"><img className="cv-msg-img" src={url} alt="Imagem" loading="lazy" /></a>;
  if (m.tipo === 'audio') return <audio className="cv-msg-audio" controls src={url} preload="none" />;
  if (m.tipo === 'video') return <video className="cv-msg-img" controls src={url} preload="metadata" />;
  return <a className="cv-msg-doc" href={url} target="_blank" rel="noreferrer">📄 {m.midia_nome ?? 'Abrir documento'}</a>;
};

const Tique = ({ s }: { s: string }) => {
  if (s === 'pendente') return <Clock className="cv-tique" aria-label="enviando" />;
  if (s === 'erro') return <AlertCircle className="cv-tique erro" aria-label="não enviada" />;
  if (s === 'lida') return <CheckCheck className="cv-tique lida" aria-label="lida" />;
  if (s === 'entregue') return <CheckCheck className="cv-tique" aria-label="entregue" />;
  return <Check className="cv-tique" aria-label="enviada" />;
};

const Avatar = ({ nome, tam = 40 }: { nome: string; tam?: number }) => (
  <span className="cv-ava" style={{ width: tam, height: tam, fontSize: Math.round(tam * 0.34) }} aria-hidden="true">{duasLetras(nome)}</span>
);

const CanalSelo = ({ tipo }: { tipo?: string }) => tipo === 'meta'
  ? <em className="cv-selo azul">Oficial</em>
  : tipo === 'instagram' ? <em className="cv-selo rosa">Instagram</em>
  : <em className="cv-selo laranja">Não-oficial</em>;

// ------------------------------------------------------------------ tela
const CrmConversas = ({ filtro: tipoCanal = 'whatsapp' }: { filtro?: Filtro }) => {
  const { ehCrm, ehAdmin, user } = useNpAuth();
  const eu = user?.id ?? '';
  const { canalId } = useParams<{ canalId?: string }>();
  const [caixaNome, setCaixaNome] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const abertaId = params.get('c');
  const contatoParam = params.get('contato');

  const [canais, setCanais] = useState<WaCanal[] | null>(null);
  const [conversas, setConversas] = useState<WaConversa[] | null>(null);
  const [pessoas, setPessoas] = useState<CrmPessoa[]>([]);
  const [mensagens, setMensagens] = useState<WaMensagem[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busca, setBusca] = useState('');
  const [aba, setAba] = useState<Aba>('abertas');
  const [escopo, setEscopo] = useState<'minhas' | 'todas'>(ehAdmin ? 'todas' : 'minhas');
  const [agente, setAgente] = useState<string>('todos');
  const [subTransf, setSubTransf] = useState<'ativos' | 'historico'>('ativos');
  const [historico, setHistorico] = useState<Transf[] | null>(null);
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [novoContato, setNovoContato] = useState<CrmContato | null>(null);
  const [gaveta, setGaveta] = useState(false);
  const [emojis, setEmojis] = useState(false);
  const [nova, setNova] = useState(false);
  const [novas, setNovas] = useState(0);
  const [longe, setLonge] = useState(false);
  // painel fixo só quando a ÁREA da tela (não a janela) comporta as 3 colunas com folga; senão vira gaveta
  const [largo, setLargo] = useState(false);
  const observador = useRef<ResizeObserver | null>(null);
  const medir = useCallback((el: HTMLDivElement | null) => {
    observador.current?.disconnect();
    if (!el) return;
    observador.current = new ResizeObserver(([e]) => setLargo(e.contentRect.width >= 1180));
    observador.current.observe(el);
  }, []);
  const msgsRef = useRef<HTMLDivElement>(null);
  const pertoDoFim = useRef(true);
  const ultimaQtd = useRef(0);
  const campo = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { void carregarPessoas().then(setPessoas); }, []);
  const nomePessoa = useCallback((id: string | null | undefined) => (id ? pessoas.find((p) => p.user_id === id)?.nome ?? 'Alguém da equipe' : ''), [pessoas]);

  // ---------------------------------------------------------------- cargas
  const carregarLista = useCallback(async () => {
    let q = crm.from('wa_conversas').select(`${SELECT_CONV}, canal:wa_canais!inner(tipo)`).in('canal.tipo', TIPOS[tipoCanal]);
    if (canalId) q = q.eq('canal_id', canalId);
    const { data } = await q.order('ultima_em', { ascending: false, nullsFirst: false }).limit(500);
    setConversas((data ?? []) as WaConversa[]);
  }, [tipoCanal, canalId]);
  useEffect(() => {
    setConversas(null);
    let qc = crm.from('wa_canais').select('*').in('tipo', TIPOS[tipoCanal]);
    if (canalId) qc = qc.eq('id', canalId);
    void qc.order('created_at').then(({ data }: { data: WaCanal[] | null }) => setCanais(data ?? []));
    if (canalId && user) void carregarMinhasCaixas(user.id).then((cx) => setCaixaNome(cx.find((c) => c.id === canalId)?.rotulo ?? null));
    else setCaixaNome(null);
    void carregarLista();
    const t = setInterval(() => { if (!document.hidden) void carregarLista(); }, 8000);
    return () => clearInterval(t);
  }, [carregarLista]); // eslint-disable-line react-hooks/exhaustive-deps

  const carregarMensagens = useCallback(async (id: string) => {
    const { data } = await crm.from('wa_mensagens').select('*').eq('conversa_id', id).eq('notificacao', false).order('created_at', { ascending: false }).limit(300);
    const lista = ((data ?? []) as WaMensagem[]).reverse();
    setMensagens((atual) => {
      const pendentes = atual.filter((m) => m.id.startsWith('tmp-') && m.conversa_id === id
        && !lista.some((x) => x.direcao === 'saida' && (x.texto === m.texto || !!x.texto?.endsWith(`\n${m.texto}`))));
      return [...lista, ...pendentes];
    });
    const faltam = lista.filter((m) => m.midia_path).map((m) => m.midia_path as string);
    if (faltam.length) {
      setUrls((u) => {
        const novos = faltam.filter((p) => !u[p]);
        if (novos.length) {
          void crm.storage.from('wa-midia').createSignedUrls(novos, 3600).then(({ data: s }: { data: { path: string; signedUrl: string }[] | null }) => {
            setUrls((u2) => ({ ...u2, ...Object.fromEntries((s ?? []).filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl])) }));
          });
        }
        return u;
      });
    }
  }, []);

  useEffect(() => {
    setMensagens([]); ultimaQtd.current = 0; pertoDoFim.current = true; setNovas(0); setLonge(false); setErro(''); setEmojis(false);
    if (!abertaId) return;
    void carregarMensagens(abertaId);
    void crm.from('wa_conversas').update({ nao_lidas: 0 }).eq('id', abertaId).then(() => {
      setConversas((l) => (l ?? []).map((c) => (c.id === abertaId ? { ...c, nao_lidas: 0 } : c)));
    });
    const t = setInterval(() => { if (!document.hidden) void carregarMensagens(abertaId); }, 4000);
    return () => clearInterval(t);
  }, [abertaId, carregarMensagens]);

  // vindo da ficha do contato (ou de "Nova"): abre a conversa dele ou prepara uma nova
  useEffect(() => {
    if (!contatoParam || conversas === null) return;
    const achou = conversas.find((c) => c.contato_id === contatoParam);
    if (achou) { setParams({ c: achou.id }, { replace: true }); return; }
    void crm.from('crm_contatos').select('*').eq('id', contatoParam).maybeSingle().then(({ data }: { data: CrmContato | null }) => setNovoContato(data));
  }, [contatoParam, conversas, setParams]);

  // rolagem: abre no fim; mensagem nova só rola se a pessoa já estava perto do fim
  useEffect(() => {
    const el = msgsRef.current;
    if (!el || mensagens.length === ultimaQtd.current) return;
    const primeira = ultimaQtd.current === 0;
    const chegaram = mensagens.length - ultimaQtd.current;
    ultimaQtd.current = mensagens.length;
    if (primeira || pertoDoFim.current) el.scrollTop = el.scrollHeight;
    else if (chegaram > 0) setNovas((n) => n + chegaram);
  }, [mensagens]);
  useEffect(() => {
    const el = campo.current; if (!el) return;
    el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 4 * 21 + 18)}px`;
  }, [texto]);
  useEffect(() => {
    if (aba !== 'transferidos' || subTransf !== 'historico') return;
    void crm.from('wa_transferencias').select('*').order('created_at', { ascending: false }).limit(200)
      .then(({ data }: { data: Transf[] | null }) => setHistorico(data ?? []));
  }, [aba, subTransf]);
  useEffect(() => {
    const fechar = () => setEmojis(false);
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { setEmojis(false); setNova(false); setGaveta(false); } };
    window.addEventListener('click', fechar); window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('click', fechar); window.removeEventListener('keydown', esc); };
  }, []);
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(''), 3500); return () => clearTimeout(t); }, [aviso]);

  const canalPor = useMemo(() => Object.fromEntries((canais ?? []).map((c) => [c.id, c])), [canais]);
  const aberta = (conversas ?? []).find((c) => c.id === abertaId) ?? null;
  const canalAberta = aberta ? canalPor[aberta.canal_id] : null;
  const foraDaJanela = canalAberta?.tipo === 'meta'
    && (!aberta?.ultima_entrada_em || Date.now() - new Date(aberta.ultima_entrada_em).getTime() > JANELA_MS);

  // ---------------------------------------------------------------- abas (regras do Solvenza)
  const ativa = (c: WaConversa) => (c.situacao ?? 'aberta') !== 'resolvida';
  const naEntrada = (c: WaConversa) => ativa(c) && !c.responsavel_id;
  const passaDono = (c: WaConversa) => escopo === 'todas' || c.responsavel_id === eu;
  const passaAgente = (c: WaConversa) => !ehAdmin || agente === 'todos' || (agente === 'ninguem' ? !c.responsavel_id : c.responsavel_id === agente);
  // quem não é da administração não vê conversa que é de outra pessoa (fora da caixa de um número em que atende)
  const visiveis = useMemo(() => (conversas ?? []).filter((c) => !c.arquivada && (ehAdmin || !!canalId || !c.responsavel_id || c.responsavel_id === eu)), [conversas, ehAdmin, eu, canalId]);
  const naAba = (c: WaConversa, a: Aba) => {
    if (a === 'entrada') return naEntrada(c);
    if (!passaDono(c)) return false;
    if (a === 'resolvidas') return !ativa(c);
    if (a === 'transferidos') return ativa(c) && !!c.transferida_em;
    return ativa(c) && !naEntrada(c) && !c.transferida_em;
  };
  const contagem = useMemo(() => Object.fromEntries((['entrada', 'abertas', 'transferidos', 'resolvidas'] as Aba[])
    .map((a) => [a, visiveis.filter((c) => passaAgente(c) && naAba(c, a)).length])) as Record<Aba, number>,
  [visiveis, escopo, agente]); // eslint-disable-line react-hooks/exhaustive-deps

  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    const dig = t.replace(/\D/g, '');
    return visiveis.filter((c) => {
      if (!passaAgente(c) || !naAba(c, aba)) return false;
      if (!t) return true;
      return [c.nome, c.contato?.nome, c.contato?.crianca_nome, c.ultima_mensagem, ...(c.etiquetas ?? [])].some((v) => v?.toLowerCase().includes(t))
        || (dig.length >= 4 && c.telefone.includes(dig));
    }).sort((a, b) => new Date(b.ultima_em ?? 0).getTime() - new Date(a.ultima_em ?? 0).getTime());
  }, [visiveis, busca, aba, escopo, agente]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ehCrm) return <Navigate to="/app" replace />;

  // ---------------------------------------------------------------- ações
  const aoRolar = () => {
    const el = msgsRef.current; if (!el) return;
    pertoDoFim.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    setLonge(!pertoDoFim.current);
    if (pertoDoFim.current) setNovas(0);
  };
  const irProFim = () => { const el = msgsRef.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); setNovas(0); };

  const mudar = async (c: WaConversa, patch: Partial<WaConversa>, ok?: string) => {
    setConversas((l) => (l ?? []).map((x) => (x.id === c.id ? { ...x, ...patch } : x)));
    const { error } = await crm.from('wa_conversas').update(patch).eq('id', c.id);
    if (error) { setAviso('Não foi possível salvar. Tente de novo.'); void carregarLista(); } else if (ok) setAviso(ok);
  };
  const transferir = async (c: WaConversa, para: string | null) => {
    if (para === (c.responsavel_id ?? null)) return;
    const outro = !!para && para !== eu;
    await mudar(c, { responsavel_id: para, transferida_em: outro ? new Date().toISOString() : null, transferida_por: outro ? eu : null },
      para === null ? 'Conversa sem responsável: voltou para a Entrada.' : para === eu ? 'Conversa atribuída a você.' : `Transferida para ${primeiro(nomePessoa(para))}.`);
    if (outro) await crm.from('wa_transferencias').insert({ conversa_id: c.id, de_id: eu, para_id: para, nome: nomeConversa(c) });
  };

  const enviar = async (e?: FormEvent) => {
    e?.preventDefault();
    const msg = texto.trim();
    if (!msg) return;
    setErro(''); setEmojis(false);
    const conversaId = aberta?.id ?? null;
    const tmp: WaMensagem = {
      id: `tmp-${Date.now()}`, conversa_id: conversaId ?? 'nova', direcao: 'saida', tipo: 'texto', texto: msg, midia_path: null,
      midia_mime: null, midia_nome: null, status: 'pendente', erro: null, enviado_por: eu || null, criado_em_whatsapp: null,
      created_at: new Date().toISOString(), origem: 'crm',
    };
    pertoDoFim.current = true;
    setMensagens((l) => [...l, tmp]);
    setTexto('');
    const r = await chamarFuncao<{ conversa_id: string }>('wa-enviar', conversaId ? { conversa_id: conversaId, texto: msg } : { contato_id: novoContato?.id, texto: msg, ...(canalId ? { canal_id: canalId } : {}) });
    if (r.error) {
      setMensagens((l) => l.map((m) => (m.id === tmp.id ? { ...m, status: 'erro', erro: r.error ?? null } : m)));
      setErro(r.error); setTexto(msg);
      return;
    }
    if (!conversaId && r.data?.conversa_id) {
      await carregarLista(); setNovoContato(null); setParams({ c: r.data.conversa_id }, { replace: true });
    } else if (conversaId) {
      void carregarMensagens(conversaId); void carregarLista();
    }
  };
  const teclar = (e: KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void enviar(); } };

  const criarContato = async () => {
    if (!aberta) return;
    const cfg = await carregarConfig();
    const funil = cfg.funis.find((f) => f.padrao && !f.arquivado) ?? cfg.funis[0];
    const etapa = cfg.etapas.filter((x) => x.funil_id === funil?.id).sort((a, b) => a.ordem - b.ordem)[0];
    const origem = cfg.origens.find((o) => o.nome.toLowerCase() === 'whatsapp');
    if (!funil || !etapa) { setAviso('Configure um funil antes (CRM › Configurações).'); return; }
    const { data, error } = await crm.from('crm_contatos').insert({
      nome: aberta.nome?.trim() || telefoneBonito(aberta.telefone), telefone: aberta.telefone,
      funil_id: funil.id, etapa_id: etapa.id, origem_id: origem?.id ?? null, responsavel_id: aberta.responsavel_id ?? (eu || null), posicao: Date.now() / 1000,
    }).select('id, nome, crianca_nome').single();
    if (error || !data) { setAviso('Não foi possível cadastrar o contato.'); return; }
    await crm.from('wa_conversas').update({ contato_id: data.id }).eq('id', aberta.id);
    setConversas((l) => (l ?? []).map((c) => (c.id === aberta.id ? { ...c, contato_id: data.id, contato: data } : c)));
    setAviso('Contato cadastrado no funil.');
  };

  const abrir = (id: string) => { setNovoContato(null); setParams({ c: id }); };

  // ---------------------------------------------------------------- sem canal
  if (canais && canais.length === 0) {
    return (
      <div className="cv-vazio-total">
        <MessageCircle aria-hidden="true" />
        <h2>{tipoCanal === 'instagram' ? 'Nenhuma conta do Instagram conectada ainda' : tipoCanal === 'meta' ? 'Nenhum número da API oficial conectado ainda' : 'Nenhum WhatsApp conectado ainda'}</h2>
        <p>A administração conecta em <Link to={LINK_CONFIG[tipoCanal][0]}>{LINK_CONFIG[tipoCanal][1]}</Link>. Depois disso, as conversas aparecem aqui.</p>
      </div>
    );
  }

  const titulo = aberta ? nomeConversa(aberta) : novoContato?.nome ?? '';
  const mostrarConversa = !!aberta || !!novoContato;
  const tituloCaixa = caixaNome ?? (canalId ? canais?.[0]?.nome : null) ?? TITULOS[tipoCanal];
  const desconectado = !!canalAberta && canalAberta.tipo === 'evolution' && canalAberta.status !== 'conectado';
  const donoCanal = canalAberta?.dono_id ? nomePessoa(canalAberta.dono_id) : null;

  const blocos: ({ dia: string } | { m: WaMensagem })[] = [];
  let diaAnt = '';
  for (const m of mensagens) {
    const d = diaMsg(m.criado_em_whatsapp ?? m.created_at);
    if (d !== diaAnt) { blocos.push({ dia: d }); diaAnt = d; }
    blocos.push({ m });
  }
  const autoria = (m: WaMensagem) => {
    if (m.origem === 'ia') return 'IA';
    if (m.origem === 'celular' || (!m.enviado_por && m.origem !== 'crm')) return 'Celular';
    return `${primeiro(nomePessoa(m.enviado_por) || 'Equipe')} · CRM`;
  };

  const painel = mostrarConversa && (
    <Controle
      conversa={aberta} contatoNovo={novoContato} titulo={titulo} canal={canalAberta} pessoas={pessoas} eu={eu}
      nomePessoa={nomePessoa} mudar={mudar} transferir={transferir} criarContato={criarContato} avisar={setAviso}
    />
  );

  return (
    <div ref={medir} className={`cv ${mostrarConversa ? 'com-conversa' : ''} ${largo ? 'largo' : ''}`}>
      {/* ============================================================ LISTA */}
      <aside className="cv-cartao cv-lista" aria-label="Conversas">
        <div className="cv-lista-topo">
          <div className="cv-lista-titulo">
            <h1><MessageCircle aria-hidden="true" /> <span>{tituloCaixa}</span></h1>
            <button type="button" className="cv-btn" onClick={(e) => { e.stopPropagation(); setNova(true); }}><MessageCirclePlus /> Nova</button>
          </div>
          <label className="cv-busca">
            <Search aria-hidden="true" />
            <input type="search" placeholder="Buscar conversa" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar conversa" />
          </label>
          <div className="cv-seg cv-abas" role="tablist" aria-label="Situação">
            {([['entrada', 'Entrada'], ['abertas', 'Abertas'], ['transferidos', 'Transferidos'], ['resolvidas', 'Resolvidas']] as [Aba, string][]).map(([v, r]) => (
              <button key={v} type="button" role="tab" aria-selected={aba === v} className={aba === v ? 'sel' : ''} onClick={() => setAba(v)}>
                {r}<span>({contagem[v]})</span>
              </button>
            ))}
          </div>
          {aba !== 'entrada' && (
            <div className="cv-pilulas" role="group" aria-label="De quem">
              {([['minhas', 'Minhas'], ['todas', 'Todas']] as const).map(([v, r]) => (
                <button key={v} type="button" aria-pressed={escopo === v} className={escopo === v ? 'sel' : ''} onClick={() => setEscopo(v)}>{r}</button>
              ))}
            </div>
          )}
          {aba === 'transferidos' && (
            <div className="cv-pilulas" role="group" aria-label="Transferidos">
              {([['ativos', 'Ativos'], ['historico', 'Histórico']] as const).map(([v, r]) => (
                <button key={v} type="button" aria-pressed={subTransf === v} className={subTransf === v ? 'sel' : ''} onClick={() => setSubTransf(v)}>{r}</button>
              ))}
            </div>
          )}
          {ehAdmin && (
            <label className="cv-agente">
              <UserCircle2 aria-hidden="true" />
              <select value={agente} onChange={(e) => setAgente(e.target.value)} aria-label="Filtrar por agente">
                <option value="todos">Todos os agentes</option>
                <option value="ninguem">Sem responsável</option>
                {pessoas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nome}</option>)}
              </select>
              <ChevronDown aria-hidden="true" />
            </label>
          )}
        </div>

        <div className="cv-itens">
          {aba === 'transferidos' && subTransf === 'historico' ? (
            historico === null ? <p className="cv-vazio">Carregando…</p> : historico.length === 0 ? <p className="cv-vazio">Nenhuma transferência registrada ainda.</p> : historico.map((h) => (
              <button key={h.id} type="button" className="cv-hist" onClick={() => { setAba('abertas'); abrir(h.conversa_id); }}>
                <span><b>{nomePessoa(h.de_id) || 'Alguém'}</b> transferiu <b>{h.nome ?? 'uma conversa'}</b> para <b>{nomePessoa(h.para_id) || 'outra pessoa'}</b></span>
                <small>{quando(h.created_at)}</small>
              </button>
            ))
          ) : conversas === null ? <p className="cv-vazio">Carregando…</p> : lista.length === 0 ? (
            <p className="cv-vazio">{busca ? 'Nada com essa busca.'
              : aba === 'entrada' ? 'Nenhuma conversa nova esperando. As que chegarem sem responsável aparecem aqui.'
              : aba === 'transferidos' ? 'Nenhuma conversa transferida aguardando resposta. Ao responder, ela passa para Abertas.'
              : aba === 'resolvidas' ? 'Nenhuma conversa resolvida.'
              : escopo === 'minhas' ? 'Nenhuma conversa sua aqui. Veja em "Todas" ou na Entrada.'
              : 'Nenhuma conversa ainda. Quando alguém enviar uma mensagem para o número conectado, ela aparece aqui.'}</p>
          ) : lista.map((c) => {
            const nome = nomeConversa(c); const tem = c.nao_lidas > 0;
            const canal = canalPor[c.canal_id];
            const dono = canal?.dono_id ?? null;
            const restante = canal?.tipo === 'meta' && c.ultima_entrada_em ? new Date(c.ultima_entrada_em).getTime() + JANELA_MS - Date.now() : null;
            return (
              <button key={c.id} type="button" className={`cv-item ${tem ? 'nao-lida' : ''} ${c.id === abertaId ? 'aberta' : ''}`} onClick={() => abrir(c.id)}>
                <Avatar nome={nome} />
                <span className="cv-item-corpo">
                  <span className="cv-item-l1">
                    <b>{nome}</b>
                    <span className="cv-item-dir"><time>{horaLista(c.ultima_em)}</time>{tem && <span className="cv-badge">{c.nao_lidas}</span>}</span>
                  </span>
                  <span className="cv-previa">{c.modo === 'ia' && <Bot className="cv-mini" aria-label="IA atendendo" />}{c.ultima_mensagem || '—'}</span>
                  <span className="cv-item-selos">
                    <CanalSelo tipo={canal?.tipo} />
                    {restante !== null && (restante > 0
                      ? <em className={`cv-selo ${restante < 3600e3 ? 'ambar' : 'verde'}`}><Clock /> {restante >= 3600e3 ? `${Math.floor(restante / 3600e3)}h` : `${Math.floor(restante / 60e3)}min`}</em>
                      : <em className="cv-selo cinza"><Lock /> Fechada</em>)}
                    {ehAdmin && (dono
                      ? <em className="cv-selo cinza" title="WhatsApp desta conversa"><Smartphone /> {nomePessoa(dono)}</em>
                      : <em className="cv-selo cinza" title="Responsável"><UserCircle2 /> {c.responsavel_id ? nomePessoa(c.responsavel_id) : 'Sem responsável'}</em>)}
                    {(c.etiquetas ?? []).slice(0, 2).map((t) => <em key={t} className="cv-selo" style={{ background: corDe(t), color: '#fff' }}>{t}</em>)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* ============================================================ CONVERSA */}
      <section className="cv-cartao cv-conversa" aria-label="Conversa">
        {!mostrarConversa ? (
          <div className="cv-nada"><MessageCircle aria-hidden="true" /><p>Selecione uma conversa para visualizar.</p></div>
        ) : (
          <>
            <header className="cv-conv-topo">
              <button type="button" className="cv-ico-btn cv-so-celular" aria-label="Voltar para a lista" onClick={() => { setNovoContato(null); setParams({}); }}><ChevronLeft /></button>
              <Avatar nome={titulo} tam={36} />
              <span className="cv-conv-quem"><b>{titulo}</b><small>{aberta ? telefoneBonito(aberta.telefone) : 'nova conversa'}</small></span>
              {aberta?.modo === 'ia' && <em className="cv-selo verde grande"><Bot /> IA atendendo</em>}
              {foraDaJanela && <em className="cv-selo cinza grande"><Lock /> Janela encerrada</em>}
              {!largo && <button type="button" className="cv-ico-btn borda" aria-label="Controle da conversa" title="Controle da conversa" onClick={() => setGaveta(true)}><PanelRight /></button>}
            </header>

            <div className="cv-msgs" ref={msgsRef} onScroll={aoRolar}>
              {novoContato && !aberta && <p className="cv-dia"><span>Nova conversa com {novoContato.nome}. A primeira mensagem sai {canalId ? 'por este número' : 'pelo seu número (ou o padrão da clínica)'}.</span></p>}
              {aberta && mensagens.length === 0 && <p className="cv-dia"><span>Sem mensagens ainda.</span></p>}
              {blocos.map((b, i) => ('dia' in b ? <p key={`d${i}`} className="cv-dia"><span>{b.dia}</span></p> : (
                <div key={b.m.id} className={`cv-bolha ${b.m.direcao === 'saida' ? 'eu' : 'ela'}`}>
                  {b.m.direcao === 'saida' && <span className="cv-autor">{autoria(b.m)}</span>}
                  <Midia m={b.m} url={b.m.midia_path ? urls[b.m.midia_path] : undefined} />
                  {b.m.texto && <span className="cv-texto">{formatar(b.m.texto)}</span>}
                  {b.m.transcricao && <span className="cv-transcricao" title="Transcrição automática do áudio">“{b.m.transcricao}”</span>}
                  <span className="cv-pe">{horaMsg(b.m.criado_em_whatsapp ?? b.m.created_at)}{b.m.direcao === 'saida' && <Tique s={b.m.status} />}</span>
                  {b.m.status === 'erro' && b.m.erro && <span className="cv-msg-erro">{b.m.erro}</span>}
                </div>
              )))}
            </div>
            {(longe || novas > 0) && (
              <button type="button" className="cv-fim" onClick={irProFim} aria-label="Ir para o fim"><ArrowDown />{novas > 0 && <span>{novas}</span>}</button>
            )}

            {aberta && naEntrada(aberta) && (
              <div className="cv-faixa azul">
                <span>Conversa na <b>Entrada</b> (sem responsável). Responder ou assumir passa ela para você.</span>
                <button type="button" className="cv-btn" onClick={() => void transferir(aberta, eu)}>Assumir</button>
              </div>
            )}
            {aberta?.modo === 'ia' && (
              <div className="cv-faixa verde">
                <span><Bot className="cv-mini" /> A <b>IA</b> está atendendo esta conversa.</span>
                <button type="button" className="cv-btn" onClick={() => void mudar(aberta, { modo: 'humano' }, 'IA desligada nesta conversa.')}>Assumir eu</button>
              </div>
            )}
            {foraDaJanela && <div className="cv-faixa ambar"><span>Pela API oficial, texto livre só até 24 h depois da última mensagem da família. Fora disso a Meta exige um modelo aprovado.</span></div>}
            {canalAberta && (
              <p className={`cv-saindo ${desconectado ? 'off' : ''}`} title={desconectado ? 'Este número não está conectado: as mensagens não vão sair até reconectar.' : undefined}>
                <KeyRound aria-hidden="true" />
                <span>Saindo pelo número de <b>{donoCanal ?? 'Clínica'} · {canalAberta.nome}{canalAberta.telefone ? ` · ${telefoneBonito(canalAberta.telefone)}` : ''}</b></span>
                {desconectado && <em>desconectado</em>}
              </p>
            )}
            {erro && <p className="cv-erro" role="alert">{erro}</p>}

            <form className="cv-compor" onSubmit={enviar}>
              <div className="cv-ancora">
                <button type="button" className="cv-ico-btn" aria-label="Emojis" aria-expanded={emojis} onClick={(e) => { e.stopPropagation(); setEmojis((v) => !v); }}><Smile /></button>
                {emojis && (
                  <div className="cv-emojis" onClick={(e) => e.stopPropagation()}>
                    {EMOJIS.map((em) => <button key={em} type="button" onClick={() => { setTexto((t) => t + em); campo.current?.focus(); }}>{em}</button>)}
                  </div>
                )}
              </div>
              <textarea ref={campo} rows={1} value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={teclar} placeholder="Escreva uma mensagem…" aria-label="Mensagem" />
              <button type="submit" className="cv-enviar" aria-label="Enviar" disabled={!texto.trim()}><SendHorizontal /></button>
            </form>
          </>
        )}
      </section>

      {/* ============================================================ CONTROLE DA CONVERSA */}
      {largo && mostrarConversa && <aside className="cv-cartao cv-painel" aria-label="Controle da conversa">{painel}</aside>}
      {!largo && gaveta && mostrarConversa && (
        <div className="cv-gaveta-fundo" onClick={() => setGaveta(false)}>
          <aside className="cv-gaveta" aria-label="Controle da conversa" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="cv-ico-btn cv-gaveta-x" aria-label="Fechar" onClick={() => setGaveta(false)}><X /></button>
            {painel}
          </aside>
        </div>
      )}

      {nova && <NovaConversa fechar={() => setNova(false)} escolher={(id) => { setNova(false); setParams({ contato: id }); }} />}
      {aviso && <p className="cv-toast" role="status">{aviso}</p>}
    </div>
  );
};

// ------------------------------------------------------------------ painel "Controle da conversa"
type Evento = { id: string; tipo: string; texto: string | null; autor_id: string | null; created_at: string };
type Tarefa = { id: string; titulo: string; prazo: string | null; concluida_em: string | null };
type Consulta = { id: string; inicio: string; tipo: string; status: string };

const Secao = ({ titulo, icone, aberta = false, children, n }: { titulo: string; icone: ReactNode; aberta?: boolean; children: ReactNode; n?: number }) => {
  const [a, setA] = useState(aberta);
  return (
    <section className={`cv-secao ${a ? 'aberta' : ''}`}>
      <button type="button" className="cv-secao-topo" aria-expanded={a} onClick={() => setA(!a)}>
        {icone}<span>{titulo}{n ? <em>{n}</em> : null}</span><ChevronDown className="cv-seta" />
      </button>
      {a && <div className="cv-secao-corpo">{children}</div>}
    </section>
  );
};

const Controle = ({ conversa, contatoNovo, titulo, canal, pessoas, eu, nomePessoa, mudar, transferir, criarContato, avisar }: {
  conversa: WaConversa | null; contatoNovo: CrmContato | null; titulo: string; canal: WaCanal | null; pessoas: CrmPessoa[]; eu: string;
  nomePessoa: (id: string | null | undefined) => string;
  mudar: (c: WaConversa, p: Partial<WaConversa>, ok?: string) => Promise<void>;
  transferir: (c: WaConversa, para: string | null) => Promise<void>;
  criarContato: () => Promise<void>; avisar: (s: string) => void;
}) => {
  const contatoId = conversa?.contato_id ?? contatoNovo?.id ?? null;
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [consultas, setConsultas] = useState<Consulta[]>([]);
  const [nota, setNota] = useState('');
  const [tarefa, setTarefa] = useState('');
  const [prazo, setPrazo] = useState('');
  const [etq, setEtq] = useState('');

  const recarregar = useCallback(async () => {
    if (!contatoId) { setEventos([]); setTarefas([]); setConsultas([]); return; }
    const [e, t, c] = await Promise.all([
      crm.from('crm_eventos').select('id, tipo, texto, autor_id, created_at').eq('contato_id', contatoId).order('created_at', { ascending: false }).limit(50),
      crm.from('crm_tarefas').select('id, titulo, prazo, concluida_em').eq('contato_id', contatoId).order('concluida_em', { ascending: true, nullsFirst: true }).order('prazo', { ascending: true }).limit(30),
      crm.from('crm_consultas').select('id, inicio, tipo, status').eq('contato_id', contatoId).order('inicio', { ascending: false }).limit(10),
    ]);
    setEventos((e.data ?? []) as Evento[]); setTarefas((t.data ?? []) as Tarefa[]); setConsultas((c.data ?? []) as Consulta[]);
  }, [contatoId]);
  useEffect(() => { void recarregar(); }, [recarregar]);

  const salvarNota = async () => {
    const t = nota.trim(); if (!t || !contatoId) return;
    const { error } = await crm.from('crm_eventos').insert({ contato_id: contatoId, tipo: 'nota', texto: t, autor_id: eu });
    if (error) { avisar('Não foi possível salvar a nota.'); return; }
    setNota(''); avisar('Nota salva na ficha do contato.'); void recarregar();
  };
  const registrarContato = async () => {
    if (!contatoId) return;
    const { error } = await crm.from('crm_eventos').insert({ contato_id: contatoId, tipo: 'whatsapp', texto: 'Contato pelo WhatsApp', autor_id: eu });
    if (error) { avisar('Não foi possível registrar.'); return; }
    avisar('Contato registrado.'); void recarregar();
  };
  const criarTarefa = async () => {
    const t = tarefa.trim(); if (!t || !contatoId) return;
    const { error } = await crm.from('crm_tarefas').insert({ titulo: t, contato_id: contatoId, prazo: prazo ? new Date(prazo).toISOString() : null, responsavel_id: eu });
    if (error) { avisar('Não foi possível criar a tarefa.'); return; }
    setTarefa(''); setPrazo(''); avisar('Tarefa criada.'); void recarregar();
  };
  const concluir = async (t: Tarefa) => {
    await crm.from('crm_tarefas').update({ concluida_em: t.concluida_em ? null : new Date().toISOString() }).eq('id', t.id);
    void recarregar();
  };
  const addEtq = () => {
    if (!conversa) return;
    const t = etq.trim().slice(0, 24); const atual = conversa.etiquetas ?? [];
    if (t && !atual.includes(t)) void mudar(conversa, { etiquetas: [...atual, t] });
    setEtq('');
  };

  const notas = eventos.filter((e) => e.tipo === 'nota');
  const registros = eventos.filter((e) => e.tipo !== 'nota');
  const resolvida = conversa?.situacao === 'resolvida';
  const STATUS_CONSULTA: Record<string, string> = { agendada: 'Agendada', confirmada: 'Confirmada', realizada: 'Realizada', cancelada: 'Cancelada', faltou: 'Faltou' };

  return (
    <div className="cv-ctrl">
      <div className="cv-ctrl-quem">
        <Avatar nome={titulo} tam={44} />
        <span><b>{titulo}</b><CanalSelo tipo={canal?.tipo} /></span>
      </div>
      {conversa && <p className="cv-ctrl-tel"><Phone aria-hidden="true" /> {telefoneBonito(conversa.telefone)}</p>}
      {conversa?.contato?.crianca_nome && <p className="cv-ctrl-tel"><UserRound aria-hidden="true" /> Criança: {conversa.contato.crianca_nome}</p>}

      <div className="cv-ctrl-botoes">
        {contatoId && <Link className="cv-btn largo" to={`/crm/contatos/${contatoId}`}><UserRound /> Abrir ficha do contato</Link>}
        <Link className="cv-btn largo" to="/gestao"><CalendarDays /> Agenda</Link>
      </div>

      {conversa && (
        <Secao titulo="Ações da conversa" icone={<CircleCheck />} aberta>
          <button type="button" className={`cv-btn largo ${resolvida ? '' : 'escuro'}`}
            onClick={() => void mudar(conversa, resolvida ? { situacao: 'aberta' } : { situacao: 'resolvida', transferida_em: null }, resolvida ? 'Conversa reaberta.' : 'Conversa resolvida.')}>
            <CircleCheck /> {resolvida ? 'Reabrir conversa' : 'Resolver conversa'}
          </button>
          {!conversa.contato_id && <button type="button" className="cv-btn largo" onClick={() => void criarContato()}><UserRound /> Cadastrar contato</button>}
          <label className="cv-btn largo cv-select">
            <UserCircle2 />
            <select value={conversa.responsavel_id ?? ''} onChange={(e) => void transferir(conversa, e.target.value || null)} aria-label="Responsável (transferir)">
              <option value="">Agente: sem responsável</option>
              {pessoas.map((p) => <option key={p.user_id} value={p.user_id}>Agente: {p.nome}{p.user_id === eu ? ' (eu)' : ''} · {PAPEL[p.papel] ?? p.papel}</option>)}
            </select>
          </label>
          {conversa.responsavel_id !== eu && <button type="button" className="cv-link" onClick={() => void transferir(conversa, eu)}>Atribuir para mim</button>}
          <div className="cv-etq">
            <span className="cv-rotulo"><Tag /> Etiquetas</span>
            {(conversa.etiquetas ?? []).length > 0 && (
              <div className="cv-etq-lista">
                {(conversa.etiquetas ?? []).map((t) => (
                  <em key={t} className="cv-selo" style={{ background: corDe(t), color: '#fff' }}>{t}
                    <button type="button" aria-label={`Remover ${t}`} onClick={() => void mudar(conversa, { etiquetas: (conversa.etiquetas ?? []).filter((x) => x !== t) })}>×</button>
                  </em>
                ))}
              </div>
            )}
            <div className="cv-linha-add">
              <input value={etq} onChange={(e) => setEtq(e.target.value)} placeholder="Nova etiqueta" aria-label="Nova etiqueta" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addEtq(); } }} />
              <button type="button" className="cv-ico-btn borda" aria-label="Adicionar etiqueta" onClick={addEtq} disabled={!etq.trim()}>+</button>
            </div>
          </div>
        </Secao>
      )}

      <Secao titulo="Agenda" icone={<CalendarDays />} n={consultas.filter((c) => new Date(c.inicio) > new Date() && c.status !== 'cancelada').length}>
        {!contatoId ? <p className="cv-dica">Cadastre o contato para ver as consultas.</p> : consultas.length === 0 ? <p className="cv-dica">Nenhuma consulta marcada.</p> : (
          <ul className="cv-lista-mini">
            {consultas.map((c) => <li key={c.id}><b>{quando(c.inicio)}</b><span>{c.tipo === 'primeira' ? '1ª consulta' : c.tipo} · {STATUS_CONSULTA[c.status] ?? c.status}</span></li>)}
          </ul>
        )}
        <Link className="cv-link" to="/gestao"><CalendarDays className="cv-mini" /> Marcar na Agenda</Link>
      </Secao>

      <Secao titulo="Registros" icone={<ListTodo />} n={registros.length}>
        {!contatoId ? <p className="cv-dica">Cadastre o contato para registrar.</p> : (
          <>
            <button type="button" className="cv-btn largo" onClick={() => void registrarContato()}>Registrar contato agora</button>
            {registros.length === 0 ? <p className="cv-dica">Nenhum registro ainda.</p> : (
              <ul className="cv-lista-mini">
                {registros.slice(0, 15).map((e) => <li key={e.id}><span>{e.autor_id ? <b>{primeiro(nomePessoa(e.autor_id))}</b> : 'Sistema'} · {e.texto ?? e.tipo}</span><small>{quando(e.created_at)}</small></li>)}
              </ul>
            )}
          </>
        )}
      </Secao>

      <Secao titulo="Notas" icone={<NotebookPen />} n={notas.length}>
        {!contatoId ? <p className="cv-dica">Cadastre o contato para anotar.</p> : (
          <>
            <textarea className="cv-area" rows={3} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Nota interna (a família não vê)…" aria-label="Nota interna" />
            <button type="button" className="cv-btn largo" disabled={!nota.trim()} onClick={() => void salvarNota()}>Salvar nota</button>
            <ul className="cv-lista-mini">
              {notas.slice(0, 10).map((e) => <li key={e.id}><span>{e.texto}</span><small>{primeiro(nomePessoa(e.autor_id) || 'Equipe')} · {quando(e.created_at)}</small></li>)}
            </ul>
          </>
        )}
      </Secao>

      <Secao titulo="Tarefas" icone={<ListTodo />} n={tarefas.filter((t) => !t.concluida_em).length}>
        {!contatoId ? <p className="cv-dica">Cadastre o contato para criar tarefas.</p> : (
          <>
            <input className="cv-campo" value={tarefa} onChange={(e) => setTarefa(e.target.value)} placeholder="Ex.: ligar para confirmar a consulta" aria-label="Nova tarefa" />
            <div className="cv-linha-add">
              <input className="cv-campo" type="datetime-local" value={prazo} onChange={(e) => setPrazo(e.target.value)} aria-label="Prazo" />
              <button type="button" className="cv-btn" disabled={!tarefa.trim()} onClick={() => void criarTarefa()}>Criar</button>
            </div>
            <ul className="cv-lista-mini">
              {tarefas.map((t) => (
                <li key={t.id} className={t.concluida_em ? 'feita' : ''}>
                  <label className="cv-check"><input type="checkbox" checked={!!t.concluida_em} onChange={() => void concluir(t)} /> <span>{t.titulo}</span></label>
                  {t.prazo && <small>{quando(t.prazo)}</small>}
                </li>
              ))}
            </ul>
          </>
        )}
      </Secao>

      {conversa && (
        <Secao titulo="Informação da conversa" icone={<MessageCircle />}>
          <dl className="cv-info">
            <dt>Telefone</dt><dd>{telefoneBonito(conversa.telefone)}</dd>
            <dt>Status</dt><dd>{resolvida ? 'Resolvida' : conversa.transferida_em ? `Transferida por ${primeiro(nomePessoa(conversa.transferida_por))}` : 'Aberta'}</dd>
            <dt>Agente IA</dt><dd>{conversa.modo === 'ia' ? 'Ligado' : 'Desligado'}</dd>
            <dt>Agente</dt><dd>{conversa.responsavel_id ? nomePessoa(conversa.responsavel_id) : 'Sem responsável'}</dd>
            <dt>Conexão</dt><dd>{canal?.nome ?? '—'}</dd>
            {conversa.created_at && <><dt>Criada em</dt><dd>{quando(conversa.created_at)}</dd></>}
          </dl>
        </Secao>
      )}

      {conversa && (
        <div className="cv-ia">
          <span><Bot /> <b>Agente IA</b><small>{conversa.modo === 'ia' ? 'Ativado nesta conversa' : 'Desativado'}</small></span>
          <label className="eqw-chave"><input type="checkbox" checked={conversa.modo === 'ia'} onChange={(e) => void mudar(conversa, { modo: e.target.checked ? 'ia' : 'humano' }, e.target.checked ? 'IA ligada nesta conversa.' : 'IA desligada nesta conversa.')} /><i aria-hidden="true" /></label>
          <p>O comportamento é definido por número em Equipe › WhatsApp › IA. <Link to={`/crm/simulador-ia?canal=${conversa.canal_id}`}>Testar no simulador</Link></p>
        </div>
      )}
    </div>
  );
};

// ------------------------------------------------------------------ nova conversa (escolhe um contato do CRM)
const NovaConversa = ({ fechar, escolher }: { fechar: () => void; escolher: (contatoId: string) => void }) => {
  const [q, setQ] = useState('');
  const [lista, setLista] = useState<CrmContato[] | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      let qq = crm.from('crm_contatos').select('*').is('arquivado_em', null).not('telefone', 'is', null);
      const s = q.trim().replace(/[%,()*]/g, '');
      const dig = s.replace(/\D/g, '');
      if (dig.length >= 4) qq = qq.like('telefone_digitos', `%${dig}%`);
      else if (s) qq = qq.or(`nome.ilike.%${s}%,crianca_nome.ilike.%${s}%`);
      void qq.order('updated_at', { ascending: false }).limit(30).then(({ data }: { data: CrmContato[] | null }) => setLista(data ?? []));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="cv-gaveta-fundo centro" onClick={fechar}>
      <div className="cv-modal" role="dialog" aria-modal="true" aria-label="Nova conversa" onClick={(e) => e.stopPropagation()}>
        <header><b>Nova conversa</b><button type="button" className="cv-ico-btn" aria-label="Fechar" onClick={fechar}><X /></button></header>
        <label className="cv-busca"><Search aria-hidden="true" /><input autoFocus type="search" placeholder="Nome, criança ou telefone do contato" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar contato" /></label>
        <div className="cv-modal-lista">
          {lista === null ? <p className="cv-vazio">Carregando…</p> : lista.length === 0 ? <p className="cv-vazio">Nenhum contato com telefone. Cadastre em Contatos.</p> : lista.map((c) => (
            <button key={c.id} type="button" className="cv-item" onClick={() => escolher(c.id)}>
              <Avatar nome={c.nome} />
              <span className="cv-item-corpo"><span className="cv-item-l1"><b>{c.nome}</b></span><span className="cv-previa">{telefoneBonito(c.telefone)}{c.crianca_nome ? ` · ${c.crianca_nome}` : ''}</span></span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default CrmConversas;
