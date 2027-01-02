// CRM · WhatsApp Meta (disparos, configurações/modelos) e Instagram Chat (notificações, painel, configurações, info).
// Igual ao menu do CRM Solvenza; cada tela funciona assim que a conta for ligada.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { CrmCabecalho } from './CrmUi';
import { chamarFuncao, crm, dataHora, STATUS_CANAL, telefoneBonito, type WaCanal } from './crmClient';
import { confirmar } from '@/lib/dialogo';

type Msg = { tipo: 'ok' | 'erro'; texto: string } | null;
const Aviso = ({ msg }: { msg: Msg }) => (msg ? <p className={msg.tipo === 'erro' ? 'cx-erro' : 'crm-ok'} role={msg.tipo === 'erro' ? 'alert' : 'status'}>{msg.texto}</p> : null);
const Copiar = ({ valor, rot }: { valor: string; rot: string }) => {
  const [ok, setOk] = useState(false);
  return (
    <div className="crm-copiar">
      <span>{rot}</span><code>{valor}</code>
      <button type="button" className="crm-link" onClick={() => { void navigator.clipboard.writeText(valor); setOk(true); setTimeout(() => setOk(false), 1500); }}>{ok ? 'Copiado' : 'Copiar'}</button>
    </div>
  );
};
const useCanais = (tipo: WaCanal['tipo']) => {
  const [canais, setCanais] = useState<WaCanal[] | null>(null);
  const recarregar = useCallback(async () => {
    const { data } = await crm.from('wa_canais').select('*').eq('tipo', tipo).order('created_at');
    setCanais((data ?? []) as WaCanal[]);
  }, [tipo]);
  useEffect(() => { void recarregar(); }, [recarregar]);
  return { canais, recarregar };
};

// ================================================================== WhatsApp Meta
export const CrmWhatsMetaDisparos = () => (
  <>
    <CrmCabecalho titulo="Campanhas/Disparos" enfase="" sub="Envio de mensagens em massa pelo número oficial, com modelos aprovados pela Meta." />
    <article className="cx-card">
      <h3>Em breve</h3>
      <p>Os disparos usam os modelos aprovados (veja em WhatsApp Meta › Configurações). Esta tela entra quando houver um número oficial conectado.</p>
    </article>
  </>
);

type Modelo = { name: string; status: string; category: string; language: string; components?: { type: string; text?: string }[] };
const STATUS_MODELO: Record<string, string> = { APPROVED: 'Aprovado', PENDING: 'Em análise', REJECTED: 'Recusado', PAUSED: 'Pausado', DISABLED: 'Desativado' };
const CATEGORIA: Record<string, string> = { MARKETING: 'Marketing', UTILITY: 'Utilidade', AUTHENTICATION: 'Autenticação' };

