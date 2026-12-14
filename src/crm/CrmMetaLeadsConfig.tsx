// CRM · Configurações › Anúncios da Meta (Lead Ads). Só admin. Prepara a conexão; a conta é ligada quando
// a Sabrine tiver o app da Meta: cola os dados aqui e cadastra o webhook (objeto Page, campo leadgen) no app.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  carregarConfig, carregarPessoas, chamarFuncao, crm, dataHora,
  type CrmEtapa, type CrmFunil, type CrmPessoa, type MetaConexao,
} from './crmClient';

type Form = {
  conexao_id?: string; nome: string; app_id: string; page_id: string; ad_account_id: string; app_secret: string; token: string;
  funil_id: string; etapa_id: string; responsavel_id: string; criar_tarefa: boolean;
};

const Copiar = ({ valor, rot }: { valor: string; rot: string }) => {
  const [ok, setOk] = useState(false);
  return (
    <div className="crm-copiar">
      <span>{rot}</span>
      <code>{valor}</code>
      <button type="button" className="crm-link" onClick={() => { void navigator.clipboard.writeText(valor); setOk(true); setTimeout(() => setOk(false), 1500); }}>{ok ? 'Copiado' : 'Copiar'}</button>
    </div>
  );
};

const STATUS: Record<MetaConexao['status'], string> = { desconectado: 'Não conferida', conectado: 'Conectada', erro: 'Com erro' };

