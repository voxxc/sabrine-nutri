// CRM · Conversas (WhatsApp por QR code, API oficial da Meta e Instagram), no visual PADRÃO do inbox do CRM Solvenza,
// adaptado à clínica: lista | conversa | controle da conversa (fixo em telas largas, gaveta nas menores).
//  * Entrada (sem responsável) / Abertas / Transferidos / Resolvidas; Minhas | Todas; filtro de agente (administração)
//  * responder ou "Assumir" tira da Entrada; transferir (com histórico); resolver/reabrir; etiquetas
//  * Agente IA por conversa; autoria das mensagens (IA / Nome · CRM / Celular)
//  * painel: ficha, Agenda (consultas do contato), registros, notas e tarefas do contato
//  * recursos do WhatsApp (31/12/2026, trazidos do Vouti CRM): reação na bolha, apagada/editada com hora e histórico,
//    figurinha no tamanho de figurinha, Responder (citar), botão direito na mensagem (copiar, responder, apagar para todos)
//    e na conversa (arquivar, silenciar, fixar, não lida, favoritar, bloquear, limpar, apagar — por usuário),
//    áudio com onda e ouvir antes de enviar, anexos pelo clipe / Ctrl+V / arrastar, lado a lado, com visualizador
// Sem tempo real no servidor: a lista se atualiza a cada 8 s e a conversa aberta a cada 4 s.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent, type MouseEvent as RMouseEvent, type ReactNode } from 'react';
import { LinkFicha } from './fichaLink';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle, Archive, ArchiveRestore, ArrowDown, ArrowLeft, Ban, Bell, BellOff, Bot, CalendarCheck, CircleMinus, CircleSlash, Copy, Heart, HeartOff,
  MessageSquare, MessageSquareDot, Mic, Paperclip, Pencil, Pin, PinOff, Reply, CalendarDays, Check, CheckCheck, ChevronDown, ChevronLeft, CircleCheck, ClipboardList, Clock,
  Columns3, History, Info, KeyRound, ListTodo, Lock, Mail, MessageCircle, MessageCirclePlus, NotebookPen, PanelRight, Phone, PhoneCall,
  RotateCcw, Search, Send, SendHorizontal, Smartphone, Smile, Tag, Trash2, UserCircle2, UserCog, UserPlus, UserRound, X,
} from 'lucide-react';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { carregarMinhasCaixas } from './waPessoa';
import { estaSilenciada, salvarPrefs, SEMPRE, useConversaPrefs, type ConversaPrefs } from './conversas/prefs';
import { MenuContexto, type ItemMenu, type MenuAberto } from './conversas/MenuContexto';
import { GravadorAudio, temRascunhoAudio, apagarRascunhoAudio } from './conversas/GravadorAudio';
import { AnexosPendentes, tipoDoArquivo, type AnexoPendente } from './conversas/AnexosPendentes';
import { useFotoUrl, VerFoto } from './conversas/fotos';
import { origemDe,
  avancarEtapaPara, carregarConfig, carregarPessoas, carregarTiposConsulta, chamarFuncao, crm, telefoneBonito,
  type CrmContato, type CrmEtapa, type CrmOrigem, type CrmPessoa, type GesTipoConsulta, type MetaLead, type WaCanal, type WaConversa, type WaMensagem,
  patchDaEtapa, type CrmFunil,
} from './crmClient';
import { confirmar, avisar } from '@/lib/dialogo';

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
  // figurinha no tamanho de figurinha (como no WhatsApp), não de foto
  if (m.tipo === 'figurinha') return <a href={url} target="_blank" rel="noreferrer"><img className="cv-msg-fig" src={url} alt="Figurinha" loading="lazy" /></a>;
  if (m.tipo === 'imagem') return <a href={url} target="_blank" rel="noreferrer"><img className="cv-msg-img" src={url} alt="Imagem" loading="lazy" /></a>;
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

const ROTULO_MIDIA: Record<string, string> = { imagem: '📷 Foto', video: '🎥 Vídeo', audio: '🎤 Áudio', documento: '📄 Documento', figurinha: 'Figurinha', localizacao: '📍 Localização', contato: '👤 Contato' };
/** Texto curto de uma mensagem (para citação). */
const resumoMsg = (m: WaMensagem) => (m.texto?.trim() || (m.tipo === 'documento' && m.midia_nome ? `📄 ${m.midia_nome}` : ROTULO_MIDIA[m.tipo]) || 'Mensagem').slice(0, 300);
const mesmoDia = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString();
const horaDia = (iso: string, base: string) => `${horaMsg(iso)}${mesmoDia(iso, base) ? '' : ` de ${new Date(iso).toLocaleDateString('pt-BR')}`}`;

/** Reação como no WhatsApp: pílula com os emojis encostada embaixo da bolha. */
const Reacoes = ({ m }: { m: WaMensagem }) => {
  const lista = (m.reacoes ?? []).filter((r) => r?.emoji);
  if (!lista.length) return null;
  const emojis = [...new Set(lista.map((r) => r.emoji))];
  return (
    <span className="cv-reacoes" title={lista.map((r) => `${r.emoji} ${r.de === 'eu' ? 'Nós' : 'Contato'}`).join('\n')}>
      {emojis.map((e) => <span key={e}>{e}</span>)}
      {lista.length > 1 && <small>{lista.length}</small>}
    </span>
  );
};

