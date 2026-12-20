// CRM · Conversas (WhatsApp por QR code, API oficial da Meta e Instagram) no modelo do inbox do CRM Solvenza,
// visual "WhatsApp Web": lista | conversa | dados da conversa.
//  * abas: Entrada (sem responsável), Tudo, Não lidas, Favoritas, Transferidos, Resolvidas; Minhas | Todas; Arquivadas
//  * clique direito na conversa: arquivar, fixar (até 3), silenciar, favoritar, marcar lida/não lida
//  * responder ou "Assumir" tira da Entrada; transferir para alguém da equipe (com histórico); resolver/reabrir
//  * Agente IA por conversa (modo IA/humano); autoria das mensagens (Nome · CRM / Celular / IA)
// Sem tempo real no servidor: a lista se atualiza a cada 8 s e a conversa aberta a cada 4 s.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent as ME, type ReactNode } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle, Archive, ArrowDown, ArrowLeft, BellOff, Bot, Check, CheckCheck, Clock, EllipsisVertical, FlaskConical,
  MessageCirclePlus, Moon, Pin, Search, SendHorizontal, Settings, Smile, Star, Sun, UserRound, X,
} from 'lucide-react';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { carregarMinhasCaixas } from './waPessoa';
import {
  carregarConfig, carregarPessoas, chamarFuncao, crm, telefoneBonito,
  type CrmContato, type CrmPessoa, type WaCanal, type WaConversa, type WaMensagem,
} from './crmClient';

const SELECT_CONV = '*, contato:crm_contatos(id, nome, crianca_nome)';
const JANELA_MS = 24 * 60 * 60 * 1000;
const SEMPRE = '2999-12-31T00:00:00Z';
const EMOJIS = '😀 😃 😄 😁 😊 🙂 😉 😍 🥰 😘 😅 😂 🤗 🤔 😌 😴 😢 😭 😮 😱 🙏 👏 👍 👎 👌 ✌️ 🤞 💪 👋 🤝 ❤️ 💚 💛 💙 💜 🧡 ✨ 🌟 🎉 🎈 🍎 🍌 🍓 🥕 🥦 🍚 🥛 🧃 🍽️ ✅ ❌ ⚠️ 📅 ⏰ 📍 📞 💬 👶 👧 👦 👩 👨'.split(' ');

type Filtro = 'whatsapp' | 'meta' | 'instagram';
const TIPOS: Record<Filtro, string[]> = { whatsapp: ['evolution', 'meta'], meta: ['meta'], instagram: ['instagram'] };
const TITULOS: Record<Filtro, string> = { whatsapp: 'Conversas', meta: 'WhatsApp Meta', instagram: 'Instagram Chat' };
const LINK_CONFIG: Record<Filtro, [string, string]> = {
  whatsapp: ['/crm/config/equipe', 'Configurações › Equipe › WhatsApp'],
  meta: ['/crm/whatsapp-meta/config', 'WhatsApp Meta › Configurações'],
  instagram: ['/crm/instagram/config', 'Instagram Chat › Configurações'],
};
type Aba = 'entrada' | 'tudo' | 'nao_lidas' | 'favoritas' | 'transferidos' | 'resolvidas';
type Transf = { id: string; conversa_id: string; de_id: string | null; para_id: string | null; nome: string | null; created_at: string };

// ------------------------------------------------------------------ utilidades
const horaLista = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso); const hoje = new Date(); const ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
  if (d.toDateString() === hoje.toDateString()) return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === ontem.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};
