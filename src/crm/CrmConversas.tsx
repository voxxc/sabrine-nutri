// CRM · Conversas do WhatsApp (Evolution por QR code e API oficial da Meta, na mesma caixa).
// Sem tempo real no servidor: a lista se atualiza a cada 8 s e a conversa aberta a cada 4 s.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { CrmCabecalho } from './CrmUi';
import { carregarMinhasCaixas } from './waPessoa';
import {
  carregarConfig, chamarFuncao, crm, dataHora, telefoneBonito,
  type CrmContato, type WaCanal, type WaConversa, type WaMensagem,
} from './crmClient';

const SELECT_CONV = '*, contato:crm_contatos(id, nome, crianca_nome)';
const JANELA_MS = 24 * 60 * 60 * 1000;
const hora = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const hoje = new Date();
  return d.toDateString() === hoje.toDateString()
    ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
};
const STATUS_ICONE: Record<string, string> = { pendente: '…', enviada: '✓', entregue: '✓✓', lida: '✓✓', erro: '!' };

const Midia = ({ m, url }: { m: WaMensagem; url?: string }) => {
  if (!m.midia_path) return m.tipo !== 'texto' && !m.texto ? <i className="crm-msg-tipo">[{m.tipo}]</i> : null;
  if (!url) return <i className="crm-msg-tipo">carregando {m.tipo}…</i>;
  if (m.tipo === 'imagem' || m.tipo === 'figurinha') return <a href={url} target="_blank" rel="noreferrer"><img className="crm-msg-img" src={url} alt="Imagem recebida" loading="lazy" /></a>;
  if (m.tipo === 'audio') return <audio className="crm-msg-audio" controls src={url} preload="none" />;
  if (m.tipo === 'video') return <video className="crm-msg-img" controls src={url} preload="metadata" />;
  return <a className="crm-msg-doc" href={url} target="_blank" rel="noreferrer">{m.midia_nome ?? 'Abrir documento'}</a>;
};

type Filtro = 'whatsapp' | 'meta' | 'instagram';
const TIPOS: Record<Filtro, string[]> = { whatsapp: ['evolution', 'meta'], meta: ['meta'], instagram: ['instagram'] };
const TITULOS: Record<Filtro, [string, string]> = { whatsapp: ['Conversas', 'do WhatsApp'], meta: ['WhatsApp Meta', '· conversas'], instagram: ['Instagram Chat', '· conversas'] };
const LINK_CONFIG: Record<Filtro, [string, string]> = {
  whatsapp: ['/crm/config/integracoes', 'Configurações › Integrações'],
  meta: ['/crm/whatsapp-meta/config', 'WhatsApp Meta › Configurações'],
  instagram: ['/crm/instagram/config', 'Instagram Chat › Configurações'],
};