// Foto de perfil do WhatsApp (quando há) no lugar das iniciais; `clicavel` abre a foto em tela cheia.
const Avatar = ({ nome, tam = 40, foto, clicavel }: { nome: string; tam?: number; foto?: string | null; clicavel?: boolean }) => {
  const url = useFotoUrl(foto);
  const [vendo, setVendo] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const estilo = { width: tam, height: tam, fontSize: Math.round(tam * 0.34) };
  if (!url || falhou) return <span className="cv-ava" style={estilo} aria-hidden="true">{duasLetras(nome)}</span>;
  const img = <img className="cv-ava cv-ava-foto" style={estilo} src={url} alt="" onError={() => setFalhou(true)} />;
  if (!clicavel) return img;
  return (
    <>
      <button type="button" className="cv-ava-btn" title="Ver foto" aria-label={`Ver foto de ${nome}`}
        onClick={(e) => { e.stopPropagation(); setVendo(true); }}>{img}</button>
      {vendo && <VerFoto url={url} nome={nome} onFechar={() => setVendo(false)} />}
    </>
  );
};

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
  // painel fixo a partir de 1280 px de janela (mesma regra do CRM Solvenza, "xl"); abaixo disso vira gaveta
  const [largo, setLargo] = useState(() => window.matchMedia('(min-width: 1280px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1280px)');
    const on = () => setLargo(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const medir = useCallback((_el: HTMLDivElement | null) => {}, []);
  const msgsRef = useRef<HTMLDivElement>(null);
  const pertoDoFim = useRef(true);
  const ultimaQtd = useRef(0);
  const campo = useRef<HTMLTextAreaElement>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);
  // recursos do WhatsApp (31/12/2026)
  const prefs = useConversaPrefs(user?.id);
  const [verArquivadas, setVerArquivadas] = useState(false);
  const [soFavoritas, setSoFavoritas] = useState(false);
  const [menu, setMenu] = useState<MenuAberto>(null);
  const fecharMenu = useCallback(() => setMenu(null), []);
  const [respondendo, setRespondendo] = useState<WaMensagem | null>(null);
  // a gravação pertence a uma conversa; ao trocar, o áudio fica como rascunho dela
  const [gravandoEm, setGravandoEm] = useState<string | null>(null);
  const gravando = gravandoEm !== null && gravandoEm === (abertaId ?? 'nova');
  const setGravando = (v: boolean) => setGravandoEm(v ? (abertaId ?? 'nova') : null);
  const abertaRef = useRef(abertaId);
  abertaRef.current = abertaId;
  const [anexos, setAnexos] = useState<AnexoPendente[]>([]);
  const [enviandoArq, setEnviandoArq] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const [apagadasLocais, setApagadasLocais] = useState<Record<string, string>>({});
  const [historicoDe, setHistoricoDe] = useState<WaMensagem | null>(null);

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
    setRespondendo(null); setGravandoEm(abertaId && temRascunhoAudio(abertaId) ? abertaId : null);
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
  // "Apagar conversa" (botão direito) tira da lista de quem pediu até chegar mensagem nova
  const apagadaPraMim = (c: WaConversa) => {
    const em = prefs[c.id]?.apagada_em;
    return !!em && (!c.ultima_em || new Date(c.ultima_em) <= new Date(em));
  };
  const permitidas = useMemo(() => (conversas ?? []).filter((c) => !c.arquivada && !apagadaPraMim(c) && (ehAdmin || !!canalId || !c.responsavel_id || c.responsavel_id === eu)),
    [conversas, ehAdmin, eu, canalId, prefs]); // eslint-disable-line react-hooks/exhaustive-deps
  const arquivadas = useMemo(() => permitidas.filter((c) => prefs[c.id]?.arquivada), [permitidas, prefs]);
  const visiveis = useMemo(() => permitidas.filter((c) => !!prefs[c.id]?.arquivada === verArquivadas && (!soFavoritas || !!prefs[c.id]?.favorita)),
    [permitidas, prefs, verArquivadas, soFavoritas]);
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

  const fixada = (c: WaConversa) => !!prefs[c.id]?.fixada;
  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    const dig = t.replace(/\D/g, '');
    return visiveis.filter((c) => {
      if (!passaAgente(c) || !naAba(c, aba)) return false;
      if (!t) return true;
      return [c.nome, c.contato?.nome, c.contato?.crianca_nome, c.ultima_mensagem, ...(c.etiquetas ?? [])].some((v) => v?.toLowerCase().includes(t))
        || (dig.length >= 4 && c.telefone.includes(dig));
    }).sort((a, b) => Number(fixada(b)) - Number(fixada(a)) || new Date(b.ultima_em ?? 0).getTime() - new Date(a.ultima_em ?? 0).getTime());
  }, [visiveis, busca, aba, escopo, agente, prefs]); // eslint-disable-line react-hooks/exhaustive-deps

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

  /** Para quem vai: a conversa aberta, ou o contato de uma conversa nova. */
  const destino = () => (aberta ? { conversa_id: aberta.id } : { contato_id: novoContato?.id, ...(canalId ? { canal_id: canalId } : {}) });

  const enviar = async (e?: FormEvent) => {
    e?.preventDefault();
    if (anexos.length) { void enviarAnexos(); return; }
    const msg = texto.trim();
    if (!msg) return;
    setErro(''); setEmojis(false);
    const conversaId = aberta?.id ?? null;
    const citada = respondendo && !respondendo.id.startsWith('tmp-') ? respondendo : null;
    const tmp: WaMensagem = {
      id: `tmp-${Date.now()}`, conversa_id: conversaId ?? 'nova', direcao: 'saida', tipo: 'texto', texto: msg, midia_path: null,
      midia_mime: null, midia_nome: null, status: 'pendente', erro: null, enviado_por: eu || null, criado_em_whatsapp: null,
      created_at: new Date().toISOString(), origem: 'crm',
      citada_externo_id: citada?.externo_id ?? null, citada_texto: citada ? resumoMsg(citada) : null, citada_de_mim: citada ? citada.direcao === 'saida' : null,
    };
    pertoDoFim.current = true;
    setMensagens((l) => [...l, tmp]);
    setTexto(''); setRespondendo(null);
    const r = await chamarFuncao<{ conversa_id: string }>('wa-enviar', { ...destino(), texto: msg, ...(citada ? { citada_id: citada.id } : {}) });
    if (r.error) {
      setMensagens((l) => l.map((m) => (m.id === tmp.id ? { ...m, status: 'erro', erro: r.error ?? null } : m)));
      setErro(r.error); setTexto(msg); if (citada) setRespondendo(citada);
      return;
    }
    if (!conversaId && r.data?.conversa_id) {
      await carregarLista(); setNovoContato(null); setParams({ c: r.data.conversa_id }, { replace: true });
    } else if (conversaId) {
      void carregarMensagens(conversaId); void carregarLista();
    }
  };
  const teclar = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape' && respondendo) { e.preventDefault(); setRespondendo(null); return; }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void enviar(); }
  };

  // ---------------------------------------------------------------- arquivos (clipe, Ctrl+V, arrastar) e áudio
  const adicionarAnexos = (files: File[]) => {
    const novos: AnexoPendente[] = [];
    for (const f of files) {
      if (f.size > 100 * 1024 * 1024) { setAviso(`"${f.name}" passa de 100 MB.`); continue; }
      // print colado vem como "image.png": ganha um nome com a hora
      const file = /^image\.(png|jpe?g|gif|webp)$/i.test(f.name)
        ? new File([f], `print-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${f.name.split('.').pop()}`, { type: f.type })
        : f;
      novos.push({ id: crypto.randomUUID(), file, tipo: tipoDoArquivo(file), preview: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined });
    }
    if (novos.length) { setAnexos((a) => [...a, ...novos]); campo.current?.focus(); }
  };
  const removerAnexo = (id: string) => setAnexos((lista) => {
    const a = lista.find((x) => x.id === id);
    if (a?.preview) URL.revokeObjectURL(a.preview);
    return lista.filter((x) => x.id !== id);
  });
  const limparAnexos = () => setAnexos((lista) => { lista.forEach((a) => a.preview && URL.revokeObjectURL(a.preview)); return []; });
  const aoColar = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const arquivos = Array.from(e.clipboardData?.files ?? []);
    if (arquivos.length === 0) return; // texto cola normal
    e.preventDefault();
    adicionarAnexos(arquivos);
  };

  /** Sobe o arquivo (wa-midia/envios/<eu>/…) e pede para a função mandar pelo WhatsApp. */
  const mandarArquivo = async (file: Blob, nome: string, tipo: string, legenda: string, citada: WaMensagem | null) => {
    const ext = (nome.includes('.') ? nome.split('.').pop() : (file.type.split('/')[1] ?? 'bin').split(';')[0]) || 'bin';
    const path = `envios/${eu}/${crypto.randomUUID()}.${ext.toLowerCase().slice(0, 8)}`;
    const mime = (file.type || 'application/octet-stream').split(';')[0];
    const para = destino();
    const mandar = (extra: Record<string, unknown> = {}, caminho = path) => chamarFuncao<{ conversa_id: string }>('wa-enviar', {
      ...para, texto: legenda, midia: { path: caminho, mime, nome, tipo, ...extra }, ...(citada ? { citada_id: citada.id } : {}),
    });
    const { error: eu1 } = await crm.storage.from('wa-midia').upload(path, file, { contentType: mime, upsert: false });
    if (!eu1) return mandar();
    // plano B: o navegador não conseguiu subir direto (bloqueio, rede…); vai junto do pedido de envio
    console.error('subir arquivo', eu1);
    if (file.size > 12 * 1024 * 1024) return { error: 'Não foi possível subir o arquivo. Tente de novo.' };
    let base64 = '';
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
      base64 = btoa(s);
    } catch (e) { console.error('ler arquivo', e); return { error: 'O navegador não conseguiu ler o arquivo. Grave ou anexe de novo.' }; }
    return mandar({ base64, falha: `${(eu1 as { name?: string }).name}: ${(eu1 as { message?: string }).message}` }, path.replace(/(\.[^.]+)$/, '-b$1'));
  };
  const depoisDeEnviar = async (conversaId?: string) => {
    if (!aberta && conversaId) { await carregarLista(); setNovoContato(null); setParams({ c: conversaId }, { replace: true }); }
    else if (aberta) { pertoDoFim.current = true; void carregarMensagens(aberta.id); void carregarLista(); }
  };

  // Envia os anexos em ordem; a legenda (o texto do campo) vai junto do primeiro. Se um falhar, ele fica na lista.
  const enviarAnexos = async () => {
    if (!anexos.length || enviandoArq) return;
    setErro(''); setEnviandoArq(true);
    let legenda = texto.trim();
    let citada = respondendo && !respondendo.id.startsWith('tmp-') ? respondendo : null;
    setTexto(''); setRespondendo(null);
    let ultima: string | undefined;
    for (const a of anexos) {
      const r = await mandarArquivo(a.file, a.file.name, a.tipo, legenda, citada);
      if (r.error) { setErro(`"${a.file.name}": ${r.error}`); continue; }
      ultima = r.data?.conversa_id; legenda = ''; citada = null;
      removerAnexo(a.id);
    }
    if (legenda) setTexto(legenda);
    setEnviandoArq(false);
    await depoisDeEnviar(ultima);
  };

  const enviarAudio = async (blob: Blob) => {
    const chave = abertaId ?? 'nova';
    if (blob.size < 1000) { setAviso('Áudio muito curto.'); apagarRascunhoAudio(chave); setGravando(false); return; }
    setErro(''); setEnviandoArq(true);
    const citada = respondendo && !respondendo.id.startsWith('tmp-') ? respondendo : null;
    const ext = blob.type.includes('ogg') ? 'ogg' : 'webm';
    // tempo limite: nunca fica "enviando" para sempre sem avisar
    const prazo = new Promise<{ error: string }>((r) => setTimeout(() => r({ error: 'A internet demorou demais para enviar o áudio.' }), 120000));
    let r: Awaited<ReturnType<typeof mandarArquivo>> | { error: string };
    try { r = await Promise.race([mandarArquivo(blob, `audio-${Date.now()}.${ext}`, 'audio', '', citada), prazo]); }
    catch { r = { error: 'Falha de conexão ao enviar o áudio.' }; }
    setEnviandoArq(false);
    if (r.error) { setErro(`Áudio não enviado: ${r.error} Ele continua aqui para tentar de novo.`); return; }
    apagarRascunhoAudio(chave);
    if ((abertaRef.current ?? 'nova') === chave) setGravando(false);
    setRespondendo(null);
    await depoisDeEnviar((r as { data?: { conversa_id?: string } }).data?.conversa_id);
  };


  // ---------------------------------------------------------------- botão direito na mensagem
  const responder = (m: WaMensagem) => { setRespondendo(m); setTimeout(() => campo.current?.focus(), 0); };
  const apagarParaTodos = async (m: WaMensagem) => {
    if (!await confirmar('Apagar para todos?\n\nA mensagem some do WhatsApp do contato. No CRM ela continua visível com a nota "Apagada às HH:MM".')) return;
    const agora = new Date().toISOString();
    setApagadasLocais((a) => ({ ...a, [m.id]: agora }));
    const r = await chamarFuncao('wa-acoes', { acao: 'apagar', mensagem_id: m.id });
    if (r.error) {
      setApagadasLocais((a) => { const n = { ...a }; delete n[m.id]; return n; });
      setAviso(r.error);
    }
  };
  const menuMensagem = (e: RMouseEvent, m: WaMensagem) => {
    e.preventDefault();
    const txt = (m.texto ?? '').trim();
    const apagada = !!(m.apagada_em || apagadasLocais[m.id]);
    const provisoria = m.id.startsWith('tmp-');
    const itens: ItemMenu[] = [
      { rotulo: 'Responder', icone: <Reply />, desabilitado: provisoria || !m.externo_id, acao: () => responder(m) },
      { rotulo: 'Copiar texto', icone: <Copy />, desabilitado: !txt, acao: () => { void navigator.clipboard.writeText(txt).then(() => setAviso('Texto copiado.')); } },
    ];
    if (m.direcao === 'saida' && canalAberta?.tipo === 'evolution') {
      itens.push('sep', { rotulo: 'Apagar para todos', icone: <Trash2 />, perigo: true, desabilitado: apagada || provisoria || !m.externo_id, nota: apagada ? 'Já foi apagada.' : undefined, acao: () => void apagarParaTodos(m) });
    }
    setMenu({ x: e.clientX, y: e.clientY, itens });
  };

  // ---------------------------------------------------------------- botão direito na conversa (por usuário, como no WhatsApp)
  const salvarPref = async (c: WaConversa, patch: ConversaPrefs, ok?: string) => {
    try { await salvarPrefs(c.id, patch); if (ok) setAviso(ok); } catch { setAviso('Não foi possível salvar. Tente de novo.'); }
  };
  const bloquear = async (c: WaConversa) => {
    const vai = !c.bloqueada;
    if (vai && !await confirmar(`Bloquear ${nomeConversa(c)}?\n\nO contato não vai mais conseguir mandar mensagens nem ligar para este WhatsApp. Dá para desbloquear depois pelo mesmo menu.`)) return;
    setAviso(vai ? 'Bloqueando…' : 'Desbloqueando…');
    const r = await chamarFuncao('wa-acoes', { acao: 'bloquear', conversa_id: c.id, bloquear: vai });
    if (r.error) { setAviso(r.error); return; }
    setConversas((l) => (l ?? []).map((x) => (x.id === c.id ? { ...x, bloqueada: vai } : x)));
    setAviso(vai ? 'Contato bloqueado.' : 'Contato desbloqueado.');
  };
  const menuConversa = (e: RMouseEvent, c: WaConversa) => {
    e.preventDefault();
    const p = prefs[c.id] ?? {};
    const silenciar = (horas: number | null) => void salvarPref(c, { silenciada_ate: horas == null ? SEMPRE : new Date(Date.now() + horas * 3600_000).toISOString() }, 'Notificações silenciadas.');
    const evolution = canalPor[c.canal_id]?.tipo === 'evolution';
    const itens: ItemMenu[] = [
      { rotulo: p.arquivada ? 'Desarquivar conversa' : 'Arquivar conversa', icone: p.arquivada ? <ArchiveRestore /> : <Archive />,
        acao: () => void salvarPref(c, { arquivada: !p.arquivada }, p.arquivada ? 'Conversa desarquivada.' : 'Conversa arquivada (só para você).') },
      estaSilenciada(p)
        ? { rotulo: 'Reativar notificações', icone: <Bell />, acao: () => void salvarPref(c, { silenciada_ate: null }, 'Notificações reativadas.') }
        : { rotulo: 'Silenciar notificações', icone: <BellOff />, sub: [
          { rotulo: 'Por 8 horas', acao: () => silenciar(8) },
          { rotulo: 'Por 1 semana', acao: () => silenciar(24 * 7) },
          { rotulo: 'Sempre', acao: () => silenciar(null) },
        ] },
      { rotulo: p.fixada ? 'Desafixar conversa' : 'Fixar conversa', icone: p.fixada ? <PinOff /> : <Pin />, acao: () => void salvarPref(c, { fixada: !p.fixada }) },
      { rotulo: p.nao_lida ? 'Marcar como lida' : 'Marcar como não lida', icone: p.nao_lida ? <MessageSquare /> : <MessageSquareDot />, acao: () => void salvarPref(c, { nao_lida: !p.nao_lida }) },
      { rotulo: p.favorita ? 'Remover dos favoritos' : 'Adicionar aos favoritos', icone: p.favorita ? <HeartOff /> : <Heart />,
        acao: () => void salvarPref(c, { favorita: !p.favorita }, p.favorita ? 'Removida dos favoritos.' : 'Adicionada aos favoritos.') },
      'sep',
      ...(evolution ? [{ rotulo: c.bloqueada ? 'Desbloquear' : 'Bloquear', icone: c.bloqueada ? <CircleSlash /> : <Ban />, perigo: !c.bloqueada, acao: () => void bloquear(c) } as ItemMenu] : []),
      { rotulo: 'Limpar conversa', icone: <CircleMinus />, acao: async () => {
        if (!await confirmar('Limpar esta conversa?\n\nAs mensagens até agora somem da SUA tela. A conversa continua na lista e as próximas mensagens aparecem normalmente. Nada é apagado do celular nem do histórico do CRM.')) return;
        void salvarPref(c, { limpa_em: new Date().toISOString() }, 'Conversa limpa.');
      } },
      { rotulo: 'Apagar conversa', icone: <Trash2 />, perigo: true, acao: async () => {
        if (!await confirmar(`Apagar a conversa com ${nomeConversa(c)}?\n\nEla sai da SUA lista e as mensagens até agora somem da sua tela. Se o contato mandar mensagem de novo, a conversa volta. Nada é apagado do celular nem do histórico do CRM.`)) return;
        const agora = new Date().toISOString();
        void salvarPref(c, { apagada_em: agora, limpa_em: agora, fixada: false, arquivada: false }, 'Conversa apagada da sua lista.');
        if (c.id === abertaId) setParams({});
      } },
    ];
    setMenu({ x: e.clientX, y: e.clientY, itens });
  };

  const criarContato = async () => {
    if (!aberta) return;
    const cfg = await carregarConfig();
    const origem = cfg.origens.find((o) => o.nome.toLowerCase() === 'whatsapp');
    const { data, error } = await crm.from('crm_contatos').insert({
      nome: aberta.nome?.trim() || telefoneBonito(aberta.telefone), telefone: aberta.telefone,
      origem_id: origem?.id ?? null, responsavel_id: aberta.responsavel_id ?? (eu || null),
    }).select('id, nome, crianca_nome').single();
    if (error || !data) { setAviso('Não foi possível cadastrar o contato.'); return; }
    await crm.from('wa_conversas').update({ contato_id: data.id }).eq('id', aberta.id);
    setConversas((l) => (l ?? []).map((c) => (c.id === aberta.id ? { ...c, contato_id: data.id, contato: data } : c)));
    setAviso('Contato cadastrado. Para entrar na pipeline, escolha a etapa em Funil.');
  };

  const abrir = (id: string) => {
    if (prefs[id]?.nao_lida) void salvarPrefs(id, { nao_lida: false }).catch(() => {});
    setNovoContato(null); setParams({ c: id });
  };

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

  // reação antiga (era gravada como mensagem solta) não vira bolha; "Limpar conversa" esconde o que veio antes
  const limpaEm = aberta ? prefs[aberta.id]?.limpa_em : null;
  const naTela = mensagens.filter((m) => m.tipo !== 'reacao' && (!limpaEm || new Date(m.criado_em_whatsapp ?? m.created_at) > new Date(limpaEm)));
  const porExterno = new Map(naTela.filter((m) => m.externo_id).map((m) => [m.externo_id as string, m]));
  const irPara = (externo: string) => {
    const alvo = porExterno.get(externo);
    const el = alvo ? document.getElementById(`msg-${alvo.id}`) : null;
    if (!el) { setAviso('A mensagem citada não está entre as carregadas.'); return; }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('cv-pisca'); setTimeout(() => el.classList.remove('cv-pisca'), 1600);
  };
  const blocos: ({ dia: string } | { m: WaMensagem })[] = [];
  let diaAnt = '';
  for (const m of naTela) {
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
              <button type="button" aria-pressed={soFavoritas} className={`cv-pil-fav ${soFavoritas ? 'sel' : ''}`} onClick={() => setSoFavoritas((v) => !v)} title="Só as favoritas"><Heart /> Favoritas</button>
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
          {(verArquivadas || arquivadas.length > 0) && !(aba === 'transferidos' && subTransf === 'historico') && (
            <button type="button" className="cv-arquivadas" onClick={() => setVerArquivadas((v) => !v)}>
              {verArquivadas ? <ArrowLeft /> : <Archive />}
              <span>{verArquivadas ? 'Voltar para as conversas' : 'Arquivadas'}</span>
              {!verArquivadas && <small>{arquivadas.length}</small>}
            </button>
          )}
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
            const p = prefs[c.id] ?? {};
            const silenciada = estaSilenciada(p);
            const limpa = !!p.limpa_em && !!c.ultima_em && new Date(c.ultima_em) <= new Date(p.limpa_em);
            return (
              <button key={c.id} type="button" className={`cv-item ${tem || p.nao_lida ? 'nao-lida' : ''} ${c.id === abertaId ? 'aberta' : ''}`}
                onClick={() => abrir(c.id)} onContextMenu={(e) => menuConversa(e, c)} title="Botão direito: arquivar, fixar, silenciar…">
                <Avatar nome={nome} foto={c.foto_path} />
                <span className="cv-item-corpo">
                  <span className="cv-item-l1">
                    <b>{nome}</b>
                    <span className="cv-item-dir">
                      <span className="cv-item-icones">
                        {c.bloqueada && <Ban className="bloq" aria-label="Bloqueado" />}
                        {silenciada && <BellOff aria-label="Silenciada" />}
                        {p.favorita && <Heart className="fav" aria-label="Favorita" />}
                        {p.fixada && <Pin className="pin" aria-label="Fixada" />}
                      </span>
                      <time>{horaLista(c.ultima_em)}</time>
                      {tem ? <span className={`cv-badge ${silenciada ? 'mudo' : ''}`}>{c.nao_lidas}</span> : p.nao_lida && <span className="cv-badge-ponto" title="Marcada como não lida" />}
                    </span>
                  </span>
                  <span className="cv-previa">{c.modo === 'ia' && <Bot className="cv-mini" aria-label="IA atendendo" />}{limpa ? '' : c.ultima_mensagem || '—'}</span>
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
      <section className={`cv-cartao cv-conversa ${arrastando ? 'arrastando' : ''}`} aria-label="Conversa"
        onDragOver={(e) => { if (mostrarConversa && canalAberta?.tipo !== 'instagram' && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setArrastando(true); } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setArrastando(false); }}
        onDrop={(e) => { if (!arrastando) return; e.preventDefault(); setArrastando(false); adicionarAnexos(Array.from(e.dataTransfer.files ?? [])); }}>
        {arrastando && <div className="cv-soltar"><Paperclip /> Solte para anexar</div>}
        {!mostrarConversa ? (
          <div className="cv-nada"><MessageCircle aria-hidden="true" /><p>Selecione uma conversa para visualizar.</p></div>
        ) : (
          <>
            <header className="cv-conv-topo">
              <button type="button" className="cv-ico-btn cv-so-celular" aria-label="Voltar para a lista" onClick={() => { setNovoContato(null); setParams({}); }}><ChevronLeft /></button>
              <Avatar nome={titulo} tam={36} foto={aberta?.foto_path} clicavel />
              <span className="cv-conv-quem"><b>{titulo}</b><small>{aberta ? telefoneBonito(aberta.telefone) : 'nova conversa'}</small></span>
              {aberta?.modo === 'ia' && <em className="cv-selo verde grande"><Bot /> IA atendendo</em>}
              {foraDaJanela && <em className="cv-selo cinza grande"><Lock /> Janela encerrada</em>}
              {!largo && <button type="button" className="cv-ico-btn borda" aria-label="Controle da conversa" title="Controle da conversa" onClick={() => setGaveta(true)}><PanelRight /></button>}
            </header>

            <div className="cv-msgs" ref={msgsRef} onScroll={aoRolar}>
              {novoContato && !aberta && <p className="cv-dia"><span>Nova conversa com {novoContato.nome}. A primeira mensagem sai {canalId ? 'por este número' : 'pelo seu número (ou o padrão da clínica)'}.</span></p>}
              {aberta && mensagens.length === 0 && <p className="cv-dia"><span>Sem mensagens ainda.</span></p>}
              {blocos.map((b, i) => {
                if ('dia' in b) return <p key={`d${i}`} className="cv-dia"><span>{b.dia}</span></p>;
                const m = b.m;
                const eu2 = m.direcao === 'saida';
                const hora = m.criado_em_whatsapp ?? m.created_at;
                const apagadaEm = m.apagada_em || apagadasLocais[m.id];
                const citada = m.citada_externo_id ? porExterno.get(m.citada_externo_id) : undefined;
                const deMimCitada = citada ? citada.direcao === 'saida' : !!m.citada_de_mim;
                return (
                  <div key={m.id} id={`msg-${m.id}`} onContextMenu={(e) => menuMensagem(e, m)}
                    className={`cv-bolha ${eu2 ? 'eu' : 'ela'} ${m.tipo === 'figurinha' && !m.texto ? 'fig' : ''} ${m.reacoes?.length ? 'com-reacao' : ''}`}>
                    {eu2 && <span className="cv-autor">{autoria(m)}</span>}
                    {m.citada_externo_id && (
                      <button type="button" className={`cv-citada ${deMimCitada ? 'minha' : ''}`} onClick={() => irPara(m.citada_externo_id as string)} title="Ir para a mensagem citada">
                        <b>{deMimCitada ? 'Você' : titulo}</b>
                        <span>{citada ? resumoMsg(citada) : m.citada_texto || 'Mensagem'}</span>
                      </button>
                    )}
                    <Midia m={m} url={m.midia_path ? urls[m.midia_path] : undefined} />
                    {m.texto && <span className="cv-texto">{formatar(m.texto)}</span>}
                    {m.transcricao && <span className="cv-transcricao" title="Transcrição automática do áudio">“{m.transcricao}”</span>}
                    <span className="cv-pe">{horaMsg(hora)}{eu2 && <Tique s={m.status} />}</span>
                    {m.editada_em && (
                      <button type="button" className="cv-nota-msg" onClick={() => setHistoricoDe(m)} title="Ver como era antes">
                        <Pencil /> Editada às {horaDia(m.editada_em, hora)}{(m.edicoes?.length ?? 0) > 0 && <b> · ver histórico</b>}
                      </button>
                    )}
                    {apagadaEm && <span className="cv-nota-msg"><Ban /> Apagada {eu2 ? '' : 'pelo contato '}às {horaDia(apagadaEm, hora)}</span>}
                    {m.status === 'erro' && m.erro && <span className="cv-msg-erro">{m.erro}</span>}
                    <Reacoes m={m} />
                  </div>
                );
              })}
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

            {respondendo && (
              <div className="cv-respondendo">
                <span>
                  <b><Reply /> Respondendo a {respondendo.direcao === 'saida' ? 'você' : titulo}</b>
                  <small>{resumoMsg(respondendo)}</small>
                </span>
                <button type="button" className="cv-ico-btn" aria-label="Cancelar resposta" title="Cancelar resposta (Esc)" onClick={() => setRespondendo(null)}><X /></button>
              </div>
            )}
            <AnexosPendentes anexos={anexos} onRemover={removerAnexo} onLimpar={limparAnexos} onEnviar={() => void enviarAnexos()} enviando={enviandoArq} />

            {gravando ? (
              <div className="cv-compor">
                <GravadorAudio key={abertaId ?? 'nova'} chave={abertaId ?? 'nova'} onCancelar={() => setGravando(false)} onEnviar={enviarAudio} onErro={setAviso} enviando={enviandoArq} />
              </div>
            ) : (
              <form className="cv-compor" onSubmit={enviar}>
                <div className="cv-ancora">
                  <button type="button" className="cv-ico-btn" aria-label="Emojis" aria-expanded={emojis} onClick={(e) => { e.stopPropagation(); setEmojis((v) => !v); }}><Smile /></button>
                  {emojis && (
                    <div className="cv-emojis" onClick={(e) => e.stopPropagation()}>
                      {EMOJIS.map((em) => <button key={em} type="button" onClick={() => { setTexto((t) => t + em); campo.current?.focus(); }}>{em}</button>)}
                    </div>
                  )}
                </div>
                {canalAberta?.tipo !== 'instagram' && (
                  <>
                    <button type="button" className="cv-ico-btn" aria-label="Anexar arquivos" title="Anexar (também dá para colar com Ctrl+V ou arrastar para a conversa)" onClick={() => arquivoRef.current?.click()}><Paperclip /></button>
                    <input ref={arquivoRef} type="file" multiple hidden onChange={(e) => { adicionarAnexos(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
                  </>
                )}
                <textarea ref={campo} rows={1} value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={teclar} onPaste={aoColar}
                  placeholder={anexos.length ? 'Adicione uma legenda (vai com o 1º anexo)…' : 'Escreva uma mensagem…'} aria-label="Mensagem" />
                {texto.trim() || anexos.length || canalAberta?.tipo === 'instagram'
                  ? <button type="submit" className="cv-enviar" aria-label="Enviar" disabled={(!texto.trim() && !anexos.length) || enviandoArq}><SendHorizontal /></button>
                  : <button type="button" className="cv-enviar" aria-label="Gravar áudio" title="Gravar áudio" onClick={() => { setErro(''); setGravando(true); }}><Mic /></button>}
              </form>
            )}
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
      <MenuContexto menu={menu} fechar={fecharMenu} />
      {historicoDe && (
        <div className="cv-gaveta-fundo centro" onClick={() => setHistoricoDe(null)}>
          <div className="cv-modal" role="dialog" aria-modal="true" aria-label="Histórico da mensagem" onClick={(e) => e.stopPropagation()}>
            <header><b>Histórico da mensagem</b><button type="button" className="cv-ico-btn" aria-label="Fechar" onClick={() => setHistoricoDe(null)}><X /></button></header>
            {!(historicoDe.edicoes?.length) && <p className="cv-dica">O WhatsApp não deixou ler o texto anterior desta edição.</p>}
            <ol className="cv-versoes">
              {(historicoDe.edicoes ?? []).map((v, i) => {
                const base = historicoDe.criado_em_whatsapp ?? historicoDe.created_at;
                return (
                  <li key={i}>
                    <p>{v.texto || <i>(sem texto)</i>}</p>
                    <small>{i === 0 ? `Original, enviada às ${horaDia(base, base)}` : `Versão ${i + 1}`} · trocada às {horaDia(v.ate, base)}</small>
                  </li>
                );
              })}
              <li className="atual">
                <p>{historicoDe.texto}</p>
                <small>Atual{historicoDe.editada_em ? ` · editada às ${horaDia(historicoDe.editada_em, historicoDe.criado_em_whatsapp ?? historicoDe.created_at)}` : ''}</small>
              </li>
            </ol>
          </div>
        </div>
      )}
    </div>
  );
};

// ------------------------------------------------------------------ painel "Controle da conversa"
type Evento = { id: string; tipo: string; texto: string | null; autor_id: string | null; created_at: string };
type Tarefa = { id: string; titulo: string; prazo: string | null; concluida_em: string | null };
type Consulta = { id: string; inicio: string; tipo: string; status: string; confirmada_em: string | null; marcada_por: string | null };
type Programada = { id: string; texto: string; enviar_em: string; status: 'pendente' | 'enviada' | 'cancelada' | 'erro'; erro: string | null };

const Secao = ({ titulo, icone, aberta = false, children, n, abrir }: { titulo: string; icone: ReactNode; aberta?: boolean; children: ReactNode; n?: number; abrir?: number }) => {
  const [a, setA] = useState(aberta);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { if (abrir) { setA(true); setTimeout(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50); } }, [abrir]);
  return (
    <section ref={ref} className={`cv-secao ${a ? 'aberta' : ''}`}>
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
  const [contato, setContato] = useState<CrmContato | null>(null);
  const [etapas, setEtapas] = useState<CrmEtapa[]>([]);
  const [funis, setFunis] = useState<CrmFunil[]>([]);
  const [origens, setOrigens] = useState<CrmOrigem[]>([]);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [consultas, setConsultas] = useState<Consulta[]>([]);
  const [leads, setLeads] = useState<MetaLead[]>([]);
  const [programadas, setProgramadas] = useState<Programada[]>([]);
  const [audios, setAudios] = useState<{ id: string; transcricao: string | null; created_at: string; direcao: string }[]>([]);
  const [tipos, setTipos] = useState<GesTipoConsulta[]>([]);
  const [nota, setNota] = useState('');
  const [tarefa, setTarefa] = useState('');
  const [prazo, setPrazo] = useState('');
  const [etq, setEtq] = useState('');
  const [menuConsulta, setMenuConsulta] = useState(false);
  const [agendar, setAgendar] = useState<{ data: string; hora: string; tipo: string } | null>(null);
  const [verConsultas, setVerConsultas] = useState(0);
  const [progOn, setProgOn] = useState(false);
  const [progTexto, setProgTexto] = useState('');
  const [progQuando, setProgQuando] = useState('');
  const [verHistProg, setVerHistProg] = useState(false);

  const recarregar = useCallback(async () => {
    if (!contatoId) { setContato(null); setEventos([]); setTarefas([]); setConsultas([]); setLeads([]); }
    const [ct, e, t, c, l] = contatoId ? await Promise.all([
      crm.from('crm_contatos').select('*').eq('id', contatoId).maybeSingle(),
      crm.from('crm_eventos').select('id, tipo, texto, autor_id, created_at').eq('contato_id', contatoId).order('created_at', { ascending: false }).limit(50),
      crm.from('crm_tarefas').select('id, titulo, prazo, concluida_em').eq('contato_id', contatoId).order('concluida_em', { ascending: true, nullsFirst: true }).order('prazo', { ascending: true }).limit(30),
      crm.from('crm_consultas').select('id, inicio, tipo, status, confirmada_em, marcada_por').eq('contato_id', contatoId).order('inicio', { ascending: false }).limit(10),
      crm.from('meta_leads').select('*').eq('contato_id', contatoId).order('created_at', { ascending: false }),
    ]) : [{ data: null }, { data: [] }, { data: [] }, { data: [] }, { data: [] }];
    setContato((ct.data ?? null) as CrmContato | null);
    setEventos((e.data ?? []) as Evento[]); setTarefas((t.data ?? []) as Tarefa[]); setConsultas((c.data ?? []) as Consulta[]); setLeads((l.data ?? []) as MetaLead[]);
    if (conversa) {
      const [p, a] = await Promise.all([
        crm.from('wa_programadas').select('id, texto, enviar_em, status, erro').eq('conversa_id', conversa.id).order('enviar_em', { ascending: false }).limit(30),
        crm.from('wa_mensagens').select('id, transcricao, created_at, direcao').eq('conversa_id', conversa.id).eq('tipo', 'audio').order('created_at', { ascending: false }).limit(20),
      ]);
      setProgramadas((p.data ?? []) as Programada[]); setAudios(a.data ?? []);
    } else { setProgramadas([]); setAudios([]); }
  }, [contatoId, conversa?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void recarregar(); }, [recarregar]);
  useEffect(() => {
    void carregarConfig().then((cfg) => { setEtapas(cfg.etapas); setFunis(cfg.funis); setOrigens(cfg.origens); });
    void carregarTiposConsulta().then(setTipos);
  }, []);
  useEffect(() => {
    if (!menuConsulta) return;
    const f = () => setMenuConsulta(false);
    document.addEventListener('click', f);
    return () => document.removeEventListener('click', f);
  }, [menuConsulta]);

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
    const t = tarefa.trim() || 'Tarefa'; if (!contatoId) return;
    const { error } = await crm.from('crm_tarefas').insert({ titulo: t, contato_id: contatoId, prazo: prazo ? new Date(prazo).toISOString() : null, responsavel_id: eu });
    if (error) { avisar('Não foi possível criar a tarefa.'); return; }
    setTarefa(''); setPrazo(''); avisar('Tarefa criada.'); void recarregar();
  };
  const concluir = async (t: Tarefa) => {
    setTarefas((l) => l.map((x) => (x.id === t.id ? { ...x, concluida_em: t.concluida_em ? null : new Date().toISOString() } : x)));
    await crm.from('crm_tarefas').update({ concluida_em: t.concluida_em ? null : new Date().toISOString() }).eq('id', t.id);
    void recarregar();
  };
  const addEtq = () => {
    if (!conversa) return;
    const t = etq.trim().slice(0, 24); const atual = conversa.etiquetas ?? [];
    if (t && !atual.includes(t)) void mudar(conversa, { etiquetas: [...atual, t] });
    setEtq('');
  };
  const moverEtapa = async (etapaId: string) => {
    if (!contato || etapaId === (contato.etapa_id ?? '')) return;
    const antes = contato; const nova = etapas.find((x) => x.id === etapaId) ?? null;
    setContato({ ...contato, funil_id: nova?.funil_id ?? null, etapa_id: nova?.id ?? null });
    const { error } = await crm.from('crm_contatos').update(await patchDaEtapa(nova)).eq('id', contato.id);
    if (error) { setContato(antes); avisar('Não foi possível mudar o funil.'); return; }
    avisar(nova ? `Na pipeline, em ${nova.nome}.` : 'Saiu da pipeline.'); void recarregar();
  };
  const abrirAgendar = () => {
    const d = new Date(Date.now() + 86_400_000);
    const ja = consultas.some((c) => c.status === 'realizada');
    setAgendar({ data: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, hora: '09:00', tipo: ja ? 'retorno' : 'primeira' });
  };
  const salvarConsulta = async () => {
    if (!agendar || !contatoId) return;
    const t = tipos.find((x) => x.codigo === agendar.tipo);
    const prof = pessoas.find((p) => p.papel === 'admin' && /sabrine/i.test(p.nome))?.user_id ?? eu;
    const { error } = await crm.from('crm_consultas').insert({
      contato_id: contatoId, profissional_id: prof, tipo: agendar.tipo, duracao_min: t?.duracao_min ?? 60, marcada_por: 'equipe',
      inicio: new Date(`${agendar.data}T${agendar.hora}:00`).toISOString(),
    });
    if (error) { avisar('Não foi possível marcar a consulta.'); return; }
    await avancarEtapaPara(contatoId, /consulta agendada/i);
    setAgendar(null); setVerConsultas((n) => n + 1); avisar('Consulta marcada na Agenda.'); void recarregar();
  };
  const programar = async () => {
    if (!conversa || !progTexto.trim() || !progQuando) return;
    const quandoD = new Date(progQuando);
    if (quandoD.getTime() < Date.now()) { avisar('Escolha um horário no futuro.'); return; }
    const { error } = await crm.from('wa_programadas').insert({ conversa_id: conversa.id, contato_id: contatoId, texto: progTexto.trim(), enviar_em: quandoD.toISOString(), criado_por: eu });
    if (error) { avisar('Não foi possível programar a mensagem.'); return; }
    setProgTexto(''); setProgQuando(''); setProgOn(false); avisar('Mensagem programada.'); void recarregar();
  };
  const cancelarProg = async (p: Programada) => {
    setProgramadas((l) => l.map((x) => (x.id === p.id ? { ...x, status: 'cancelada' } : x)));
    const { error } = await crm.from('wa_programadas').update({ status: 'cancelada' }).eq('id', p.id);
    if (error) { avisar('Não foi possível cancelar.'); void recarregar(); }
  };

  const proxima = [...consultas].reverse().find((c) => c.status === 'agendada' && new Date(c.inicio) > new Date());
  const diaLocal = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const notas = eventos.filter((e) => e.tipo === 'nota');
  const registros = eventos.filter((e) => e.tipo !== 'nota');
  const resolvida = conversa?.situacao === 'resolvida';
  const etapa = etapas.find((x) => x.id === contato?.etapa_id);
  const funisVisiveis = funis.filter((x) => !x.arquivado || x.id === contato?.funil_id);
  const etapasDe = (funil: string) => etapas.filter((x) => x.funil_id === funil).sort((a, b) => a.ordem - b.ordem);
  const origem = contato ? origemDe(contato, origens).nome : null;
  const pendentes = programadas.filter((p) => p.status === 'pendente');
  const nomeTipo = (t: string) => tipos.find((x) => x.codigo === t)?.nome ?? (t === 'primeira' ? 'Primeira consulta' : t);
  const STATUS_C: Record<string, string> = { agendada: 'Agendada', realizada: 'Realizada', cancelada: 'Cancelada', faltou: 'Não compareceu' };
  const tel = contato?.telefone || conversa?.telefone || null;

  return (
    <div className="cv-ctrl">
      <div className="cv-ctrl-cab">
        <div className="cv-ctrl-quem">
          <Avatar nome={titulo} tam={44} foto={conversa?.foto_path} clicavel />
          <span>
            <b>{titulo}</b>
            <span className="cv-ctrl-selos">
              {etapa && <em className="cv-selo cv-selo-etapa">{etapa.nome}</em>}
              <CanalSelo tipo={canal?.tipo} />
              {origem && <em className="cv-selo azul">{origem}</em>}
            </span>
          </span>
        </div>
        {tel && <p className="cv-ctrl-tel"><Phone aria-hidden="true" /> {telefoneBonito(tel)}</p>}
        {contato?.email && <p className="cv-ctrl-tel"><Mail aria-hidden="true" /> {contato.email}</p>}
        {contato?.crianca_nome && <p className="cv-ctrl-tel"><UserRound aria-hidden="true" /> Criança: {contato.crianca_nome}</p>}

        {contatoId && (
          <div className="cv-ctrl-botoes">
            <LinkFicha className="cv-btn largo" id={contatoId}><UserRound /> {etapa ? 'Abrir ficha do lead' : 'Abrir ficha'}</LinkFicha>
            {tel && <a className="cv-btn largo" href={`tel:+${String(tel).replace(/\D/g, '')}`}><PhoneCall /> Iniciar ligação</a>}
            <div className="cv-ancora" onClick={(e) => e.stopPropagation()}>
              <button type="button" className="cv-btn largo" aria-expanded={menuConsulta} onClick={() => setMenuConsulta((v) => !v)}>
                <CalendarCheck /> Consulta <ChevronDown className="cv-dir" />
              </button>
              {menuConsulta && (
                <div className="cv-menu">
                  <button type="button" onClick={() => { setMenuConsulta(false); abrirAgendar(); }}><CalendarCheck /> Agendar consulta</button>
                  <button type="button" onClick={() => { setMenuConsulta(false); setVerConsultas((n) => n + 1); }}><CalendarDays /> Ver consultas</button>
                </div>
              )}
            </div>
            {agendar && (
              <div className="cv-mini-form">
                <div className="cv-linha-add">
                  <input className="cv-campo" type="date" value={agendar.data} onChange={(e) => setAgendar({ ...agendar, data: e.target.value })} aria-label="Dia" />
                  <input className="cv-campo" type="time" step={900} value={agendar.hora} onChange={(e) => setAgendar({ ...agendar, hora: e.target.value })} aria-label="Hora" />
                </div>
                <select className="cv-campo" value={agendar.tipo} onChange={(e) => setAgendar({ ...agendar, tipo: e.target.value })} aria-label="Tipo de consulta">
                  {(tipos.length ? tipos.filter((x) => x.ativo) : [{ codigo: 'primeira', nome: 'Primeira consulta' }, { codigo: 'retorno', nome: 'Retorno' }] as GesTipoConsulta[])
                    .map((x) => <option key={x.codigo} value={x.codigo}>{x.nome}{x.valor != null ? ` · R$ ${Number(x.valor).toLocaleString('pt-BR')}` : ''}</option>)}
                </select>
                <div className="cv-linha-add">
                  <button type="button" className="cv-btn" onClick={() => setAgendar(null)}>Cancelar</button>
                  <button type="button" className="cv-btn escuro" onClick={() => void salvarConsulta()}>Marcar</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {conversa && (
        <Secao titulo="Ações da conversa" icone={<CircleCheck />} aberta>
          <button type="button" className={`cv-btn largo ${resolvida ? '' : 'escuro'}`}
            onClick={() => void mudar(conversa, resolvida ? { situacao: 'aberta' } : { situacao: 'resolvida', transferida_em: null }, resolvida ? 'Conversa reaberta.' : 'Conversa resolvida.')}>
            {resolvida ? <RotateCcw /> : <CircleCheck />} {resolvida ? 'Reabrir conversa' : 'Resolver conversa'}
          </button>
          {conversa.contato_id
            ? <LinkFicha className="cv-btn largo" id={conversa.contato_id}><UserPlus /> Editar contato</LinkFicha>
            : <button type="button" className="cv-btn largo" onClick={() => void criarContato()}><UserPlus /> Cadastrar contato</button>}
          <label className="cv-btn largo cv-select">
            <UserCog />
            <select value={conversa.responsavel_id ?? ''} onChange={(e) => void transferir(conversa, e.target.value || null)} aria-label="Agente (transferir)">
              <option value="">Transferir para um agente</option>
              {pessoas.map((p) => <option key={p.user_id} value={p.user_id}>Agente: {p.nome}{p.user_id === eu ? ' (eu)' : ''} · {PAPEL[p.papel] ?? p.papel}</option>)}
            </select>
          </label>
          {conversa.responsavel_id !== eu && <button type="button" className="cv-link" onClick={() => void transferir(conversa, eu)}>Atribuir para mim</button>}
          {contato && funisVisiveis.length > 0 && (
            <label className="cv-btn largo cv-select">
              <Columns3 />
              <select value={contato.etapa_id ?? ''} onChange={(e) => void moverEtapa(e.target.value)} aria-label="Funil (mover etapa)">
                <option value="">Funil: Nenhum</option>
                {funisVisiveis.length === 1
                  ? etapasDe(funisVisiveis[0].id).map((x) => <option key={x.id} value={x.id}>Funil: {x.nome}</option>)
                  : funisVisiveis.map((f) => <optgroup key={f.id} label={f.nome}>{etapasDe(f.id).map((x) => <option key={x.id} value={x.id}>Funil: {x.nome}</option>)}</optgroup>)}
              </select>
            </label>
          )}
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

      <Secao titulo="Agenda" icone={<CalendarDays />} abrir={verConsultas} n={consultas.filter((c) => new Date(c.inicio) > new Date() && c.status !== 'cancelada').length}>
        {!contatoId ? <p className="cv-dica">Cadastre o contato para ver as consultas.</p> : consultas.length === 0 ? <p className="cv-dica">Nenhuma consulta marcada.</p> : (
          <ul className="cv-lista-mini">
            {consultas.map((c) => (
              <li key={c.id}><b>{quando(c.inicio)}</b>
                <span>{nomeTipo(c.tipo)} · {c.status === 'agendada' && c.confirmada_em ? 'Confirmada' : STATUS_C[c.status] ?? c.status}{c.marcada_por === 'ia' ? ' · pela IA' : ''}</span>
              </li>
            ))}
          </ul>
        )}
        <Link className="cv-link" to={proxima ? `/crm/agenda?dia=${diaLocal(proxima.inicio)}` : '/crm/agenda'}><CalendarDays className="cv-mini" /> Abrir a Agenda</Link>
      </Secao>

      <Secao titulo="Registros" icone={<PhoneCall />} n={registros.length}>
        {!contatoId ? <p className="cv-dica">Vincule um contato para registrar.</p> : (
          <>
            <button type="button" className="cv-btn largo escuro centro" onClick={() => void registrarContato()}><PhoneCall /> Registrar contato agora</button>
            {registros.length === 0 ? <p className="cv-dica">Nenhum registro ainda. Clique quando falar com o lead.</p> : (
              <ul className="cv-lista-mini">
                {registros.slice(0, 15).map((e) => <li key={e.id}><span>{e.autor_id ? <b>{primeiro(nomePessoa(e.autor_id))}</b> : 'Sistema'} · {e.texto ?? e.tipo}</span><small>{quando(e.created_at)}</small></li>)}
              </ul>
            )}
          </>
        )}
      </Secao>

      <Secao titulo="Formulário" icone={<ClipboardList />} n={leads.length}>
        {!contatoId ? <p className="cv-dica">Conversa sem contato vinculado.</p> : leads.length === 0 ? <p className="cv-dica">Este contato não veio de um formulário de anúncio.</p> : leads.map((l) => (
          <div key={l.id} className="cv-form-resp">
            <small>{quando(l.criado_em_meta ?? l.created_at)}{l.form_nome ? ` · ${l.form_nome}` : ''}{l.campanha_nome ? ` · ${l.campanha_nome}` : ''}</small>
            <dl className="cv-info">{l.respostas.map((r, i) => <Fragment key={i}><dt>{r.campo}</dt><dd>{r.valor}</dd></Fragment>)}</dl>
          </div>
        ))}
      </Secao>

      <Secao titulo="Notas" icone={<NotebookPen />} n={notas.length}>
        {!contatoId ? <p className="cv-dica">Vincule um contato para adicionar notas.</p> : (
          <>
            <textarea className="cv-area" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Escreva uma nota interna…" aria-label="Nota interna" />
            <button type="button" className="cv-btn largo centro" disabled={!nota.trim()} onClick={() => void salvarNota()}>Adicionar nota</button>
            <ul className="cv-lista-mini">
              {notas.slice(0, 10).map((e) => <li key={e.id}><span>{e.texto}</span><small>{primeiro(nomePessoa(e.autor_id) || 'Equipe')} · {quando(e.created_at)}</small></li>)}
            </ul>
          </>
        )}
      </Secao>

      {conversa && (
        <Secao titulo="Follow-up" icone={<Send />} n={pendentes.length}>
          <div className="cv-caixa">
            <label className="cv-check"><input type="checkbox" checked={progOn} onChange={(e) => setProgOn(e.target.checked)} /> <span><Send className="cv-mini" /> Mandar mensagem programada</span></label>
            {progOn && (
              <>
                <textarea className="cv-area" rows={3} value={progTexto} onChange={(e) => setProgTexto(e.target.value)} placeholder="Mensagem que será enviada ao contato…" aria-label="Mensagem programada" />
                <span className="cv-dica">Enviar em:</span>
                <input className="cv-campo" type="datetime-local" value={progQuando} onChange={(e) => setProgQuando(e.target.value)} aria-label="Enviar em" />
                <button type="button" className="cv-btn largo escuro centro" disabled={!progTexto.trim() || !progQuando} onClick={() => void programar()}><Send /> Agendar envio</button>
              </>
            )}
            {pendentes.length > 0 && (
              <ul className="cv-lista-mini">
                <li className="cv-dica">Programadas</li>
                {pendentes.map((p) => (
                  <li key={p.id} className="cv-prog"><Clock className="cv-mini" /><span>{p.texto}<small>{quando(p.enviar_em)}</small></span>
                    <button type="button" className="cv-ico-btn" aria-label="Cancelar" onClick={() => void cancelarProg(p)}><Trash2 /></button>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="cv-link centro" onClick={() => setVerHistProg((v) => !v)}><History className="cv-mini" /> {verHistProg ? 'Esconder histórico' : 'Ver histórico de programadas'}</button>
            {verHistProg && (programadas.filter((p) => p.status !== 'pendente').length === 0 ? <p className="cv-dica">Nada no histórico.</p> : (
              <ul className="cv-lista-mini">
                {programadas.filter((p) => p.status !== 'pendente').map((p) => (
                  <li key={p.id}><span>{p.texto}</span><small>{quando(p.enviar_em)} · {p.status === 'enviada' ? 'enviada' : p.status === 'cancelada' ? 'cancelada' : `erro: ${p.erro ?? ''}`}</small></li>
                ))}
              </ul>
            ))}
          </div>
        </Secao>
      )}

      <Secao titulo="Tarefas" icone={<CircleCheck />} n={tarefas.filter((t) => !t.concluida_em).length}>
        {!contatoId ? <p className="cv-dica">Vincule um contato para criar tarefas.</p> : (
          <>
            <input className="cv-campo" value={tarefa} onChange={(e) => setTarefa(e.target.value)} placeholder="Título (opcional)" aria-label="Nova tarefa" />
            <div className="cv-linha-add">
              <input className="cv-campo" type="datetime-local" value={prazo} onChange={(e) => setPrazo(e.target.value)} aria-label="Prazo" />
              <button type="button" className="cv-btn" onClick={() => void criarTarefa()}>Adicionar</button>
            </div>
            <ul className="cv-lista-mini">
              {tarefas.map((t) => (
                <li key={t.id} className={t.concluida_em ? 'feita' : ''}>
                  <label className="cv-check"><input type="checkbox" checked={!!t.concluida_em} onChange={() => void concluir(t)} /> <span>{t.titulo}</span></label>
                  {t.prazo && <small>Prazo: {quando(t.prazo)}</small>}
                </li>
              ))}
            </ul>
          </>
        )}
      </Secao>

      {conversa && (
        <Secao titulo="Ligações & transcrições" icone={<PhoneCall />} n={audios.length}>
          {audios.length === 0 ? <p className="cv-dica">Nenhum áudio nesta conversa ainda. Os áudios da família são transcritos sozinhos e aparecem aqui.</p> : (
            <ul className="cv-lista-mini">
              {audios.map((a) => (
                <li key={a.id}><span><b>{a.direcao === 'entrada' ? 'Família' : 'Clínica'}</b> · {a.transcricao ? `“${a.transcricao}”` : 'áudio sem transcrição'}</span><small>{quando(a.created_at)}</small></li>
              ))}
            </ul>
          )}
          {tel && <a className="cv-btn largo centro" href={`tel:+${String(tel).replace(/\D/g, '')}`}><PhoneCall /> Iniciar ligação</a>}
        </Secao>
      )}

      {conversa && (
        <Secao titulo="Informação da conversa" icone={<Info />}>
          <dl className="cv-info">
            <dt>Telefone</dt><dd>{telefoneBonito(conversa.telefone)}</dd>
            <dt>Origem</dt><dd>{origem ?? '—'}</dd>
            <dt>Status</dt><dd>{resolvida ? 'Resolvida' : conversa.transferida_em ? `Transferida por ${primeiro(nomePessoa(conversa.transferida_por))}` : 'Aberta'}</dd>
            <dt>Agente IA</dt><dd>{conversa.modo === 'ia' ? 'Ativado' : 'Desativado'}</dd>
            <dt>Agente</dt><dd>{conversa.responsavel_id ? nomePessoa(conversa.responsavel_id) : 'Sem responsável'}</dd>
            <dt>Conexão</dt><dd>{canal?.nome ?? '—'}</dd>
            {conversa.created_at && <><dt>Criada em</dt><dd>{quando(conversa.created_at)}</dd></>}
          </dl>
        </Secao>
      )}

      {conversa && (
        <div className="cv-ia">
          <span><Bot /> <b>Agente IA</b><small>{conversa.modo === 'ia' ? 'Ativado nesta conversa' : 'Desativado'}</small></span>
          <label className="eqw-chave"><input type="checkbox" checked={conversa.modo === 'ia'} onChange={(e) => void mudar(conversa, { modo: e.target.checked ? 'ia' : 'humano' }, e.target.checked ? 'Agente IA ativado.' : 'Agente IA desativado.')} /><i aria-hidden="true" /></label>
          <p>Ligar aqui ativa a IA nesta conversa. O comportamento é definido por número em Equipe › WhatsApp › IA. <Link to={`/crm/simulador-ia?canal=${conversa.canal_id}`}>Testar no simulador</Link></p>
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