const horaMsg = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const diaMsg = (iso: string) => {
  const d = new Date(iso); const hoje = new Date(); const ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
  if (d.toDateString() === hoje.toDateString()) return 'Hoje';
  if (d.toDateString() === ontem.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
};
const iniciais = (nome: string) => nome.replace(/[^\p{L}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';
const corDe = (s: string) => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 360; return `hsl(${h} 45% 45%)`; };
const silenciada = (c: WaConversa) => !!c.silenciada_ate && new Date(c.silenciada_ate).getTime() > Date.now();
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
  if (!m.midia_path) return m.tipo !== 'texto' && !m.texto ? <i className="wz-msg-tipo">[{m.tipo}]</i> : null;
  if (!url) return <i className="wz-msg-tipo">carregando {m.tipo}…</i>;
  if (m.tipo === 'imagem' || m.tipo === 'figurinha') return <a href={url} target="_blank" rel="noreferrer"><img className="wz-msg-img" src={url} alt="Imagem" loading="lazy" /></a>;
  if (m.tipo === 'audio') return <audio className="wz-msg-audio" controls src={url} preload="none" />;
  if (m.tipo === 'video') return <video className="wz-msg-img" controls src={url} preload="metadata" />;
  return <a className="wz-msg-doc" href={url} target="_blank" rel="noreferrer">📄 {m.midia_nome ?? 'Abrir documento'}</a>;
};

const Tique = ({ s }: { s: string }) => {
  if (s === 'pendente') return <Clock className="wz-tique" aria-label="enviando" />;
  if (s === 'erro') return <AlertCircle className="wz-tique erro" aria-label="não enviada" />;
  if (s === 'lida') return <CheckCheck className="wz-tique lida" aria-label="lida" />;
  if (s === 'entregue') return <CheckCheck className="wz-tique" aria-label="entregue" />;
  return <Check className="wz-tique" aria-label="enviada" />;
};

const Avatar = ({ nome, tam = 48 }: { nome: string; tam?: number }) => (
  <span className="wz-ava" style={{ width: tam, height: tam, background: corDe(nome), fontSize: tam * 0.36 }} aria-hidden="true">{iniciais(nome)}</span>
);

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
  const [aba, setAba] = useState<Aba>('tudo');
  const [escopo, setEscopo] = useState<'minhas' | 'todas'>(ehAdmin ? 'todas' : 'minhas');
  const [verArquivadas, setVerArquivadas] = useState(false);
  const [subTransf, setSubTransf] = useState<'ativos' | 'historico'>('ativos');
  const [historico, setHistorico] = useState<Transf[] | null>(null);
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [novoContato, setNovoContato] = useState<CrmContato | null>(null);
  const [painel, setPainel] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; c: WaConversa } | null>(null);
  const [engrenagem, setEngrenagem] = useState(false);
  const [emojis, setEmojis] = useState(false);
  const [nova, setNova] = useState(false);
  const [tema, setTema] = useState<'claro' | 'escuro'>(() => (localStorage.getItem('crm:wz-tema') === 'escuro' ? 'escuro' : 'claro'));
  const [novas, setNovas] = useState(0);
  const [longe, setLonge] = useState(false);
  const msgsRef = useRef<HTMLDivElement>(null);
  const pertoDoFim = useRef(true);
  const ultimaQtd = useRef(0);
  const campo = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { localStorage.setItem('crm:wz-tema', tema); }, [tema]);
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

  // vindo da ficha do contato (ou de "Nova conversa"): abre a conversa dele ou prepara uma nova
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
    el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 4 * 22 + 20)}px`;
  }, [texto]);

  useEffect(() => {
    if (aba !== 'transferidos' || subTransf !== 'historico') return;
    void crm.from('wa_transferencias').select('*').order('created_at', { ascending: false }).limit(200)
      .then(({ data }: { data: Transf[] | null }) => setHistorico(data ?? []));
  }, [aba, subTransf]);

  useEffect(() => {
    const fechar = () => { setMenu(null); setEngrenagem(false); setEmojis(false); };
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { fechar(); setNova(false); } };
    window.addEventListener('click', fechar); window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('click', fechar); window.removeEventListener('keydown', esc); };
  }, []);
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(''), 3500); return () => clearTimeout(t); }, [aviso]);

  const canalPor = useMemo(() => Object.fromEntries((canais ?? []).map((c) => [c.id, c])), [canais]);
  const aberta = (conversas ?? []).find((c) => c.id === abertaId) ?? null;
  const canalAberta = aberta ? canalPor[aberta.canal_id] : null;
  const foraDaJanela = canalAberta?.tipo === 'meta'
    && (!aberta?.ultima_entrada_em || Date.now() - new Date(aberta.ultima_entrada_em).getTime() > JANELA_MS);

  // ---------------------------------------------------------------- abas
  const ativa = (c: WaConversa) => (c.situacao ?? 'aberta') !== 'resolvida';
  const naEntrada = (c: WaConversa) => ativa(c) && !c.responsavel_id && !c.arquivada;
  const passaDono = (c: WaConversa) => escopo === 'todas' || c.responsavel_id === eu;
  // quem não é admin não vê conversa que é de outra pessoa (fora da caixa de um número em que ela atende)
  const visiveis = useMemo(() => (conversas ?? []).filter((c) => ehAdmin || !!canalId || !c.responsavel_id || c.responsavel_id === eu), [conversas, ehAdmin, eu, canalId]);
  const contagem = useMemo(() => ({
    entrada: visiveis.filter(naEntrada).length,
    nao_lidas: visiveis.filter((c) => !c.arquivada && ativa(c) && c.nao_lidas > 0 && !naEntrada(c) && passaDono(c)).length,
    transferidos: visiveis.filter((c) => !c.arquivada && ativa(c) && !!c.transferida_em && passaDono(c)).length,
    arquivadas: visiveis.filter((c) => c.arquivada && c.nao_lidas > 0).length,
  }), [visiveis, escopo]); // eslint-disable-line react-hooks/exhaustive-deps

  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    const dig = t.replace(/\D/g, '');
    const l = visiveis.filter((c) => {
      if (verArquivadas ? !c.arquivada : c.arquivada) return false;
      if (!verArquivadas) {
        if (aba === 'entrada') { if (!naEntrada(c)) return false; }
        else {
          if (!passaDono(c)) return false;
          if (aba === 'resolvidas') { if (ativa(c)) return false; }
          else if (!ativa(c)) return false;
          if (aba === 'tudo' && naEntrada(c)) return false;
          if (aba === 'nao_lidas' && (!c.nao_lidas || naEntrada(c))) return false;
          if (aba === 'favoritas' && !c.favorita) return false;
          if (aba === 'transferidos' && !c.transferida_em) return false;
        }
      }
      if (!t) return true;
      return [c.nome, c.contato?.nome, c.contato?.crianca_nome, c.ultima_mensagem, ...(c.etiquetas ?? [])].some((v) => v?.toLowerCase().includes(t))
        || (dig.length >= 4 && c.telefone.includes(dig));
    });
    return l.sort((a, b) => {
      const fa = a.fixada_em ? new Date(a.fixada_em).getTime() : 0; const fb = b.fixada_em ? new Date(b.fixada_em).getTime() : 0;
      if (fa !== fb) return fb - fa;
      return new Date(b.ultima_em ?? 0).getTime() - new Date(a.ultima_em ?? 0).getTime();
    });
  }, [visiveis, busca, aba, verArquivadas, escopo]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const fixar = (c: WaConversa) => {
    if (c.fixada_em) { void mudar(c, { fixada_em: null }); return; }
    if ((conversas ?? []).filter((x) => x.fixada_em && !x.arquivada).length >= 3) { setAviso('Dá para fixar até 3 conversas.'); return; }
    void mudar(c, { fixada_em: new Date().toISOString() });
  };
  const transferir = async (c: WaConversa, para: string | null) => {
    if (para === (c.responsavel_id ?? null)) return;
    const outro = !!para && para !== eu;
    await mudar(c, { responsavel_id: para, transferida_em: outro ? new Date().toISOString() : null, transferida_por: outro ? eu : null },
      para === null ? 'Conversa sem responsável: voltou para a Entrada.' : para === eu ? 'Conversa assumida por você.' : `Transferida para ${primeiro(nomePessoa(para))}.`);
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
    if (error || !data) { setAviso('Não foi possível criar o contato.'); return; }
    await crm.from('wa_conversas').update({ contato_id: data.id }).eq('id', aberta.id);
    setConversas((l) => (l ?? []).map((c) => (c.id === aberta.id ? { ...c, contato_id: data.id, contato: data } : c)));
    setAviso('Contato criado no funil.');
  };

  const abrir = (id: string) => { setNovoContato(null); setParams({ c: id }); };
  const abrirMenu = (e: ME, c: WaConversa) => {
    e.preventDefault(); e.stopPropagation();
    setMenu({ x: Math.min(e.clientX, window.innerWidth - 240), y: Math.min(e.clientY, window.innerHeight - 340), c });
  };

  // ---------------------------------------------------------------- sem canal
  if (canais && canais.length === 0) {
    return (
      <div className={`wz ${tema === 'escuro' ? 'wz-escuro' : ''}`}>
        <div className="wz-sem-canal">
          <MessageCirclePlus aria-hidden="true" />
          <h2>{tipoCanal === 'instagram' ? 'Nenhuma conta do Instagram conectada ainda' : tipoCanal === 'meta' ? 'Nenhum número da API oficial conectado ainda' : 'Nenhum WhatsApp conectado ainda'}</h2>
          <p>A administração conecta em <Link to={LINK_CONFIG[tipoCanal][0]}>{LINK_CONFIG[tipoCanal][1]}</Link>. Depois disso, as conversas aparecem aqui.</p>
        </div>
      </div>
    );
  }

  const titulo = aberta ? nomeConversa(aberta) : novoContato?.nome ?? '';
  const mostrarConversa = !!aberta || !!novoContato;
  const tituloCaixa = caixaNome ?? (canalId ? canais?.[0]?.nome : null) ?? TITULOS[tipoCanal];
  const chips: [Aba, string, number?][] = [
    ['entrada', 'Entrada', contagem.entrada], ['tudo', 'Tudo'], ['nao_lidas', 'Não lidas', contagem.nao_lidas],
    ['favoritas', 'Favoritas'], ['transferidos', 'Transferidos', contagem.transferidos], ['resolvidas', 'Resolvidas'],
  ];
  const desconectado = !!canalAberta && canalAberta.tipo !== 'meta' && canalAberta.status !== 'conectado';

  // mensagens agrupadas por dia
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

  return (
    <div className={`wz ${tema === 'escuro' ? 'wz-escuro' : ''} ${mostrarConversa ? 'com-conversa' : ''} ${painel && mostrarConversa ? 'com-painel' : ''}`}>
      {/* ============================================================ LISTA */}
      <aside className="wz-lista" aria-label="Conversas">
        <header className="wz-lista-topo">
          <h1 title={tituloCaixa}>{tituloCaixa}</h1>
          <div className="wz-icones">
            <button type="button" className="wz-ico-btn" title="Nova conversa" aria-label="Nova conversa" onClick={(e) => { e.stopPropagation(); setNova(true); }}><MessageCirclePlus /></button>
            <div className="wz-menu-ancora">
              <button type="button" className="wz-ico-btn" title="Opções" aria-label="Opções" aria-expanded={engrenagem} onClick={(e) => { e.stopPropagation(); setEngrenagem((v) => !v); }}><Settings /></button>
              {engrenagem && (
                <div className="wz-menu wz-menu-dir" role="menu" onClick={(e) => e.stopPropagation()}>
                  <button type="button" role="menuitem" onClick={() => { setTema(tema === 'claro' ? 'escuro' : 'claro'); setEngrenagem(false); }}>
                    {tema === 'claro' ? <Moon /> : <Sun />} Tema {tema === 'claro' ? 'escuro' : 'claro'}
                  </button>
                  <Link role="menuitem" to={ehAdmin ? '/crm/config/equipe' : '/crm/whatsapp'} onClick={() => setEngrenagem(false)}><Settings /> Conexão do WhatsApp</Link>
                  <Link role="menuitem" to={`/crm/simulador-ia${canalId ? `?canal=${canalId}` : ''}`} onClick={() => setEngrenagem(false)}><FlaskConical /> Simulador da IA</Link>
                </div>
              )}
            </div>
          </div>
        </header>
        <div className="wz-busca">
          <Search aria-hidden="true" />
          <input type="search" placeholder="Pesquisar ou começar uma nova conversa" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Pesquisar conversa" />
        </div>
        {!verArquivadas && (
          <div className="wz-chips" role="tablist" aria-label="Filtro">
            {chips.map(([v, r, n]) => (
              <button key={v} type="button" role="tab" aria-selected={aba === v} className={aba === v ? 'sel' : ''} onClick={() => setAba(v)}>
                {r}{n ? <span>{n}</span> : null}
              </button>
            ))}
          </div>
        )}
        {!verArquivadas && aba !== 'entrada' && (
          <div className="wz-escopo" role="group" aria-label="De quem">
            <button type="button" aria-pressed={escopo === 'minhas'} className={escopo === 'minhas' ? 'sel' : ''} onClick={() => setEscopo('minhas')}>Minhas</button>
            <button type="button" aria-pressed={escopo === 'todas'} className={escopo === 'todas' ? 'sel' : ''} onClick={() => setEscopo('todas')}>Todas</button>
          </div>
        )}
        {aba === 'transferidos' && !verArquivadas && (
          <div className="wz-escopo" role="group" aria-label="Transferidos">
            <button type="button" aria-pressed={subTransf === 'ativos'} className={subTransf === 'ativos' ? 'sel' : ''} onClick={() => setSubTransf('ativos')}>Ativos</button>
            <button type="button" aria-pressed={subTransf === 'historico'} className={subTransf === 'historico' ? 'sel' : ''} onClick={() => setSubTransf('historico')}>Histórico</button>
          </div>
        )}
        <button type="button" className="wz-arquivadas" onClick={() => setVerArquivadas((v) => !v)}>
          {verArquivadas ? <ArrowLeft aria-hidden="true" /> : <Archive aria-hidden="true" />}
          <span>Arquivadas</span>
          {!verArquivadas && contagem.arquivadas > 0 && <em>{contagem.arquivadas}</em>}
        </button>

        <div className="wz-itens">
          {aba === 'transferidos' && subTransf === 'historico' && !verArquivadas ? (
            historico === null ? <p className="wz-vazio">Carregando…</p> : historico.length === 0 ? <p className="wz-vazio">Nenhuma transferência ainda.</p> : historico.map((h) => (
              <button key={h.id} type="button" className="wz-hist" onClick={() => abrir(h.conversa_id)}>
                <span><b>{primeiro(nomePessoa(h.de_id))}</b> transferiu <b>{h.nome ?? 'uma conversa'}</b> para <b>{primeiro(nomePessoa(h.para_id))}</b></span>
                <small>{new Date(h.created_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</small>
              </button>
            ))
          ) : conversas === null ? <p className="wz-vazio">Carregando…</p> : lista.length === 0 ? (
            <p className="wz-vazio">{busca ? 'Nada com essa busca.'
              : verArquivadas ? 'Nenhuma conversa arquivada.'
              : aba === 'entrada' ? 'Nenhuma conversa nova esperando. As que chegarem sem responsável aparecem aqui.'
              : aba === 'transferidos' ? 'Nenhuma conversa transferida aguardando resposta. Ao responder, ela passa para Tudo.'
              : aba === 'favoritas' ? 'Nenhuma favorita. Clique com o botão direito numa conversa para favoritar.'
              : aba === 'nao_lidas' ? 'Nenhuma conversa não lida.'
              : aba === 'resolvidas' ? 'Nenhuma conversa resolvida.'
              : escopo === 'minhas' ? 'Nenhuma conversa sua aqui. Veja em "Todas" ou na Entrada.'
              : 'Nenhuma conversa aqui.'}</p>
          ) : lista.map((c) => {
            const nome = nomeConversa(c); const mudo = silenciada(c);
            return (
              <button key={c.id} type="button" className={`wz-item ${c.id === abertaId ? 'aberta' : ''} ${c.nao_lidas > 0 ? 'nao-lida' : ''}`}
                onClick={() => abrir(c.id)} onContextMenu={(e) => abrirMenu(e, c)}>
                <Avatar nome={nome} />
                <span className="wz-item-corpo">
                  <span className="wz-item-l1"><b>{nome}</b><time>{horaLista(c.ultima_em)}</time></span>
                  <span className="wz-item-l2">
                    <span className="wz-previa">{c.modo === 'ia' && <Bot className="wz-mini" aria-label="IA atendendo" />}{c.ultima_mensagem ?? ''}</span>
                    {mudo && <BellOff className="wz-mini" aria-label="silenciada" />}
                    {c.fixada_em && <Pin className="wz-mini" aria-label="fixada" />}
                    {c.favorita && <Star className="wz-mini" aria-label="favorita" />}
                    {c.nao_lidas > 0 && <span className={`wz-badge ${mudo ? 'mudo' : ''}`}>{c.nao_lidas}</span>}
                  </span>
                  {(ehAdmin && escopo === 'todas' && c.responsavel_id) || (c.etiquetas ?? []).length ? (
                    <span className="wz-item-l3">
                      {ehAdmin && escopo === 'todas' && c.responsavel_id && <em className="wz-tag-dono">{primeiro(nomePessoa(c.responsavel_id))}</em>}
                      {(c.etiquetas ?? []).slice(0, 2).map((t) => <em key={t} className="wz-tag" style={{ background: corDe(t) }}>{t}</em>)}
                    </span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* ============================================================ CONVERSA */}
      <section className="wz-conversa" aria-label="Conversa">
        {!mostrarConversa ? (
          <div className="wz-nada">
            <MessageCirclePlus aria-hidden="true" />
            <h2>{tituloCaixa}</h2>
            <p>Escolha uma conversa à esquerda, ou clique em <b>Nova conversa</b>.<br />Clique com o botão direito numa conversa para arquivar, fixar, silenciar ou favoritar.</p>
          </div>
        ) : (
          <>
            <header className="wz-conv-topo">
              <button type="button" className="wz-ico-btn wz-voltar" aria-label="Voltar para a lista" onClick={() => { setNovoContato(null); setPainel(false); setParams({}); }}><ArrowLeft /></button>
              <button type="button" className="wz-conv-quem" onClick={() => setPainel(true)}>
                <Avatar nome={titulo} tam={40} />
                <span><b>{titulo}</b><small>{aberta ? `${telefoneBonito(aberta.telefone)}${aberta.contato?.crianca_nome ? ` · ${aberta.contato.crianca_nome}` : ''}` : 'nova conversa'}</small></span>
              </button>
              {aberta?.modo === 'ia' && <span className="wz-pilula ia"><Bot /> IA atendendo</span>}
              {aberta?.situacao === 'resolvida' && <span className="wz-pilula">Resolvida</span>}
              <button type="button" className="wz-ico-btn" title="Dados da conversa" aria-label="Dados da conversa" onClick={() => setPainel((v) => !v)}><EllipsisVertical /></button>
            </header>

            <div className="wz-msgs" ref={msgsRef} onScroll={aoRolar}>
              {novoContato && !aberta && <p className="wz-aviso-msg">Nova conversa com {novoContato.nome}. A primeira mensagem sai {canalId ? 'por este número' : 'pelo seu número (ou o padrão da clínica)'}.</p>}
              {blocos.map((b, i) => ('dia' in b ? <p key={`d${i}`} className="wz-dia"><span>{b.dia}</span></p> : (
                <div key={b.m.id} className={`wz-bolha ${b.m.direcao === 'saida' ? 'eu' : 'ela'} ${b.m.origem === 'ia' ? 'ia' : ''}`}>
                  {b.m.direcao === 'saida' && <span className="wz-autor">{b.m.origem === 'ia' && <Bot className="wz-mini" />}{autoria(b.m)}</span>}
                  <Midia m={b.m} url={b.m.midia_path ? urls[b.m.midia_path] : undefined} />
                  {b.m.texto && <span className="wz-texto">{formatar(b.m.texto)}</span>}
                  <span className="wz-pe">{horaMsg(b.m.criado_em_whatsapp ?? b.m.created_at)}{b.m.direcao === 'saida' && <Tique s={b.m.status} />}</span>
                  {b.m.status === 'erro' && b.m.erro && <span className="wz-msg-erro">{b.m.erro}</span>}
                </div>
              )))}
            </div>
            {(longe || novas > 0) && (
              <button type="button" className="wz-fim" onClick={irProFim} aria-label="Ir para o fim">
                <ArrowDown />{novas > 0 && <span>{novas}</span>}
              </button>
            )}

            {aberta && naEntrada(aberta) && (
              <div className="wz-faixa azul">
                <span>Conversa na <b>Entrada</b> (sem responsável). Responder ou assumir passa ela para você.</span>
                <button type="button" className="wz-btn" onClick={() => void transferir(aberta, eu)}>Assumir</button>
              </div>
            )}
            {aberta?.modo === 'ia' && (
              <div className="wz-faixa verde">
                <span><Bot className="wz-mini" /> A <b>IA</b> está atendendo esta conversa.</span>
                <button type="button" className="wz-btn" onClick={() => void mudar(aberta, { modo: 'humano' }, 'IA desligada nesta conversa.')}>Assumir eu</button>
              </div>
            )}
            {desconectado && <div className="wz-faixa ambar"><span>O número <b>{canalAberta?.nome}</b> não está conectado: as mensagens não vão sair até reconectar.</span></div>}
            {foraDaJanela && <div className="wz-faixa ambar"><span>Pela API oficial, texto livre só até 24 h depois da última mensagem da família. Fora disso a Meta exige um modelo aprovado.</span></div>}
            {erro && <p className="wz-erro" role="alert">{erro}</p>}

            <form className="wz-compor" onSubmit={enviar}>
              <div className="wz-menu-ancora">
                <button type="button" className="wz-ico-btn" aria-label="Emojis" aria-expanded={emojis} onClick={(e) => { e.stopPropagation(); setEmojis((v) => !v); }}><Smile /></button>
                {emojis && (
                  <div className="wz-emojis" onClick={(e) => e.stopPropagation()}>
                    {EMOJIS.map((em) => <button key={em} type="button" onClick={() => { setTexto((t) => t + em); campo.current?.focus(); }}>{em}</button>)}
                  </div>
                )}
              </div>
              <textarea ref={campo} rows={1} value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={teclar}
                placeholder="Digite uma mensagem" aria-label="Mensagem" />
              <button type="submit" className="wz-enviar" aria-label="Enviar" disabled={!texto.trim()}><SendHorizontal /></button>
            </form>
          </>
        )}
      </section>

      {/* ============================================================ DADOS DA CONVERSA */}
      {painel && mostrarConversa && (
        <>
          <div className="wz-painel-fundo" onClick={() => setPainel(false)} aria-hidden="true" />
          <aside className="wz-painel" aria-label="Dados da conversa">
            <header className="wz-painel-topo">
              <button type="button" className="wz-ico-btn" aria-label="Fechar" onClick={() => setPainel(false)}><X /></button>
              <b>Dados da conversa</b>
            </header>
            <div className="wz-painel-corpo">
              <div className="wz-painel-quem">
                <Avatar nome={titulo} tam={88} />
                <h3>{titulo}</h3>
                {aberta && <p>{telefoneBonito(aberta.telefone)}</p>}
                {aberta?.contato?.crianca_nome && <p className="wz-sub">Criança: {aberta.contato.crianca_nome}</p>}
                <div className="wz-painel-botoes">
                  {(aberta?.contato_id || novoContato) ? (
                    <Link className="wz-btn" to={`/crm/contatos/${aberta?.contato_id ?? novoContato?.id}`}><UserRound className="wz-mini" /> Abrir ficha</Link>
                  ) : aberta && <button type="button" className="wz-btn" onClick={() => void criarContato()}><UserRound className="wz-mini" /> Cadastrar contato</button>}
                </div>
              </div>

              {aberta && (
                <>
                  <section className="wz-secao">
                    <h4>Ações da conversa</h4>
                    <button type="button" className="wz-btn largo" onClick={() => void mudar(aberta, aberta.situacao === 'resolvida' ? { situacao: 'aberta' } : { situacao: 'resolvida', transferida_em: null }, aberta.situacao === 'resolvida' ? 'Conversa reaberta.' : 'Conversa resolvida.')}>
                      {aberta.situacao === 'resolvida' ? 'Reabrir conversa' : '✓ Resolver conversa'}
                    </button>
                    <label className="wz-campo"><span>Responsável (transferir)</span>
                      <select value={aberta.responsavel_id ?? ''} onChange={(e) => void transferir(aberta, e.target.value || null)}>
                        <option value="">Sem responsável (Entrada)</option>
                        {pessoas.map((p) => <option key={p.user_id} value={p.user_id}>{p.user_id === eu ? `${p.nome} (eu)` : p.nome} · {p.papel === 'admin' ? 'administração' : p.papel === 'profissional' ? 'nutricionista' : 'atendente'}</option>)}
                      </select>
                    </label>
                    {aberta.responsavel_id !== eu && <button type="button" className="wz-link" onClick={() => void transferir(aberta, eu)}>Atribuir para mim</button>}
                    <Etiquetas valor={aberta.etiquetas ?? []} mudar={(etiquetas) => void mudar(aberta, { etiquetas })} />
                  </section>

                  <section className="wz-secao">
                    <h4>Agente IA</h4>
                    <div className="wz-linha">
                      <span><b>{aberta.modo === 'ia' ? 'Ativado nesta conversa' : 'Desativado nesta conversa'}</b><small>O comportamento é definido por número em Equipe › WhatsApp › IA (públicos Leads e Outros).</small></span>
                      <label className="eqw-chave"><input type="checkbox" checked={aberta.modo === 'ia'} onChange={(e) => void mudar(aberta, { modo: e.target.checked ? 'ia' : 'humano' }, e.target.checked ? 'IA ligada nesta conversa.' : 'IA desligada nesta conversa.')} /><i aria-hidden="true" /></label>
                    </div>
                    <Link className="wz-link" to={`/crm/simulador-ia?canal=${aberta.canal_id}`}><FlaskConical className="wz-mini" /> Testar a IA no simulador</Link>
                  </section>

                  <section className="wz-secao">
                    <h4>Informação da conversa</h4>
                    <dl className="wz-info">
                      <dt>Telefone</dt><dd>{telefoneBonito(aberta.telefone)}</dd>
                      <dt>Número</dt><dd>{canalAberta?.nome ?? '—'}{canalAberta?.tipo === 'meta' ? ' (oficial)' : ''}</dd>
                      <dt>Responsável</dt><dd>{aberta.responsavel_id ? nomePessoa(aberta.responsavel_id) : 'Ninguém (Entrada)'}</dd>
                      <dt>Situação</dt><dd>{aberta.situacao === 'resolvida' ? 'Resolvida' : aberta.transferida_em ? `Transferida por ${primeiro(nomePessoa(aberta.transferida_por))}` : 'Aberta'}</dd>
                      <dt>Agente IA</dt><dd>{aberta.modo === 'ia' ? 'Ligado' : 'Desligado'}</dd>
                      {aberta.created_at && <><dt>Criada em</dt><dd>{new Date(aberta.created_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</dd></>}
                    </dl>
                  </section>
                </>
              )}
            </div>
          </aside>
        </>
      )}

      {/* ============================================================ MENU DE CLIQUE DIREITO */}
      {menu && (
        <div className="wz-menu" role="menu" style={{ position: 'fixed', left: menu.x, top: menu.y }} onClick={(e) => e.stopPropagation()}>
          <button type="button" role="menuitem" onClick={() => { abrir(menu.c.id); setPainel(true); setMenu(null); }}><UserRound /> Dados da conversa</button>
          <button type="button" role="menuitem" onClick={() => { void mudar(menu.c, menu.c.arquivada ? { arquivada: false } : { arquivada: true, fixada_em: null }, menu.c.arquivada ? 'Desarquivada.' : 'Arquivada.'); setMenu(null); }}><Archive /> {menu.c.arquivada ? 'Desarquivar' : 'Arquivar'}</button>
          {silenciada(menu.c) ? (
            <button type="button" role="menuitem" onClick={() => { void mudar(menu.c, { silenciada_ate: null }, 'Notificações reativadas.'); setMenu(null); }}><BellOff /> Reativar notificações</button>
          ) : (
            <div className="wz-menu-grupo"><span><BellOff /> Silenciar</span>
              {([['8 horas', 8 * 3600e3], ['1 semana', 7 * 24 * 3600e3], ['Sempre', 0]] as [string, number][]).map(([r, ms]) => (
                <button key={r} type="button" role="menuitem" onClick={() => { void mudar(menu.c, { silenciada_ate: ms ? new Date(Date.now() + ms).toISOString() : SEMPRE }, 'Conversa silenciada.'); setMenu(null); }}>{r}</button>
              ))}
            </div>
          )}
          <button type="button" role="menuitem" onClick={() => { fixar(menu.c); setMenu(null); }}><Pin /> {menu.c.fixada_em ? 'Desafixar' : 'Fixar conversa'}</button>
          <button type="button" role="menuitem" onClick={() => { void mudar(menu.c, { nao_lidas: menu.c.nao_lidas > 0 ? 0 : 1 }); setMenu(null); }}><CheckCheck /> {menu.c.nao_lidas > 0 ? 'Marcar como lida' : 'Marcar como não lida'}</button>
          <button type="button" role="menuitem" onClick={() => { void mudar(menu.c, { favorita: !menu.c.favorita }, menu.c.favorita ? 'Removida das favoritas.' : 'Adicionada às favoritas.'); setMenu(null); }}><Star /> {menu.c.favorita ? 'Desfavoritar' : 'Favoritar'}</button>
        </div>
      )}

      {nova && <NovaConversa fechar={() => setNova(false)} escolher={(id) => { setNova(false); setPainel(false); setParams({ contato: id }); }} />}
      {aviso && <p className="wz-toast" role="status">{aviso}</p>}
    </div>
  );
};

// ------------------------------------------------------------------ etiquetas
const Etiquetas = ({ valor, mudar }: { valor: string[]; mudar: (v: string[]) => void }) => {
  const [nova, setNova] = useState('');
  const add = () => { const t = nova.trim().slice(0, 24); if (t && !valor.includes(t)) mudar([...valor, t]); setNova(''); };
  return (
    <div className="wz-campo"><span>Etiquetas</span>
      {valor.length > 0 && (
        <div className="wz-etiquetas">
          {valor.map((t) => <em key={t} className="wz-tag" style={{ background: corDe(t) }}>{t}<button type="button" aria-label={`Remover ${t}`} onClick={() => mudar(valor.filter((x) => x !== t))}>×</button></em>)}
        </div>
      )}
      <div className="wz-etq-add">
        <input value={nova} onChange={(e) => setNova(e.target.value)} placeholder="Nova etiqueta (ex.: 1ª consulta)" aria-label="Nova etiqueta" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
        <button type="button" className="wz-btn" onClick={add} disabled={!nova.trim()} aria-label="Adicionar etiqueta">+</button>
      </div>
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
    <div className="wz-modal-fundo" onClick={fechar}>
      <div className="wz-modal" role="dialog" aria-modal="true" aria-label="Nova conversa" onClick={(e) => e.stopPropagation()}>
        <header><b>Nova conversa</b><button type="button" className="wz-ico-btn" aria-label="Fechar" onClick={fechar}><X /></button></header>
        <div className="wz-busca"><Search aria-hidden="true" /><input autoFocus type="search" placeholder="Nome, criança ou telefone do contato" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar contato" /></div>
        <div className="wz-modal-lista">
          {lista === null ? <p className="wz-vazio">Carregando…</p> : lista.length === 0 ? <p className="wz-vazio">Nenhum contato com telefone. Cadastre em Contatos.</p> : lista.map((c) => (
            <button key={c.id} type="button" className="wz-item" onClick={() => escolher(c.id)}>
              <Avatar nome={c.nome} tam={40} />
              <span className="wz-item-corpo"><span className="wz-item-l1"><b>{c.nome}</b></span><span className="wz-item-l2"><span className="wz-previa">{telefoneBonito(c.telefone)}{c.crianca_nome ? ` · ${c.crianca_nome}` : ''}</span></span></span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default CrmConversas;