export const CrmMetaLeadsConfig = () => {
  const [conexoes, setConexoes] = useState<MetaConexao[]>([]);
  const [webhook, setWebhook] = useState('');
  const [funis, setFunis] = useState<CrmFunil[]>([]);
  const [etapas, setEtapas] = useState<CrmEtapa[]>([]);
  const [pessoas, setPessoas] = useState<CrmPessoa[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  const recarregar = useCallback(async () => {
    const { data } = await crm.from('meta_conexoes').select('*').order('created_at');
    setConexoes((data ?? []) as MetaConexao[]);
  }, []);
  useEffect(() => {
    void recarregar();
    void chamarFuncao<{ webhook: string }>('meta-leads', { action: 'info' }).then((r) => setWebhook(r.data?.webhook ?? ''));
    void Promise.all([carregarConfig(), carregarPessoas()]).then(([c, p]) => { setFunis(c.funis); setEtapas(c.etapas); setPessoas(p); });
  }, [recarregar]);

  const acao = async (body: Record<string, unknown>, ok?: (d: any) => string) => {
    setOcupado(true); setMsg(null);
    const r = await chamarFuncao('meta-leads', body);
    setOcupado(false);
    await recarregar();
    if (r.error) { setMsg({ tipo: 'erro', texto: r.error }); return null; }
    if (ok) setMsg({ tipo: 'ok', texto: ok(r.data) });
    return r.data;
  };

  const novo = (): Form => {
    const f = funis.find((x) => x.padrao) ?? funis[0];
    return { nome: 'Anúncios da Meta', app_id: '', page_id: '', ad_account_id: '', app_secret: '', token: '', funil_id: f?.id ?? '', etapa_id: '', responsavel_id: '', criar_tarefa: true };
  };
  const editar = (c: MetaConexao): Form => ({
    conexao_id: c.id, nome: c.nome, app_id: c.app_id ?? '', page_id: c.page_id, ad_account_id: c.ad_account_id ?? '', app_secret: '', token: '',
    funil_id: c.funil_id ?? '', etapa_id: c.etapa_id ?? '', responsavel_id: c.responsavel_id ?? '', criar_tarefa: c.criar_tarefa,
  });

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const d = await acao({ action: 'salvar', ...form });
    if (d) {
      setForm(null);
      const c = (d as { conexao: MetaConexao }).conexao;
      setMsg(c.status === 'conectado'
        ? { tipo: 'ok', texto: `Conectada à Página ${c.page_nome ?? c.page_id}. Falta cadastrar o webhook no app da Meta (abaixo).` }
        : { tipo: 'erro', texto: `Salvo, mas não conectou: ${c.ultimo_erro ?? 'confira os dados.'}` });
    }
  };

  const etapasDoFunil = etapas.filter((x) => x.funil_id === form?.funil_id).sort((a, b) => a.ordem - b.ordem);
  const nomeEtapa = (id: string | null) => etapas.find((x) => x.id === id)?.nome;
  const nomePessoa = (id: string | null) => pessoas.find((p) => p.user_id === id)?.nome;

  return (
    <section className="cx-bloco crm-wa-config">
      <div className="cx-bloco-cab">
        <h2>Anúncios da Meta (Lead Ads)</h2>
        <button type="button" className="cx-btn cheio" onClick={() => setForm(novo())} disabled={ocupado}>Conectar Página</button>
      </div>
      <p className="cx-dica-esq">Quem preenche o formulário de um anúncio no Facebook ou Instagram entra sozinho no funil, com as respostas na ficha e uma tarefa para responder.</p>
      {msg && <p className={msg.tipo === 'erro' ? 'cx-erro' : 'crm-ok'} role={msg.tipo === 'erro' ? 'alert' : 'status'}>{msg.texto}</p>}

      {form && (
        <form className="cx-card crm-wa-meta" onSubmit={salvar}>
          <h3>{form.conexao_id ? 'Editar conexão' : 'Conectar Página de anúncios'}</h3>
          <p>No Gerenciador de Negócios da Sabrine: app (tipo Empresa) com o produto Webhooks; usuário do sistema com acesso ao app, à Página e à conta de anúncios; token permanente com <code>leads_retrieval</code>, <code>pages_show_list</code>, <code>pages_read_engagement</code>, <code>pages_manage_metadata</code>, <code>pages_manage_ads</code> e <code>ads_read</code> (o mesmo token alimenta o Meta Ads).</p>
          <div className="cx-form-grade">
            <label className="cx-campo"><span>Nome</span><input className="cx-input" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} maxLength={60} /></label>
            <label className="cx-campo"><span>ID da Página</span><input className="cx-input" value={form.page_id} onChange={(e) => setForm({ ...form, page_id: e.target.value })} inputMode="numeric" required /></label>
            <label className="cx-campo"><span>Conta de anúncios (act_…), para o Meta Ads</span><input className="cx-input" value={form.ad_account_id} onChange={(e) => setForm({ ...form, ad_account_id: e.target.value })} placeholder="act_1234567890" /></label>
            <label className="cx-campo"><span>App ID</span><input className="cx-input" value={form.app_id} onChange={(e) => setForm({ ...form, app_id: e.target.value })} inputMode="numeric" /></label>
            <label className="cx-campo"><span>App Secret {form.conexao_id ? '(vazio = mantém)' : ''}</span><input className="cx-input" type="password" autoComplete="new-password" value={form.app_secret} onChange={(e) => setForm({ ...form, app_secret: e.target.value })} /></label>
            <label className="cx-campo"><span>Token de acesso {form.conexao_id ? '(vazio = mantém)' : ''}</span><input className="cx-input" type="password" autoComplete="new-password" value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value })} /></label>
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
            <button type="submit" className="cx-btn cheio" disabled={ocupado}>{ocupado ? 'Conferindo…' : 'Salvar e conferir'}</button>
          </div>
        </form>
      )}

      {conexoes.length === 0 ? <p className="cx-vazio">Nenhuma Página conectada ainda.</p> : (
        <ul className="crm-wa-canais">
          {conexoes.map((c) => (
            <li key={c.id} className="crm-wa-canal">
              <div className="crm-wa-canal-cab">
                <div>
                  <b>{c.nome}</b>
                  <small>Página {c.page_nome ?? c.page_id} · vai para {nomeEtapa(c.etapa_id) ?? 'a primeira etapa'}{c.responsavel_id ? ` · ${nomePessoa(c.responsavel_id) ?? ''}` : ''}</small>
                </div>
                <span className={`crm-wa-status ${c.status}`}>{STATUS[c.status]}</span>
              </div>
              {c.ultimo_erro && <p className="cx-erro">{c.ultimo_erro}</p>}
              <div className="crm-wa-webhook">
                <p className="cx-dica-esq">No app da Meta › Webhooks › objeto <b>Page</b>: cole os dois valores e assine o campo <b>leadgen</b>.</p>
                {webhook && <Copiar rot="URL de retorno" valor={webhook} />}
                <Copiar rot="Verify token" valor={c.verify_token} />
              </div>
              {c.ultima_sincronizacao && <p className="cx-dica-esq">Última sincronização: {dataHora(c.ultima_sincronizacao)}</p>}
              <div className="crm-wa-botoes">
                <button type="button" className="cx-btn cheio" disabled={ocupado} onClick={() => void acao({ action: 'sincronizar', conexao_id: c.id }, (d) => `${d.formularios} formulários, ${d.vistos} leads lidos, ${d.novos} novos.`)}>Sincronizar agora</button>
                <button type="button" className="cx-btn vazado" disabled={ocupado} onClick={() => void acao({ action: 'testar', conexao_id: c.id }, () => 'Conexão conferida.')}>Conferir</button>
                <button type="button" className="cx-btn vazado" disabled={ocupado} onClick={() => void acao({ action: 'lead_teste', conexao_id: c.id }, () => 'Lead de teste criado: veja no funil e em Leads (depois apague o contato).')}>Gerar lead de teste</button>
                <button type="button" className="cx-btn vazado" onClick={() => setForm(editar(c))}>Editar</button>
                <button type="button" className="cx-btn vazado crm-apagar" disabled={ocupado} onClick={() => { if (window.confirm(`Apagar a conexão "${c.nome}"? Os contatos e leads já recebidos continuam.`)) void acao({ action: 'apagar', conexao_id: c.id }, () => 'Conexão apagada.'); }}>Apagar</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
