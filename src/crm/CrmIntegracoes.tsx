// CRM · Configurações › Integrações — no modelo da tela de Integrações do CRM Solvenza:
// submenu sublinhado (Conexões Meta, WhatsApp, Google Ads, Gemini, DeepSeek, OpenAI), cartões de conexão em
// duas colunas (rótulo, App ID, status, dados, Webhooks recolhível, Testar / Editar / Remover) e "Leads recebidos".
// As chaves de IA e a escolha de qual IA atende / transcreve ficam aqui (a aba "IA & Transcrição" saiu, a pedido).
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle, BarChart3, CheckCircle2, ChevronDown, ChevronRight, Copy, Inbox, KeyRound, Pencil, Plug, Plus,
  RefreshCw, Sparkles, Trash2, Webhook,
} from 'lucide-react';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { CrmJanela } from './CrmUi';
import { LinkFicha } from './fichaLink';
import { CrmWhatsAppConfig } from './CrmWhatsAppConfig';
import { ChaveCampo, MODELOS, useAjustes, useChaves } from './CrmConfigAbas';
import {
  carregarConfig, carregarPessoas, chamarFuncao, crm, dataHora,
  type CrmEtapa, type CrmFunil, type CrmPessoa, type MetaConexao, type MetaLead,
} from './crmClient';
import './google-ads.css';
import { confirmar } from '@/lib/dialogo';

type Aba = 'meta' | 'whatsapp' | 'google' | 'gemini' | 'deepseek' | 'openai';
const ABAS: { id: Aba; rot: string }[] = [
  { id: 'meta', rot: 'Conexões Meta' }, { id: 'whatsapp', rot: 'WhatsApp' }, { id: 'google', rot: 'Google Ads' },
  { id: 'gemini', rot: 'Gemini' }, { id: 'deepseek', rot: 'DeepSeek' }, { id: 'openai', rot: 'OpenAI' },
];

export const CrmIntegracoes = () => {
  const { ehAdmin } = useNpAuth();
  const [params, setParams] = useSearchParams();
  const aba = (ABAS.some((a) => a.id === params.get('aba')) ? params.get('aba') : 'meta') as Aba;
  const [ativas, setAtivas] = useState(0);
  useEffect(() => {
    void crm.from('meta_conexoes').select('id', { count: 'exact', head: true }).eq('status', 'conectado')
      .then(({ count }: { count: number | null }) => setAtivas(count ?? 0));
  }, []);

  return (
    <div className="ig">
      <div>
        <h2 className="ig-titulo">Integrações</h2>
        <p className="ig-sub">Contas e chaves que o CRM usa para conversar com outras plataformas.</p>
      </div>
      <nav className="ig-abas" aria-label="Integrações">
        {ABAS.map((a) => (
          <button key={a.id} type="button" className={aba === a.id ? 'ativo' : ''} onClick={() => setParams({ aba: a.id }, { replace: true })}>
            {a.rot}{a.id === 'meta' && ativas > 0 && <em>{ativas}</em>}
          </button>
        ))}
      </nav>
      {!ehAdmin && <div className="ig-card ig-tracejado"><p className="ig-sub">Apenas a administração gerencia integrações.</p></div>}
      {aba === 'meta' && <ConexoesMeta aoContar={setAtivas} />}
      {aba === 'whatsapp' && <div className="ig-estreito"><CrmWhatsAppConfig /></div>}
      {aba === 'google' && <GoogleAdsCard />}
      {(aba === 'gemini' || aba === 'deepseek' || aba === 'openai') && <ProvedorIa provedor={aba} />}
    </div>
  );
};

// ------------------------------------------------------------------ Conexões Meta
type Form = {
  conexao_id?: string; nome: string; app_id: string; page_id: string; ad_account_id: string; app_secret: string; token: string;
  funil_id: string; etapa_id: string; responsavel_id: string; criar_tarefa: boolean;
};
const STATUS_TOM: Record<MetaConexao['status'], string> = { conectado: 'ok', erro: 'erro', desconectado: 'pendente' };
const STATUS_ROT: Record<MetaConexao['status'], string> = { conectado: 'Conectado', erro: 'Erro', desconectado: 'Pendente' };