export const CrmWhatsMetaConfig = () => {
  const { ehAdmin } = useNpAuth();
  const { canais } = useCanais('meta');
  const [canal, setCanal] = useState('');
  const [modelos, setModelos] = useState<Modelo[] | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  useEffect(() => { if (canais?.length && !canal) setCanal(canais[0].id); }, [canais, canal]);
  useEffect(() => {
    if (!canal) return;
    setModelos(null); setMsg(null);
    void chamarFuncao<{ modelos: Modelo[] }>('wa-canais', { action: 'modelos', canal_id: canal }).then((r) => {
      if (r.error) { setMsg({ tipo: 'erro', texto: r.error }); setModelos([]); } else setModelos(r.data?.modelos ?? []);
    });
  }, [canal]);
  return (
    <>
      <CrmCabecalho titulo="WhatsApp Meta" enfase="· configurações" sub="Números da API oficial e os modelos de mensagem (templates) aprovados pela Meta."
        acoes={ehAdmin ? <Link className="cx-btn" to="/crm/config/integracoes">Conectar número</Link> : undefined} />
      {canais === null ? <p className="cx-lead">Carregando…</p> : canais.length === 0 ? (
        <article className="cx-card"><h3>Nenhum número da API oficial conectado</h3><p>A administração conecta em <Link to="/crm/config/integracoes">Configurações › Integrações</Link> › Conectar API oficial (Meta).</p></article>
      ) : (
        <div className="cx-pilha">
          <section className="cx-bloco">
            <div className="cx-bloco-cab">
              <h3 className="cx-bloco-titulo">Modelos de mensagem</h3>
              {canais.length > 1 && (
                <select className="cx-input cx-curto" value={canal} onChange={(e) => setCanal(e.target.value)} aria-label="Número">
                  {canais.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              )}
            </div>
            <p className="cx-dica-esq">Fora das 24 h depois da última mensagem da família, a Meta só deixa mandar estes modelos. Criar ou editar: no Gerenciador do WhatsApp (business.facebook.com › WhatsApp › Modelos de mensagem).</p>
            <Aviso msg={msg} />
            {modelos === null ? <p className="cx-vazio">Carregando modelos…</p> : modelos.length === 0 ? <p className="cx-vazio">Nenhum modelo cadastrado neste número.</p> : (
              <div className="crm-tabela-wrap">
                <table className="cx-tabela">
                  <thead><tr><th>Nome</th><th>Categoria</th><th>Idioma</th><th>Situação</th><th>Texto</th></tr></thead>
                  <tbody>{modelos.map((m) => (
                    <tr key={`${m.name}-${m.language}`}>
                      <td className="nome">{m.name}</td><td>{CATEGORIA[m.category] ?? m.category}</td><td>{m.language}</td>
                      <td><span className={`cx-tag ${m.status === 'APPROVED' ? 'boa' : m.status === 'REJECTED' ? 'atencao' : 'info'}`}>{STATUS_MODELO[m.status] ?? m.status}</span></td>
                      <td className="crm-modelo-texto">{m.components?.find((c) => c.type === 'BODY')?.text ?? '—'}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
};

// ================================================================== Instagram Chat
type Notif = { id: string; tipo: string; texto: string | null; created_at: string; conversa: { id: string; nome: string | null; usuario: string | null } | null };
export const CrmInstagramNotificacoes = () => {
  const [lista, setLista] = useState<Notif[] | null>(null);
  useEffect(() => {
    void crm.from('wa_mensagens').select('id, tipo, texto, created_at, conversa:wa_conversas(id, nome, usuario), canal:wa_canais!inner(tipo)')
      .eq('notificacao', true).eq('canal.tipo', 'instagram').order('created_at', { ascending: false }).limit(200)
      .then(({ data }: { data: Notif[] | null }) => setLista(data ?? []));
  }, []);
  return (
    <>
      <CrmCabecalho titulo="Instagram Chat" enfase="· notificações" sub="Menções em story, reações e compartilhamentos (ficam fora das conversas)." />
      {lista === null ? <p className="cx-lead">Carregando…</p> : lista.length === 0 ? (
        <article className="cx-card"><h3>Nenhuma notificação</h3><p>Quando alguém mencionar a clínica em um story, reagir ou compartilhar uma publicação, aparece aqui.</p></article>
      ) : (
        <div className="cx-card crm-tabela-wrap">
          <table className="cx-tabela">
            <thead><tr><th>Quando</th><th>Quem</th><th>O quê</th><th /></tr></thead>
            <tbody>{lista.map((n) => (
              <tr key={n.id}>
                <td>{dataHora(n.created_at)}</td>
                <td className="nome">{n.conversa?.nome ?? (n.conversa?.usuario ? `@${n.conversa.usuario}` : '—')}</td>
                <td>{n.tipo === 'reacao' ? `Reagiu ${n.texto ?? ''}` : n.texto ?? '—'}</td>
                <td>{n.conversa && <Link to={`/crm/instagram?c=${n.conversa.id}`}>Abrir conversa</Link>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </>
  );
};

type Perfil = { username?: string; name?: string; followers_count?: number; follows_count?: number; media_count?: number; profile_picture_url?: string };
type Midia = { id: string; caption?: string; media_type: string; like_count?: number; comments_count?: number; timestamp: string; permalink: string; thumbnail_url?: string; media_url?: string };
export const CrmInstagramPainel = () => {
  const { canais } = useCanais('instagram');
  const [dados, setDados] = useState<{ perfil: Perfil; midias: Midia[] } | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const canal = canais?.find((c) => c.status === 'conectado') ?? canais?.[0];
  useEffect(() => {
    if (!canal) return;
    void chamarFuncao<{ perfil: Perfil; midias: Midia[] }>('wa-canais', { action: 'instagram_painel', canal_id: canal.id })
      .then((r) => (r.error ? setMsg({ tipo: 'erro', texto: r.error }) : setDados(r.data ?? null)));
  }, [canal]);
  return (
    <>
      <CrmCabecalho titulo="Instagram Chat" enfase="· painel" sub="Números da conta e as publicações mais recentes." />
      {canais === null ? <p className="cx-lead">Carregando…</p> : !canal ? (
        <article className="cx-card"><h3>Nenhuma conta do Instagram conectada</h3><p>Conecte em <Link to="/crm/instagram/config">Instagram Chat › Configurações</Link>.</p></article>
      ) : (
        <>
          <Aviso msg={msg} />
          {dados && (
            <>
              <div className="crm-resumo">
                <div><b>{(dados.perfil.followers_count ?? 0).toLocaleString('pt-BR')}</b><span>seguidores · @{dados.perfil.username}</span></div>
                <div><b>{(dados.perfil.media_count ?? 0).toLocaleString('pt-BR')}</b><span>publicações</span></div>
                <div><b>{dados.midias.reduce((s, m) => s + (m.like_count ?? 0), 0).toLocaleString('pt-BR')}</b><span>curtidas nas últimas {dados.midias.length}</span></div>
                <div><b>{dados.midias.reduce((s, m) => s + (m.comments_count ?? 0), 0).toLocaleString('pt-BR')}</b><span>comentários nas últimas {dados.midias.length}</span></div>
              </div>
              <div className="crm-ig-grade">
                {dados.midias.map((m) => (
                  <a key={m.id} className="cx-card crm-ig-post" href={m.permalink} target="_blank" rel="noreferrer">
                    {(m.thumbnail_url ?? m.media_url) && <img src={m.thumbnail_url ?? m.media_url} alt="" loading="lazy" />}
                    <p>{(m.caption ?? '').slice(0, 90) || 'Sem legenda'}</p>
                    <span className="cx-dica-esq">{m.like_count ?? 0} curtidas · {m.comments_count ?? 0} comentários · {dataHora(m.timestamp)}</span>
                  </a>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </>
  );
};

export const CrmInstagramConfig = () => {
  const { ehAdmin } = useNpAuth();
  const { canais, recarregar } = useCanais('instagram');
  const [webhook, setWebhook] = useState('');
  const [form, setForm] = useState<{ canal_id?: string; nome: string; app_id: string; page_id: string; app_secret: string; token: string } | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { void chamarFuncao<{ webhook_instagram: string }>('wa-canais', { action: 'info' }).then((r) => setWebhook(r.data?.webhook_instagram ?? '')); }, []);

  const acao = async (body: Record<string, unknown>, ok?: string) => {
    setOcupado(true); setMsg(null);
    const r = await chamarFuncao<{ canal?: WaCanal }>('wa-canais', body);
    setOcupado(false); await recarregar();
    if (r.error) { setMsg({ tipo: 'erro', texto: r.error }); return null; }
    if (ok) setMsg({ tipo: 'ok', texto: ok });
    return r.data ?? null;
  };
  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const d = await acao({ action: 'salvar_instagram', ...form });
    if (d?.canal) {
      setForm(null);
      setMsg(d.canal.status === 'conectado'
        ? { tipo: 'ok', texto: `Conectado a @${d.canal.ig_username ?? ''}. Falta cadastrar o webhook no app da Meta (abaixo).` }
        : { tipo: 'erro', texto: `Salvo, mas não conectou: ${d.canal.ultimo_erro ?? 'confira os dados.'}` });
    }
  };

  return (
    <>
      <CrmCabecalho titulo="Instagram Chat" enfase="· configurações" sub="Conta profissional do Instagram ligada a uma Página do Facebook. As mensagens diretas caem na caixa do CRM."
        acoes={ehAdmin ? <button type="button" className="cx-btn cheio" onClick={() => setForm({ nome: 'Instagram da clínica', app_id: '', page_id: '', app_secret: '', token: '' })}>Conectar Instagram</button> : undefined} />
      <Aviso msg={msg} />
      <div className="cx-pilha">
        <section className="cx-bloco">
          <h3 className="cx-bloco-titulo">Antes de conectar</h3>
          <ol className="crm-passos">
            <li>A conta do Instagram precisa ser <b>profissional</b> (comercial ou criador) e estar ligada à Página do Facebook da clínica.</li>
            <li>No Instagram: Configurações › Mensagens › <b>Permitir acesso às mensagens</b> (para ferramentas conectadas).</li>
            <li>No app da Meta: produtos <b>Messenger</b> e <b>Instagram</b>; token do usuário do sistema com <code>instagram_basic</code>, <code>instagram_manage_messages</code>, <code>pages_manage_metadata</code>, <code>pages_show_list</code> e <code>pages_read_engagement</code>.</li>
            <li>Para falar com qualquer pessoa (não só quem tem papel no app), a Meta exige a análise do app (App Review) de <code>instagram_manage_messages</code>.</li>
          </ol>
        </section>

        {form && (
          <form className="cx-card cx-form" onSubmit={salvar}>
            <h3>{form.canal_id ? 'Editar Instagram' : 'Conectar Instagram'}</h3>
            <div className="cx-form-grade">
              <label className="cx-campo"><span>Nome</span><input className="cx-input" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} maxLength={60} /></label>
              <label className="cx-campo"><span>ID da Página do Facebook</span><input className="cx-input" value={form.page_id} onChange={(e) => setForm({ ...form, page_id: e.target.value })} inputMode="numeric" required /></label>
              <label className="cx-campo"><span>App ID</span><input className="cx-input" value={form.app_id} onChange={(e) => setForm({ ...form, app_id: e.target.value })} inputMode="numeric" /></label>
              <label className="cx-campo"><span>App Secret {form.canal_id ? '(vazio = mantém)' : ''}</span><input className="cx-input" type="password" autoComplete="new-password" value={form.app_secret} onChange={(e) => setForm({ ...form, app_secret: e.target.value })} /></label>
              <label className="cx-campo"><span>Token de acesso {form.canal_id ? '(vazio = mantém)' : ''}</span><input className="cx-input" type="password" autoComplete="new-password" value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value })} /></label>
            </div>
            <div className="crm-form-acoes">
              <button type="button" className="cx-btn" onClick={() => setForm(null)}>Cancelar</button>
              <button type="submit" className="cx-btn cheio" disabled={ocupado}>{ocupado ? 'Conferindo…' : 'Salvar e conferir'}</button>
            </div>
          </form>
        )}

        {canais === null ? <p className="cx-lead">Carregando…</p> : canais.length === 0 ? (
          <article className="cx-card"><h3>Nenhuma conta conectada</h3><p>{ehAdmin ? 'Clique em "Conectar Instagram".' : 'Peça à administração para conectar.'}</p></article>
        ) : canais.map((c) => (
          <section key={c.id} className="cx-bloco">
            <div className="cx-bloco-cab">
              <div><h3 className="cx-bloco-titulo">{c.nome}</h3><p className="cx-dica-esq">{c.ig_username ? `@${c.ig_username}` : 'conta ainda não identificada'} · Página {c.meta_page_id}</p></div>
              <span className={`crm-wa-status ${c.status}`}>{STATUS_CANAL[c.status]}</span>
            </div>
            {c.ultimo_erro && <p className="cx-erro">{c.ultimo_erro}</p>}
            <div className="crm-wa-webhook">
              <p className="cx-dica-esq">No app da Meta › Webhooks › objeto <b>Instagram</b>: cole os dois valores e assine o campo <b>messages</b> (e <b>message_reactions</b>).</p>
              {webhook && <Copiar rot="URL de retorno" valor={webhook} />}
              <Copiar rot="Verify token" valor={c.meta_verify_token} />
            </div>
            {ehAdmin && (
              <div className="crm-wa-botoes">
                <button type="button" className="cx-btn" disabled={ocupado} onClick={() => void acao({ action: 'atualizar', canal_id: c.id }, 'Conexão conferida.')}>Conferir</button>
                <button type="button" className="cx-btn" onClick={() => setForm({ canal_id: c.id, nome: c.nome, app_id: c.meta_app_id ?? '', page_id: c.meta_page_id ?? '', app_secret: '', token: '' })}>Editar</button>
                <button type="button" className="cx-btn crm-apagar" disabled={ocupado} onClick={async () => { if (await confirmar(`Apagar "${c.nome}"? As conversas do Instagram somem do CRM.`)) void acao({ action: 'apagar', canal_id: c.id }, 'Conta desconectada.'); }}>Apagar</button>
              </div>
            )}
          </section>
        ))}
      </div>
    </>
  );
};

export const CrmInstagramInfo = () => (
  <>
    <CrmCabecalho titulo="Instagram Chat" enfase="· regras da Meta" sub="O que a API do Instagram permite e quando dá para responder." />
    <div className="cx-pilha">
      <section className="cx-bloco">
        <h3 className="cx-bloco-titulo">Janela de 24 horas</h3>
        <p>Depois que a pessoa manda uma mensagem, a clínica pode responder à vontade por <b>24 horas</b>. Cada nova mensagem dela reabre a janela.</p>
      </section>
      <section className="cx-bloco">
        <h3 className="cx-bloco-titulo">Agente humano (até 7 dias)</h3>
        <p>Passadas as 24 horas, o CRM ainda responde por até <b>7 dias</b> marcando a mensagem como atendimento humano (permissão "Human Agent" do app). Depois disso, só quando a pessoa escrever de novo.</p>
      </section>
      <section className="cx-bloco">
        <h3 className="cx-bloco-titulo">O que abre a conversa</h3>
        <p>Mensagem direta, resposta a um story, menção da clínica em um story e clique em anúncio que leva para o Direct. Curtidas e comentários em publicações não abrem conversa.</p>
      </section>
      <section className="cx-bloco">
        <h3 className="cx-bloco-titulo">Notificações</h3>
        <p>Menções em story, reações e compartilhamentos ficam em <Link to="/crm/instagram/notificacoes">Notificações</Link> para não poluir as conversas.</p>
      </section>
    </div>
  </>
);

export const telefoneOuUsuario = (c: { usuario?: string | null; telefone: string }) => (c.usuario ? `@${c.usuario}` : telefoneBonito(c.telefone));