const CrmConversas = ({ filtro: tipoCanal = 'whatsapp' }: { filtro?: Filtro }) => {
  const { ehCrm, user } = useNpAuth();
  // /crm/conversas/n/:canalId = caixa de um número só (WhatsApp por pessoa)
  const { canalId } = useParams<{ canalId?: string }>();
  const [caixaNome, setCaixaNome] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const abertaId = params.get('c');
  const contatoParam = params.get('contato');

  const [canais, setCanais] = useState<WaCanal[] | null>(null);
  const [conversas, setConversas] = useState<WaConversa[] | null>(null);
  const [mensagens, setMensagens] = useState<WaMensagem[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<'todas' | 'nao_lidas' | 'arquivadas'>('todas');
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  const [novoContato, setNovoContato] = useState<CrmContato | null>(null);
  const fimRef = useRef<HTMLDivElement>(null);
  const ultimaQtd = useRef(0);

  // ---------------------------------------------------------------- cargas
  const carregarLista = useCallback(async () => {
    let q = crm.from('wa_conversas').select(`${SELECT_CONV}, canal:wa_canais!inner(tipo)`).in('canal.tipo', TIPOS[tipoCanal]);
    if (canalId) q = q.eq('canal_id', canalId);
    const { data } = await q.order('ultima_em', { ascending: false, nullsFirst: false }).limit(300);
    setConversas((data ?? []) as WaConversa[]);
  }, [tipoCanal, canalId]);
  useEffect(() => {
    setConversas(null);
    let qc = crm.from('wa_canais').select('*').in('tipo', TIPOS[tipoCanal]);
    if (canalId) qc = qc.eq('id', canalId);
    void qc.order('created_at').then(({ data }: { data: WaCanal[] | null }) => setCanais(data ?? []));
    if (canalId && user) {
      void carregarMinhasCaixas(user.id).then((cx) => setCaixaNome(cx.find((c) => c.id === canalId)?.rotulo ?? null));
    } else setCaixaNome(null);
    void carregarLista();
    const t = setInterval(() => { if (!document.hidden) void carregarLista(); }, 8000);
    return () => clearInterval(t);
  }, [carregarLista]); // eslint-disable-line react-hooks/exhaustive-deps

  const carregarMensagens = useCallback(async (id: string) => {
    const { data } = await crm.from('wa_mensagens').select('*').eq('conversa_id', id).order('created_at', { ascending: false }).limit(300);
    const lista = ((data ?? []) as WaMensagem[]).reverse();
    setMensagens((atual) => {
      // mantém as provisórias que ainda não voltaram do servidor
      // (com assinatura, o texto gravado é "*Nome:*\n" + o que foi digitado)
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
    setMensagens([]); ultimaQtd.current = 0; setErro('');
    if (!abertaId) return;
    void carregarMensagens(abertaId);
    // abrir = ler
    void crm.from('wa_conversas').update({ nao_lidas: 0 }).eq('id', abertaId).then(() => {
      setConversas((l) => (l ?? []).map((c) => (c.id === abertaId ? { ...c, nao_lidas: 0 } : c)));
    });
    const t = setInterval(() => { if (!document.hidden) void carregarMensagens(abertaId); }, 4000);
    return () => clearInterval(t);
  }, [abertaId, carregarMensagens]);

  // vindo da ficha do contato: abre a conversa dele ou prepara uma nova
  useEffect(() => {
    if (!contatoParam || conversas === null) return;
    const achou = conversas.find((c) => c.contato_id === contatoParam);
    if (achou) { setParams({ c: achou.id }, { replace: true }); return; }
    void crm.from('crm_contatos').select('*').eq('id', contatoParam).maybeSingle().then(({ data }: { data: CrmContato | null }) => setNovoContato(data));
  }, [contatoParam, conversas, setParams]);

  useEffect(() => {
    if (mensagens.length !== ultimaQtd.current) {
      fimRef.current?.scrollIntoView({ block: 'end' });
      ultimaQtd.current = mensagens.length;
    }
  }, [mensagens]);

  const canalPor = useMemo(() => Object.fromEntries((canais ?? []).map((c) => [c.id, c])), [canais]);
  const aberta = (conversas ?? []).find((c) => c.id === abertaId) ?? null;
  const canalAberta = aberta ? canalPor[aberta.canal_id] : null;
  const foraDaJanela = canalAberta?.tipo === 'meta'
    && (!aberta?.ultima_entrada_em || Date.now() - new Date(aberta.ultima_entrada_em).getTime() > JANELA_MS);

  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    const dig = t.replace(/\D/g, '');
    return (conversas ?? []).filter((c) => {
      if (filtro === 'arquivadas' ? !c.arquivada : c.arquivada) return false;
      if (filtro === 'nao_lidas' && !c.nao_lidas) return false;
      if (!t) return true;
      return [c.nome, c.contato?.nome, c.contato?.crianca_nome, c.ultima_mensagem].some((v) => v?.toLowerCase().includes(t))
        || (dig.length >= 4 && c.telefone.includes(dig));
    });
  }, [conversas, busca, filtro]);

  if (!ehCrm) return <Navigate to="/app" replace />;

  // ---------------------------------------------------------------- ações
  const enviar = async (e?: FormEvent) => {
    e?.preventDefault();
    const msg = texto.trim();
    if (!msg) return;
    setErro('');
    const conversaId = aberta?.id ?? null;
    const tmp: WaMensagem = {
      id: `tmp-${Date.now()}`, conversa_id: conversaId ?? 'nova', direcao: 'saida', tipo: 'texto', texto: msg, midia_path: null,
      midia_mime: null, midia_nome: null, status: 'pendente', erro: null, enviado_por: user?.id ?? null, criado_em_whatsapp: null,
      created_at: new Date().toISOString(),
    };
    setMensagens((l) => [...l, tmp]);
    setTexto('');
    const r = await chamarFuncao<{ conversa_id: string }>('wa-enviar', conversaId ? { conversa_id: conversaId, texto: msg } : { contato_id: novoContato?.id, texto: msg, ...(canalId ? { canal_id: canalId } : {}) });
    if (r.error) {
      setMensagens((l) => l.map((m) => (m.id === tmp.id ? { ...m, status: 'erro', erro: r.error ?? null } : m)));
      setErro(r.error);
      setTexto(msg);
      return;
    }
    if (!conversaId && r.data?.conversa_id) {
      await carregarLista();
      setNovoContato(null);
      setParams({ c: r.data.conversa_id }, { replace: true });
    } else if (conversaId) {
      void carregarMensagens(conversaId);
      void carregarLista();
    }
  };
  const teclar = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void enviar(); }
  };

  const arquivar = async () => {
    if (!aberta) return;
    const arquivada = !aberta.arquivada;
    setConversas((l) => (l ?? []).map((c) => (c.id === aberta.id ? { ...c, arquivada } : c)));
    await crm.from('wa_conversas').update({ arquivada }).eq('id', aberta.id);
  };

  const criarContato = async () => {
    if (!aberta) return;
    const cfg = await carregarConfig();
    const funil = cfg.funis.find((f) => f.padrao && !f.arquivado) ?? cfg.funis[0];
    const etapa = cfg.etapas.filter((x) => x.funil_id === funil?.id).sort((a, b) => a.ordem - b.ordem)[0];
    const origem = cfg.origens.find((o) => o.nome.toLowerCase() === 'whatsapp');
    if (!funil || !etapa) { setErro('Configure um funil antes (CRM › Configurações).'); return; }
    const { data, error } = await crm.from('crm_contatos').insert({
      nome: aberta.nome?.trim() || telefoneBonito(aberta.telefone), telefone: aberta.telefone,
      funil_id: funil.id, etapa_id: etapa.id, origem_id: origem?.id ?? null, responsavel_id: user?.id ?? null, posicao: Date.now() / 1000,
    }).select('id, nome, crianca_nome').single();
    if (error || !data) { setErro('Não foi possível criar o contato.'); return; }
    await crm.from('wa_conversas').update({ contato_id: data.id }).eq('id', aberta.id);
    setConversas((l) => (l ?? []).map((c) => (c.id === aberta.id ? { ...c, contato_id: data.id, contato: data } : c)));
  };

  // ---------------------------------------------------------------- tela
  if (canais && canais.length === 0) {
    return (
      <>
        <CrmCabecalho titulo={caixaNome ?? TITULOS[tipoCanal][0]} enfase={caixaNome ? `· ${canais?.[0]?.telefone ? telefoneBonito(canais[0].telefone) : canais?.[0]?.nome ?? ''}` : TITULOS[tipoCanal][1]} />
        <article className="cx-card">
          <h3>{tipoCanal === 'instagram' ? 'Nenhuma conta do Instagram conectada ainda' : tipoCanal === 'meta' ? 'Nenhum número da API oficial conectado ainda' : 'Nenhum WhatsApp conectado ainda'}</h3>
          <p>A administração conecta em <Link to={LINK_CONFIG[tipoCanal][0]}>{LINK_CONFIG[tipoCanal][1]}</Link>. Depois disso, as conversas aparecem aqui.</p>
        </article>
      </>
    );
  }

  const titulo = aberta ? (aberta.contato?.nome ?? aberta.nome ?? telefoneBonito(aberta.telefone)) : novoContato?.nome ?? '';
  const mostrarPainel = !!aberta || !!novoContato;

  return (
    <>
      <CrmCabecalho titulo={caixaNome ?? TITULOS[tipoCanal][0]} enfase={caixaNome ? `· ${canais?.[0]?.telefone ? telefoneBonito(canais[0].telefone) : canais?.[0]?.nome ?? ''}` : TITULOS[tipoCanal][1]} />
      <div className={`crm-chat ${mostrarPainel ? 'com-conversa' : ''}`}>
        <aside className="crm-chat-lista">
          <div className="crm-chat-filtros">
            <input className="cx-input" type="search" placeholder="Buscar conversa…" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar conversa" />
            <div className="crm-segmento" role="group" aria-label="Filtro">
              <button type="button" aria-pressed={filtro === 'todas'} onClick={() => setFiltro('todas')}>Todas</button>
              <button type="button" aria-pressed={filtro === 'nao_lidas'} onClick={() => setFiltro('nao_lidas')}>Não lidas</button>
              <button type="button" aria-pressed={filtro === 'arquivadas'} onClick={() => setFiltro('arquivadas')}>Arquivadas</button>
            </div>
          </div>
          {conversas === null ? <p className="cx-vazio crm-chat-vazio">Carregando…</p> : lista.length === 0 ? (
            <p className="cx-vazio crm-chat-vazio">{filtro === 'todas' && !busca ? 'Nenhuma conversa ainda. Quando alguém mandar mensagem para o número conectado, ela aparece aqui.' : 'Nada com esse filtro.'}</p>
          ) : (
            <ul>
              {lista.map((c) => (
                <li key={c.id}>
                  <button type="button" className={`crm-chat-item ${c.id === abertaId ? 'ativo' : ''}`} onClick={() => { setNovoContato(null); setParams({ c: c.id }); }}>
                    <span className="crm-chat-item-topo">
                      <b>{c.contato?.nome ?? c.nome ?? (c.usuario ? `@${c.usuario}` : telefoneBonito(c.telefone))}</b>
                      <time>{hora(c.ultima_em)}</time>
                    </span>
                    <span className="crm-chat-item-pe">
                      <span className="crm-chat-previa">{c.ultima_mensagem ?? ''}</span>
                      {c.nao_lidas > 0 && <span className="crm-chat-badge">{c.nao_lidas}</span>}
                    </span>
                    {(c.contato?.crianca_nome || (canais && canais.length > 1)) && (
                      <span className="crm-chat-item-meta">
                        {c.contato?.crianca_nome && <span>{c.contato.crianca_nome}</span>}
                        {canais && canais.length > 1 && <span>{canalPor[c.canal_id]?.nome}</span>}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="crm-chat-painel" aria-label="Conversa">
          {!mostrarPainel ? (
            <div className="crm-chat-nada"><p>Escolha uma conversa.</p></div>
          ) : (
            <>
              <header className="crm-chat-cab">
                <button type="button" className="crm-chat-voltar" onClick={() => { setNovoContato(null); setParams({}); }} aria-label="Voltar para a lista">←</button>
                <div className="crm-chat-quem">
                  <b>{titulo}</b>
                  <small>
                    {aberta?.usuario ? `@${aberta.usuario}` : telefoneBonito(aberta?.telefone ?? novoContato?.telefone)}
                    {canalAberta && canais && canais.length > 1 ? ` · ${canalAberta.nome}` : ''}
                    {aberta?.contato?.crianca_nome ? ` · ${aberta.contato.crianca_nome}` : ''}
                  </small>
                </div>
                <div className="crm-chat-acoes">
                  {aberta?.contato_id || novoContato ? (
                    <Link className="cx-btn vazado" to={`/crm/contatos/${aberta?.contato_id ?? novoContato?.id}`}>Ficha</Link>
                  ) : aberta ? (
                    <button type="button" className="cx-btn vazado" onClick={() => void criarContato()}>Criar contato</button>
                  ) : null}
                  {aberta && <button type="button" className="cx-btn vazado" onClick={() => void arquivar()}>{aberta.arquivada ? 'Desarquivar' : 'Arquivar'}</button>}
                </div>
              </header>

              <div className="crm-chat-msgs">
                {novoContato && !aberta && <p className="crm-chat-aviso">Nova conversa com {novoContato.nome}. A primeira mensagem sai pelo WhatsApp padrão.</p>}
                {mensagens.map((m) => (
                  <div key={m.id} className={`crm-msg ${m.direcao} ${m.status === 'erro' ? 'falhou' : ''} ${m.tipo === 'reacao' ? 'reacao' : ''}`}>
                    <Midia m={m} url={m.midia_path ? urls[m.midia_path] : undefined} />
                    {m.texto && <p>{m.texto}</p>}
                    <span className="crm-msg-pe">
                      {dataHora(m.criado_em_whatsapp ?? m.created_at)}
                      {m.direcao === 'saida' && <span className={`crm-msg-st ${m.status}`} title={m.erro ?? m.status}>{STATUS_ICONE[m.status] ?? ''}</span>}
                    </span>
                    {m.status === 'erro' && m.erro && <span className="crm-msg-erro">{m.erro}</span>}
                  </div>
                ))}
                <div ref={fimRef} />
              </div>

              {foraDaJanela && (
                <p className="crm-chat-aviso">Pela API oficial, texto livre só até 24 h depois da última mensagem da família. Fora disso a Meta exige um modelo aprovado (em breve aqui).</p>
              )}
              {erro && <p className="cx-erro crm-chat-erro" role="alert">{erro}</p>}
              <form className="crm-chat-compor" onSubmit={enviar}>
                <textarea className="cx-input" rows={1} value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={teclar}
                  placeholder="Escreva uma mensagem" title="Enter envia; Shift+Enter quebra a linha" maxLength={4096} aria-label="Mensagem" />
                <button className="cx-btn cheio" type="submit" disabled={!texto.trim()}>Enviar</button>
              </form>
            </>
          )}
        </section>
      </div>
    </>
  );
};

export default CrmConversas;