const CopiarLinha = ({ rot, valor }: { rot: string; valor: string }) => {
  const [ok, setOk] = useState(false);
  return (
    <div className="ig-copiar">
      <p>{rot}</p>
      <div>
        <code>{valor || '—'}</code>
        <button type="button" className="ig-ico" disabled={!valor} aria-label={`Copiar ${rot}`} title={ok ? 'Copiado' : 'Copiar'}
          onClick={() => { void navigator.clipboard.writeText(valor); setOk(true); setTimeout(() => setOk(false), 1500); }}>
          {ok ? <CheckCircle2 /> : <Copy />}
        </button>
      </div>
    </div>
  );
};

const ConexoesMeta = ({ aoContar }: { aoContar: (n: number) => void }) => {
  const { ehAdmin } = useNpAuth();
  const [conexoes, setConexoes] = useState<MetaConexao[] | null>(null);
  const [leads, setLeads] = useState<MetaLead[]>([]);
  const [totalLeads, setTotalLeads] = useState(0);
  const [leadsAbertos, setLeadsAbertos] = useState(false);
  const [webhook, setWebhook] = useState('');
  const [funis, setFunis] = useState<CrmFunil[]>([]);
  const [etapas, setEtapas] = useState<CrmEtapa[]>([]);
  const [pessoas, setPessoas] = useState<CrmPessoa[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  const recarregar = useCallback(async () => {
    const [c, l] = await Promise.all([
      crm.from('meta_conexoes').select('*').order('created_at'),
      crm.from('meta_leads').select('*', { count: 'exact' }).order('created_at', { ascending: false }).limit(50),
    ]);
    const lista = (c.data ?? []) as MetaConexao[];
    setConexoes(lista); aoContar(lista.filter((x) => x.status === 'conectado').length);
    setLeads((l.data ?? []) as MetaLead[]); setTotalLeads(l.count ?? 0);
  }, [aoContar]);
  useEffect(() => {
    void recarregar();
    void chamarFuncao<{ webhook: string }>('meta-leads', { action: 'info' }).then((r) => setWebhook(r.data?.webhook ?? ''));
    void Promise.all([carregarConfig(), carregarPessoas()]).then(([c, p]) => { setFunis(c.funis); setEtapas(c.etapas); setPessoas(p); });
  }, [recarregar]);

  const acao = async (id: string, body: Record<string, unknown>, ok?: (d: any) => string) => {
    setOcupado(id); setMsg(null);
    const r = await chamarFuncao('meta-leads', body);
    setOcupado(null);
    await recarregar();
    if (r.error) { setMsg({ tipo: 'erro', texto: r.error }); return null; }
    if (ok) setMsg({ tipo: 'ok', texto: ok(r.data) });
    return r.data;
  };
  const novo = (): Form => {
    const f = funis.find((x) => x.padrao) ?? funis[0];
    return { nome: '', app_id: '', page_id: '', ad_account_id: '', app_secret: '', token: '', funil_id: f?.id ?? '', etapa_id: '', responsavel_id: '', criar_tarefa: true };
  };
  const editar = (c: MetaConexao): Form => ({
    conexao_id: c.id, nome: c.nome, app_id: c.app_id ?? '', page_id: c.page_id, ad_account_id: c.ad_account_id ?? '', app_secret: '', token: '',
    funil_id: c.funil_id ?? '', etapa_id: c.etapa_id ?? '', responsavel_id: c.responsavel_id ?? '', criar_tarefa: c.criar_tarefa,
  });
  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const d = await acao('form', { action: 'salvar', ...form });
    if (d) {
      setForm(null);
      const c = (d as { conexao: MetaConexao }).conexao;
      setMsg(c.status === 'conectado'
        ? { tipo: 'ok', texto: `Conectada à Página ${c.page_nome ?? c.page_id}. Falta cadastrar o webhook no app da Meta (em Webhooks, no cartão).` }
        : { tipo: 'erro', texto: `Salvo, mas não conectou: ${c.ultimo_erro ?? 'confira os dados.'}` });
    }
  };
  const etapasDoFunil = etapas.filter((x) => x.funil_id === form?.funil_id).sort((a, b) => a.ordem - b.ordem);
  const ativas = (conexoes ?? []).filter((c) => c.status === 'conectado').length;

  return (
    <div className="ig-pilha">
      <div className="ig-barra">
        <p className="ig-sub">{conexoes === null ? 'Carregando…' : `${conexoes.length} ${conexoes.length === 1 ? 'conexão' : 'conexões'} · ${ativas} ${ativas === 1 ? 'ativa' : 'ativas'}`}</p>
        <div className="ig-botoes">
          <Link className="ig-btn" to="/crm/meta-ads"><BarChart3 /> Métricas de Ads</Link>
          <Link className="ig-btn" to="/crm/instagram/painel"><BarChart3 /> Insights Página/IG</Link>
          {ehAdmin && <button type="button" className="ig-btn cheio" onClick={() => setForm(novo())}><Plus /> Nova conexão Meta</button>}
        </div>
      </div>
      {msg && <p className={msg.tipo === 'erro' ? 'cx-erro' : 'crm-ok'} role={msg.tipo === 'erro' ? 'alert' : 'status'}>{msg.texto}</p>}

      {conexoes === null ? null : conexoes.length === 0 ? (
        <div className="ig-card ig-vazio">
          <Plug />
          <p className="ig-sub">Nenhuma conexão Meta ainda.</p>
          {ehAdmin && <button type="button" className="ig-btn cheio" onClick={() => setForm(novo())}><Plus /> Conectar conta Meta</button>}
        </div>
      ) : (
        <div className="ig-grade">
          {conexoes.map((c) => (
            <article key={c.id} className="ig-card">
              <header className="ig-card-cab">
                <div>
                  <h3>{c.nome}</h3>
                  <p className="ig-mono">App ID: {c.app_id || '—'}</p>
                </div>
                <span className={`ig-status ${STATUS_TOM[c.status]}`}>
                  {c.status === 'conectado' ? <CheckCircle2 /> : c.status === 'erro' ? <AlertTriangle /> : <KeyRound />}{STATUS_ROT[c.status]}
                </span>
              </header>
              <dl className="ig-dados">
                {c.ad_account_id && <><dt>Conta de anúncios</dt><dd className="ig-mono">{c.ad_account_id}</dd></>}
                <dt>Página</dt><dd className="ig-mono">{c.page_id}{c.page_nome ? <span> · {c.page_nome}</span> : null}</dd>
                <dt>Token</dt><dd>{c.status === 'desconectado' && !c.verificado_em ? 'não conferido' : 'salvo'}</dd>
                <dt>Leads vão para</dt><dd>{etapas.find((x) => x.id === c.etapa_id)?.nome ?? 'a primeira etapa'}{c.responsavel_id ? ` · ${pessoas.find((p) => p.user_id === c.responsavel_id)?.nome ?? ''}` : ''}</dd>
                {c.ultima_sincronizacao && <><dt>Última sincronização</dt><dd>{dataHora(c.ultima_sincronizacao)}</dd></>}
              </dl>
              {c.status === 'erro' && c.ultimo_erro && <p className="ig-erro">{c.ultimo_erro}</p>}
              {ehAdmin && (
                <details className="ig-webhooks">
                  <summary><Webhook /> Webhooks (Meta) <ChevronRight className="ig-seta" /></summary>
                  <div>
                    <CopiarLinha rot="Callback — Lead Ads (objeto Page, campo leadgen)" valor={webhook} />
                    <CopiarLinha rot="Verify token" valor={c.verify_token} />
                    <p className="ig-nota">Lead Ads: requer <code>leads_retrieval</code> + o <b>ID da Página</b> preenchido. O mesmo token alimenta as métricas do Meta Ads (<code>ads_read</code>).</p>
                    <div className="ig-botoes">
                      <button type="button" className="ig-btn" disabled={!!ocupado} onClick={() => void acao(c.id, { action: 'sincronizar', conexao_id: c.id }, (d) => `${d.formularios} formulários, ${d.vistos} leads lidos, ${d.novos} novos.`)}><RefreshCw /> Sincronizar leads</button>
                      <button type="button" className="ig-btn" disabled={!!ocupado} onClick={() => void acao(c.id, { action: 'lead_teste', conexao_id: c.id }, () => 'Lead de teste criado: veja no funil (depois apague o contato).')}>Gerar lead de teste</button>
                    </div>
                  </div>
                </details>
              )}
              {ehAdmin && (
                <div className="ig-botoes">
                  <button type="button" className="ig-btn" disabled={ocupado === c.id} onClick={() => void acao(c.id, { action: 'testar', conexao_id: c.id }, () => 'Conexão conferida.')}><RefreshCw /> Testar</button>
                  <button type="button" className="ig-btn" onClick={() => setForm(editar(c))}><Pencil /> Editar</button>
                  <button type="button" className="ig-btn fantasma perigo" disabled={ocupado === c.id}
                    onClick={async () => { if (await confirmar(`Remover a conexão "${c.nome}"? Os contatos e leads já recebidos continuam.`)) void acao(c.id, { action: 'apagar', conexao_id: c.id }, () => 'Conexão removida.'); }}>
                    <Trash2 /> Remover
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {conexoes !== null && (
        <article className="ig-card">
          <button type="button" className="ig-leads-cab" aria-expanded={leadsAbertos} onClick={() => setLeadsAbertos((v) => !v)}>
            {leadsAbertos ? <ChevronDown className="ig-cinza" /> : <ChevronRight className="ig-cinza" />}
            <h3><Inbox /> Leads recebidos (Lead Ads) <em>{totalLeads}</em></h3>
            {!leadsAbertos && <span className="ig-sub ig-dir">clique para ver</span>}
          </button>
          {leadsAbertos && (leads.length === 0 ? (
            <p className="ig-sub ig-centro">Nenhum lead recebido ainda. Assim que o webhook estiver configurado na Meta, os leads dos formulários de anúncio aparecem aqui e viram contatos automaticamente.</p>
          ) : (
            <ul className="ig-leads">
              {leads.map((l) => (
                <li key={l.id}>
                  <div>
                    <b>{l.nome || l.email || l.telefone || 'Lead'}</b>
                    <small>{[l.email, l.telefone].filter(Boolean).join(' · ') || '—'}{l.form_nome ? ` · ${l.form_nome}` : ''}</small>
                    {l.erro && <small className="ig-vermelho">{l.erro}</small>}
                  </div>
                  <div className="ig-leads-dir">
                    <small>{new Date(l.criado_em_meta ?? l.created_at).toLocaleString('pt-BR')}</small>
                    {l.contato_id
                      ? <LinkFicha className="ig-status ok" id={l.contato_id}>{l.contato_novo ? 'Contato criado' : 'Contato existente'}</LinkFicha>
                      : <span className="ig-status erro">Erro</span>}
                  </div>
                </li>
              ))}
            </ul>
          ))}
        </article>
      )}

      {form && (
        <CrmJanela titulo={form.conexao_id ? 'Editar conexão Meta' : 'Nova conexão Meta'} aoFechar={() => setForm(null)}>
          <form className="cx-form" onSubmit={salvar}>
            <p className="ig-sub">Cole as credenciais do App da Meta. O App Secret e o Access Token ficam guardados apenas no servidor. Use um <b>Access Token de Usuário do Sistema</b> (Business Manager › Configurações › Usuários do sistema) com <code>leads_retrieval</code>, <code>pages_show_list</code>, <code>pages_read_engagement</code>, <code>pages_manage_metadata</code>, <code>pages_manage_ads</code> e <code>ads_read</code>.</p>
            <label className="cx-campo"><span>Rótulo da conta</span><input className="cx-input" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} maxLength={60} placeholder="Ex.: Página da Sabrine Nutri" required /></label>
            <div className="cx-form-grade">
              <label className="cx-campo"><span>App ID</span><input className="cx-input" value={form.app_id} onChange={(e) => setForm({ ...form, app_id: e.target.value })} inputMode="numeric" placeholder="1234567890" /></label>
              <label className="cx-campo"><span>App Secret {form.conexao_id && <small>(vazio = mantém)</small>}</span><input className="cx-input" type="password" autoComplete="new-password" value={form.app_secret} onChange={(e) => setForm({ ...form, app_secret: e.target.value })} placeholder={form.conexao_id ? '••••••••' : 'app secret'} /></label>
            </div>
            <label className="cx-campo"><span>Access Token {form.conexao_id && <small>(vazio = mantém)</small>}</span><input className="cx-input" type="password" autoComplete="new-password" value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value })} placeholder={form.conexao_id ? '••••••••' : 'token de usuário do sistema'} /></label>
            <div className="cx-form-grade">
              <label className="cx-campo"><span>Conta de anúncios (act_…)</span><input className="cx-input" value={form.ad_account_id} onChange={(e) => setForm({ ...form, ad_account_id: e.target.value })} placeholder="act_1234567890" /></label>
              <label className="cx-campo"><span>Página (Page ID)</span><input className="cx-input" value={form.page_id} onChange={(e) => setForm({ ...form, page_id: e.target.value })} inputMode="numeric" required /></label>
            </div>
            <fieldset className="cx-fieldset">
              <legend>Para onde vai o lead</legend>
              <div className="cx-form-grade">
                <label className="cx-campo"><span>Funil</span>
                  <select className="cx-input" value={form.funil_id} onChange={(e) => setForm({ ...form, funil_id: e.target.value, etapa_id: '' })}>
                    {funis.filter((f) => !f.arquivado).map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                  </select>
                </label>
                <label className="cx-campo"><span>Etapa</span>
                  <select className="cx-input" value={form.etapa_id} onChange={(e) => setForm({ ...form, etapa_id: e.target.value })}>
                    <option value="">Primeira etapa</option>
                    {etapasDoFunil.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                  </select>
                </label>
                <label className="cx-campo"><span>Responsável</span>
                  <select className="cx-input" value={form.responsavel_id} onChange={(e) => setForm({ ...form, responsavel_id: e.target.value })}>
                    <option value="">Ninguém</option>
                    {pessoas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nome}</option>)}
                  </select>
                </label>
              </div>
              <label className="crm-check"><input type="checkbox" checked={form.criar_tarefa} onChange={(e) => setForm({ ...form, criar_tarefa: e.target.checked })} /> Criar tarefa "responder o lead" (prazo de 1 hora)</label>
            </fieldset>
            <div className="crm-form-acoes">
              <button type="button" className="cx-btn vazado" onClick={() => setForm(null)}>Cancelar</button>
              <button type="submit" className="cx-btn cheio" disabled={ocupado === 'form' || !form.nome.trim() || !form.page_id.trim()}>{ocupado === 'form' ? 'Salvando…' : 'Salvar e validar'}</button>
            </div>
          </form>
        </CrmJanela>
      )}
    </div>
  );
};

// ------------------------------------------------------------------ Google Ads
type GadsEstado = { clientId: string; temSecret: boolean; conta: string; conectado: boolean; conectadoEm: string | null; conectadoPor: string | null; redirectUri: string; ultimoSync: string | null; desconectadoEm: string | null; erroSync: string | null };
type GadsTeste = { ok: boolean; nome?: string | null; id?: string; moeda?: string | null; fuso?: string | null; error?: string };
const contaFmt = (c: string) => (c.length === 10 ? `${c.slice(0, 3)}-${c.slice(3, 6)}-${c.slice(6)}` : c);

/** Google Ads: conexão em 3 passos (credenciais do Google Cloud, autorizar com a conta Google, testar). */
const GoogleAdsCard = () => {
  const { ehAdmin } = useNpAuth();
  const [params, setParams] = useSearchParams();
  const [info, setInfo] = useState<GadsEstado | null>(null);
  const [form, setForm] = useState({ clientId: '', clientSecret: '', conta: '' });
  const [ocupado, setOcupado] = useState('');
  const [teste, setTeste] = useState<GadsTeste | null>(null);
  const [aviso, setAviso] = useState<{ ok: boolean; t: string } | null>(null);
  const carregar = useCallback(async () => {
    const r = await chamarFuncao<GadsEstado>('google-ads', { action: 'estado' });
    if (r.data) { setInfo(r.data); setForm((f) => ({ clientId: f.clientId || r.data!.clientId, clientSecret: '', conta: f.conta || contaFmt(r.data!.conta) })); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  // volta da tela do Google: ?google_ads=ok|erro&msg=
  useEffect(() => {
    const st = params.get('google_ads'); if (!st) return;
    setAviso(st === 'ok' ? { ok: true, t: 'Google Ads conectado. Os últimos 90 dias já foram trazidos; clique em "Testar conexão" para conferir.' } : { ok: false, t: params.get('msg') || 'Falha na autorização.' });
    const n = new URLSearchParams(params); n.delete('google_ads'); n.delete('msg'); setParams(n, { replace: true });
  }, [params, setParams]);
  const acao = async <T,>(nome: string, extra: Record<string, unknown> = {}) => {
    setOcupado(nome);
    const r = await chamarFuncao<T>('google-ads', { action: nome, ...extra });
    setOcupado('');
    return r;
  };
  const salvar = async (e: FormEvent) => {
    e.preventDefault(); setAviso(null);
    const r = await acao('salvar', { clientId: form.clientId.trim(), clientSecret: form.clientSecret.trim(), conta: form.conta });
    setAviso(r.error ? { ok: false, t: r.error } : { ok: true, t: 'Credenciais salvas.' }); setTeste(null); await carregar();
  };
  const conectar = async () => {
    const r = await acao<{ url: string }>('url_login');
    if (r.error || !r.data?.url) { setAviso({ ok: false, t: r.error ?? 'Não foi possível abrir o login do Google.' }); return; }
    window.location.href = r.data.url; // vai para o login do Google e volta para esta tela
  };
  const testar = async () => { const r = await acao<GadsTeste>('testar'); setTeste(r.error ? { ok: false, error: r.error } : r.data ?? null); };
  const desconectar = async () => {
    if (!await confirmar('Desconectar o Google Ads? O CRM para de atualizar os números até conectar de novo (os já trazidos continuam salvos).')) return;
    const r = await acao('desconectar'); setTeste(null); await carregar();
    setAviso(r.error ? { ok: false, t: r.error } : { ok: true, t: 'Google Ads desconectado.' });
  };
  const credOk = !!info?.clientId && !!info?.temSecret && !!info?.conta;
  return (
    <div className="ig-estreito ig-pilha">
      <article className="ig-card">
        <header className="ig-card-cab">
          <div><h3>Google Ads</h3><p className="ig-sub">Investimento, cliques, conversões, anúncios e palavras-chave das campanhas do Google (somente leitura).</p></div>
          {info && (info.desconectadoEm ? <span className="ig-status erro"><AlertTriangle /> Desconectado</span>
            : info.conectado ? <span className="ig-status ok"><CheckCircle2 /> Conectado</span> : <span className="ig-status pendente"><KeyRound /> Não conectado</span>)}
        </header>
        {aviso && <p className={aviso.ok ? 'ig-sub' : 'ig-erro'} role="status">{aviso.t}</p>}
        {info?.desconectadoEm && <p className="ig-erro">O Google cortou a autorização em {dataHora(info.desconectadoEm)}. Os dados já trazidos continuam salvos. Clique em Reconectar (passo 2): ao voltar, o CRM busca o que ficou para trás.</p>}
        {!ehAdmin ? <p className="ig-sub">{info?.conectado ? 'Conta conectada.' : 'Só a administração configura.'}</p> : (
          <>
            <form className="ga-passo" onSubmit={(e) => void salvar(e)}>
              <p className="ga-passo-tit">1. Credenciais do Google Cloud</p>
              <p className="ig-sub">No Google Cloud da clínica, crie um cliente OAuth do tipo "Aplicativo da Web", ative a Google Ads API e cadastre este endereço em "URIs de redirecionamento autorizados":</p>
              <CopiarLinha rot="URI de redirecionamento" valor={info?.redirectUri ?? ''} />
              <label className="cx-campo"><span>ID do cliente (Client ID)</span><input className="cx-input" value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} placeholder="….apps.googleusercontent.com" autoComplete="off" spellCheck={false} /></label>
              <label className="cx-campo"><span>Chave secreta do cliente (Client Secret)</span><input className="cx-input" type="password" value={form.clientSecret} onChange={(e) => setForm({ ...form, clientSecret: e.target.value })} placeholder={info?.temSecret ? 'Salva: preencha só para trocar' : 'Cole a chave secreta'} autoComplete="new-password" spellCheck={false} /></label>
              <label className="cx-campo"><span>ID da conta de anúncios</span><input className="cx-input ga-conta" value={form.conta} onChange={(e) => setForm({ ...form, conta: e.target.value })} placeholder="123-456-7890" autoComplete="off" inputMode="numeric" /></label>
              <div className="ig-botoes"><button type="submit" className="ig-btn cheio" disabled={ocupado !== '' || !form.clientId.trim() || (!form.clientSecret.trim() && !info?.temSecret)}>{ocupado === 'salvar' ? 'Salvando…' : 'Salvar credenciais'}</button></div>
            </form>
            <div className="ga-passo">
              <p className="ga-passo-tit">2. Autorizar com a conta Google</p>
              <p className="ig-sub">{info?.conectado ? <>Autorizado{info.conectadoPor ? <> por <b>{info.conectadoPor}</b></> : null}{info.conectadoEm ? <> em {dataHora(info.conectadoEm)}</> : null}.</> : 'Entre com a conta do Google que administra os anúncios da Sabrine e autorize o acesso ao Google Ads.'}</p>
              <div className="ig-botoes">
                <button type="button" className={`ig-btn${info?.conectado ? '' : ' cheio'}`} onClick={() => void conectar()} disabled={ocupado !== '' || !credOk} title={credOk ? '' : 'Salve as credenciais primeiro'}><Plug /> {ocupado === 'url_login' ? 'Abrindo o Google…' : info?.conectado ? 'Reconectar' : 'Conectar Google Ads'}</button>
                {info?.conectado && <button type="button" className="ig-btn fantasma perigo" onClick={() => void desconectar()} disabled={ocupado !== ''}>Desconectar</button>}
              </div>
            </div>
            <div className="ga-passo">
              <p className="ga-passo-tit">3. Testar conexão</p>
              <div className="ig-botoes">
                <button type="button" className="ig-btn" onClick={() => void testar()} disabled={ocupado !== '' || !info?.conectado}><RefreshCw /> {ocupado === 'testar' ? 'Testando…' : 'Testar conexão'}</button>
                <Link className="ig-btn" to="/crm/google-ads"><BarChart3 /> Abrir Google Ads</Link>
              </div>
              {teste && (teste.ok
                ? <p className="ig-sub"><CheckCircle2 className="ga-ok-ico" /> Funcionando. Conta <b>{teste.nome || '—'}</b> ({contaFmt(String(teste.id ?? ''))}){teste.moeda ? ` · moeda ${teste.moeda}` : ''}{teste.fuso ? ` · fuso ${teste.fuso}` : ''}.</p>
                : <p className="ig-erro">{teste.error}</p>)}
              {info?.erroSync && <p className="ig-erro">Última atualização falhou: {info.erroSync}</p>}
            </div>
          </>
        )}
      </article>
    </div>
  );
};

// ------------------------------------------------------------------ provedores de IA (chave + onde usa)
const INFO: Record<'gemini' | 'deepseek' | 'openai', { nome: string; descricao: string; site: string; ia: boolean; stt: boolean }> = {
  gemini: { nome: 'Gemini (Google)', descricao: 'IA do Google. Atende no WhatsApp, preenche a triagem e transcreve os áudios das famílias.', site: 'https://aistudio.google.com/app/apikey', ia: true, stt: true },
  deepseek: { nome: 'DeepSeek', descricao: 'Modelo de IA mais barato para o atendimento no WhatsApp e a triagem (não transcreve áudio).', site: 'https://platform.deepseek.com/api_keys', ia: true, stt: false },
  openai: { nome: 'OpenAI', descricao: 'Modelos da OpenAI para o atendimento e a triagem, e transcrição de áudio (gpt-4o-transcribe).', site: 'https://platform.openai.com/api-keys', ia: true, stt: true },
};

const ProvedorIa = ({ provedor }: { provedor: 'gemini' | 'deepseek' | 'openai' }) => {
  const { ehAdmin } = useNpAuth();
  const { aj, salvar } = useAjustes();
  const { chaves, recarregar } = useChaves();
  const [salvo, setSalvo] = useState('');
  const info = INFO[provedor];
  const tem = !!chaves[provedor];
  const usaIa = aj?.ia_provedor === provedor;
  const usaStt = aj?.stt_provedor === provedor;
  const mudar = async (patch: Record<string, string>) => { if (await salvar(patch)) { setSalvo('Salvo.'); setTimeout(() => setSalvo(''), 1500); } };
  const modelosIa = MODELOS[provedor];
  const modelosStt = MODELOS[provedor === 'openai' ? 'openai-stt' : 'gemini-stt'];

  return (
    <div className="ig-estreito">
      <article className="ig-card">
        <header className="ig-card-cab">
          <div><h3><Sparkles /> {info.nome}</h3><p className="ig-sub">{info.descricao}</p></div>
          {tem ? <span className="ig-status cheio">Chave salva</span> : <span className="ig-status contorno">Sem chave</span>}
        </header>
        <div className="ig-caixa">
          <p className="ig-rotulo">Em uso {salvo && <span className="cx-salvo">{salvo}</span>}</p>
          {aj === null ? <p className="ig-sub">…</p> : (
            <ul className="ig-usos">
              {info.ia && (
                <li>
                  <span><b>Atendimento IA e triagem</b>{usaIa ? ` · ${aj.ia_modelo}` : ''}</span>
                  {usaIa ? (
                    <select className="cx-input cx-curto" value={aj.ia_modelo} disabled={!ehAdmin} onChange={(e) => void mudar({ ia_modelo: e.target.value })} aria-label="Modelo do atendimento">
                      {[...new Set([aj.ia_modelo, ...modelosIa])].map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  ) : ehAdmin ? <button type="button" className="ig-btn" onClick={() => void mudar({ ia_provedor: provedor, ia_modelo: modelosIa[0] })}>Usar este</button> : <span className="ig-sub">Não</span>}
                </li>
              )}
              {info.stt && (
                <li>
                  <span><b>Transcrição dos áudios</b>{usaStt ? ` · ${aj.stt_modelo}` : ''}</span>
                  {usaStt ? (
                    <select className="cx-input cx-curto" value={aj.stt_modelo} disabled={!ehAdmin} onChange={(e) => void mudar({ stt_modelo: e.target.value })} aria-label="Modelo da transcrição">
                      {[...new Set([aj.stt_modelo, ...modelosStt])].map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  ) : ehAdmin ? <button type="button" className="ig-btn" onClick={() => void mudar({ stt_provedor: provedor, stt_modelo: modelosStt[0] })}>Usar este</button> : <span className="ig-sub">Não</span>}
                </li>
              )}
            </ul>
          )}
        </div>
        {ehAdmin ? <ChaveCampo nome={provedor} info={chaves[provedor]} aoMudar={() => void recarregar()} /> : <p className="ig-sub">Apenas a administração altera a chave.</p>}
        <div className="ig-rodape">
          <a href={info.site} target="_blank" rel="noopener noreferrer">Onde gerar a chave ↗</a>
          <Link to="/crm/config/uso-da-api">Ver o gasto em Uso da API →</Link>
        </div>
      </article>
    </div>
  );
};
