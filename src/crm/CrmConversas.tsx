// CRM · Conversas (WhatsApp por QR code, API oficial da Meta e Instagram), no visual PADRÃO do inbox do CRM Solvenza,
// adaptado à clínica: lista | conversa | controle da conversa (fixo em telas largas, gaveta nas menores).
//  * Entrada (sem responsável) / Abertas / Transferidos / Resolvidas; Minhas | Todas; filtro de agente (administração)
//  * responder ou "Assumir" tira da Entrada; transferir (com histórico); resolver/reabrir; etiquetas
//  * Agente IA por conversa; autoria das mensagens (IA / Nome · CRM / Celular)
//  * painel: ficha, Agenda (consultas do contato), registros, notas e tarefas do contato
// Sem tempo real no servidor: a lista se atualiza a cada 8 s e a conversa aberta a cada 4 s.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { LinkFicha } from './fichaLink';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle, ArrowDown, Bot, CalendarCheck, CalendarDays, Check, CheckCheck, ChevronDown, ChevronLeft, CircleCheck, ClipboardList, Clock,
  Columns3, History, Info, KeyRound, ListTodo, Lock, Mail, MessageCircle, MessageCirclePlus, NotebookPen, PanelRight, Phone, PhoneCall,
  RotateCcw, Search, Send, SendHorizontal, Smartphone, Smile, Tag, Trash2, UserCircle2, UserCog, UserPlus, UserRound, X,
} from 'lucide-react';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { carregarMinhasCaixas } from './waPessoa';
import {
  avancarEtapaPara, carregarConfig, carregarPessoas, carregarTiposConsulta, chamarFuncao, crm, telefoneBonito,
  type CrmContato, type CrmEtapa, type CrmOrigem, type CrmPessoa, type GesTipoConsulta, type MetaLead, type WaCanal, type WaConversa, type WaMensagem,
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
    void carregarConfig().then((cfg) => { setEtapas(cfg.etapas); setOrigens(cfg.origens); });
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
    if (!contato || etapaId === contato.etapa_id) return;
    const antes = contato;
    setContato({ ...contato, etapa_id: etapaId });
    const { error } = await crm.from('crm_contatos').update({ etapa_id: etapaId }).eq('id', contato.id);
    if (error) { setContato(antes); avisar('Não foi possível mudar a etapa.'); return; }
    avisar(`Etapa: ${etapas.find((x) => x.id === etapaId)?.nome ?? ''}`); void recarregar();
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
  const etapasDoFunil = etapas.filter((x) => x.funil_id === contato?.funil_id).sort((a, b) => a.ordem - b.ordem);
  const origem = origens.find((o) => o.id === contato?.origem_id)?.nome ?? null;
  const pendentes = programadas.filter((p) => p.status === 'pendente');
  const nomeTipo = (t: string) => tipos.find((x) => x.codigo === t)?.nome ?? (t === 'primeira' ? 'Primeira consulta' : t);
  const STATUS_C: Record<string, string> = { agendada: 'Agendada', realizada: 'Realizada', cancelada: 'Cancelada', faltou: 'Não compareceu' };
  const tel = contato?.telefone || conversa?.telefone || null;

  return (
    <div className="cv-ctrl">
      <div className="cv-ctrl-cab">
        <div className="cv-ctrl-quem">
          <Avatar nome={titulo} tam={44} />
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
            <LinkFicha className="cv-btn largo" id={contatoId}><UserRound /> Abrir ficha do lead</LinkFicha>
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
            ? <Link className="cv-btn largo" to={`/crm/contatos/${conversa.contato_id}`}><UserPlus /> Editar contato</Link>
            : <button type="button" className="cv-btn largo" onClick={() => void criarContato()}><UserPlus /> Cadastrar contato</button>}
          <label className="cv-btn largo cv-select">
            <UserCog />
            <select value={conversa.responsavel_id ?? ''} onChange={(e) => void transferir(conversa, e.target.value || null)} aria-label="Agente (transferir)">
              <option value="">Transferir para um agente</option>
              {pessoas.map((p) => <option key={p.user_id} value={p.user_id}>Agente: {p.nome}{p.user_id === eu ? ' (eu)' : ''} · {PAPEL[p.papel] ?? p.papel}</option>)}
            </select>
          </label>
          {conversa.responsavel_id !== eu && <button type="button" className="cv-link" onClick={() => void transferir(conversa, eu)}>Atribuir para mim</button>}
          {contato && etapasDoFunil.length > 0 && (
            <label className="cv-btn largo cv-select">
              <Columns3 />
              <select value={contato.etapa_id} onChange={(e) => void moverEtapa(e.target.value)} aria-label="Funil (mover etapa)">
                {etapasDoFunil.map((x) => <option key={x.id} value={x.id}>Funil: {x.nome}</option>)}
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
