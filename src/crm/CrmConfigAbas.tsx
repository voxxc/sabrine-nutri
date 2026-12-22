// CRM · abas das Configurações: IA & Transcrição, Uso da API, Integrações, Equipe, Resend / E-mail, Segurança.
// (Kanban fica em CrmConfigKanban.tsx.)
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { supabase } from '@/lib/supabase';
import { CrmSecao } from './CrmConfigLayout';
import { CrmWhatsAppConfig } from './CrmWhatsAppConfig';
import { CrmMetaLeadsConfig } from './CrmMetaLeadsConfig';
import { chamarFuncao, crm, dataHora } from './crmClient';
import { CalendarDays, Headset, KeyRound, Lock, LockOpen, Mail, Search, ShieldCheck, Smartphone, Stethoscope, UserPlus, Users } from 'lucide-react';
import { CrmEquipeWhatsApp } from './CrmEquipeWhatsApp';

type Msg = { tipo: 'ok' | 'erro'; texto: string } | null;
const Aviso = ({ msg }: { msg: Msg }) => (msg ? <p className={msg.tipo === 'erro' ? 'cx-erro' : 'crm-ok'} role={msg.tipo === 'erro' ? 'alert' : 'status'}>{msg.texto}</p> : null);

type ChaveInfo = { nome: string; final: string; testada_em: string | null; teste_ok: boolean | null; teste_msg: string | null };
type Ajustes = { stt_provedor: string; stt_modelo: string; stt_idioma: string; ia_provedor: string; ia_modelo: string; email_remetente: string | null; email_nome: string | null };

const useChaves = () => {
  const [chaves, setChaves] = useState<Record<string, ChaveInfo>>({});
  const recarregar = useCallback(async () => {
    const r = await chamarFuncao<{ chaves: ChaveInfo[] }>('crm-ajustes', { action: 'chaves' });
    setChaves(Object.fromEntries((r.data?.chaves ?? []).map((c) => [c.nome, c])));
  }, []);
  useEffect(() => { void recarregar(); }, [recarregar]);
  return { chaves, recarregar };
};
const useAjustes = () => {
  const [aj, setAj] = useState<Ajustes | null>(null);
  useEffect(() => { void crm.from('crm_ajustes').select('*').maybeSingle().then(({ data }: { data: Ajustes | null }) => setAj(data)); }, []);
  const salvar = async (patch: Partial<Ajustes>) => {
    setAj((a) => (a ? { ...a, ...patch } : a));
    const { error } = await crm.from('crm_ajustes').update(patch).eq('id', true);
    return !error;
  };
  return { aj, salvar };
};

const ROTULO_SERVICO: Record<string, string> = { deepgram: 'Deepgram', openai: 'OpenAI', gemini: 'Google Gemini', deepseek: 'DeepSeek', resend: 'Resend' };

/** Campo de chave de API: mostra só o final, salva e testa no servidor. */
const ChaveCampo = ({ nome, info, aoMudar }: { nome: string; info?: ChaveInfo; aoMudar: () => void }) => {
  const [valor, setValor] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const acao = async (action: string, extra: Record<string, unknown> = {}) => {
    setOcupado(true); setMsg(null);
    const r = await chamarFuncao<{ ok: boolean; msg: string }>('crm-ajustes', { action, nome, ...extra });
    setOcupado(false);
    if (r.error) setMsg({ tipo: 'erro', texto: r.error });
    else if (r.data && 'msg' in r.data) setMsg({ tipo: r.data.ok ? 'ok' : 'erro', texto: r.data.msg });
    setValor('');
    aoMudar();
  };
  return (
    <div className="cx-chave">
      <div className="cx-chave-status">
        {info ? (
          <>
            <span className={`cx-tag ${info.teste_ok ? 'boa' : info.teste_ok === false ? 'atencao' : 'info'}`}>{info.teste_ok ? 'Funcionando' : info.teste_ok === false ? 'Com erro' : 'Cadastrada'}</span>
            <span className="cx-dica-esq">Chave {ROTULO_SERVICO[nome]} terminando em <b>{info.final}</b>{info.testada_em ? ` · testada em ${dataHora(info.testada_em)}` : ''}</span>
          </>
        ) : <span className="cx-dica-esq">Nenhuma chave {ROTULO_SERVICO[nome]} cadastrada.</span>}
      </div>
      <form className="cx-chave-linha" onSubmit={(e) => { e.preventDefault(); if (valor.trim()) void acao('salvar_chave', { valor }); }}>
        <input className="cx-input" type="password" autoComplete="new-password" value={valor} onChange={(e) => setValor(e.target.value)} placeholder={info ? 'Colar nova chave para trocar' : 'Colar a chave'} aria-label={`Chave ${ROTULO_SERVICO[nome]}`} />
        <button className="cx-btn cheio" type="submit" disabled={ocupado || !valor.trim()}>Salvar</button>
        {info && <button className="cx-btn" type="button" disabled={ocupado} onClick={() => void acao('testar_chave')}>Testar</button>}
        {info && <button className="cx-btn" type="button" disabled={ocupado} onClick={() => { if (window.confirm('Apagar esta chave?')) void acao('apagar_chave'); }}>Apagar</button>}
      </form>
      <Aviso msg={msg} />
    </div>
  );
};

const Passo = ({ n, titulo, sub, children }: { n: number; titulo: string; sub: string; children: React.ReactNode }) => (
  <div className="cx-passo">
    <div className="cx-passo-cab"><span className="cx-passo-n">{n}</span><div><b>{titulo}</b><p className="cx-dica-esq">{sub}</p></div></div>
    {children}
  </div>
);

// ------------------------------------------------------------------ IA & Transcrição
const MODELOS: Record<string, string[]> = {
  deepgram: ['nova-3', 'nova-2'],
  'openai-stt': ['gpt-4o-transcribe', 'gpt-4o-mini-transcribe', 'whisper-1'],
  'gemini-stt': ['gemini-2.5-flash', 'gemini-2.5-pro'],
  gemini: ['gemini-2.5-flash', 'gemini-2.5-pro'],
  openai: ['gpt-4.1-mini', 'gpt-4.1'],
  deepseek: ['deepseek-chat', 'deepseek-reasoner'],
};

export const CrmConfigIA = () => {
  const { aj, salvar } = useAjustes();
  const { chaves, recarregar } = useChaves();
  const [salvo, setSalvo] = useState('');
  if (!aj) return <p className="cx-lead">Carregando…</p>;
  const mudar = async (patch: Partial<Ajustes>) => { if (await salvar(patch)) { setSalvo('Salvo.'); setTimeout(() => setSalvo(''), 1500); } };
  const sttLista = MODELOS[aj.stt_provedor === 'openai' ? 'openai-stt' : aj.stt_provedor === 'gemini' ? 'gemini-stt' : 'deepgram'];
  const iaLista = MODELOS[aj.ia_provedor];
  return (
    <>
      <CrmSecao titulo="IA & Transcrição" sub={<>Para cada função, três coisas <b>independentes</b>: ① escolha a <b>API</b>, ② o <b>modelo</b> e ③ cadastre a <b>chave</b>. Tudo é salvo automaticamente.{salvo && <span className="cx-salvo"> {salvo}</span>}</>} />
      <div className="cx-pilha">
        <section className="cx-bloco">
          <h3 className="cx-bloco-titulo">Transcrição (STT)</h3>
          <Passo n={1} titulo="Provedor (API)" sub="Qual serviço transcreve o áudio das consultas, ligações e mensagens de voz.">
            <select className="cx-input cx-curto" value={aj.stt_provedor} onChange={(e) => void mudar({ stt_provedor: e.target.value, stt_modelo: e.target.value === 'openai' ? 'gpt-4o-transcribe' : e.target.value === 'gemini' ? 'gemini-2.5-flash' : 'nova-3' })}>
              <option value="gemini">Google Gemini</option><option value="deepgram">Deepgram</option><option value="openai">OpenAI</option>
            </select>
          </Passo>
          <Passo n={2} titulo="Modelo" sub="Modelos mais novos erram menos nomes de alimentos e termos clínicos.">
            <select className="cx-input cx-curto" value={aj.stt_modelo} onChange={(e) => void mudar({ stt_modelo: e.target.value })}>
              {[...new Set([aj.stt_modelo, ...sttLista])].map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </Passo>
          <Passo n={3} titulo="Chave" sub="Fica guardada no servidor; aqui aparecem só os 4 últimos caracteres.">
            <ChaveCampo nome={aj.stt_provedor} info={chaves[aj.stt_provedor]} aoMudar={() => void recarregar()} />
          </Passo>
        </section>
        <section className="cx-bloco">
          <h3 className="cx-bloco-titulo">Inteligência (resumos e sugestões)</h3>
          <Passo n={1} titulo="Provedor (API)" sub="Usado para resumir conversas e consultas e sugerir respostas.">
            <select className="cx-input cx-curto" value={aj.ia_provedor} onChange={(e) => void mudar({ ia_provedor: e.target.value, ia_modelo: MODELOS[e.target.value][0] })}>
              <option value="gemini">Google Gemini</option><option value="openai">OpenAI</option><option value="deepseek">DeepSeek</option>
            </select>
          </Passo>
          <Passo n={2} titulo="Modelo" sub="Os mais rápidos custam menos; os maiores escrevem melhor.">
            <select className="cx-input cx-curto" value={aj.ia_modelo} onChange={(e) => void mudar({ ia_modelo: e.target.value })}>
              {[...new Set([aj.ia_modelo, ...iaLista])].map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </Passo>
          <Passo n={3} titulo="Chave" sub="Fica guardada no servidor; aqui aparecem só os 4 últimos caracteres.">
            <ChaveCampo nome={aj.ia_provedor} info={chaves[aj.ia_provedor]} aoMudar={() => void recarregar()} />
          </Passo>
        </section>
      </div>
    </>
  );
};

// ------------------------------------------------------------------ Uso da API
type Uso = { provedor: string; tipo: string; modelo: string | null; tokens_entrada: number | null; tokens_saida: number | null; segundos_audio: number | null; custo_usd: number | null; created_at: string };
export const CrmConfigUso = () => {
  const [uso, setUso] = useState<Uso[] | null>(null);
  useEffect(() => {
    const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();
    void crm.from('crm_ia_uso').select('*').gte('created_at', desde).order('created_at', { ascending: false }).limit(2000)
      .then(({ data }: { data: Uso[] | null }) => setUso(data ?? []));
  }, []);
  const porProvedor = new Map<string, { chamadas: number; custo: number; tokens: number; segundos: number }>();
  for (const u of uso ?? []) {
    const p = porProvedor.get(u.provedor) ?? { chamadas: 0, custo: 0, tokens: 0, segundos: 0 };
    p.chamadas++; p.custo += u.custo_usd ?? 0; p.tokens += (u.tokens_entrada ?? 0) + (u.tokens_saida ?? 0); p.segundos += Number(u.segundos_audio ?? 0);
    porProvedor.set(u.provedor, p);
  }
  const total = [...porProvedor.values()].reduce((s, p) => s + p.custo, 0);
  return (
    <>
      <CrmSecao titulo="Uso da API" sub="Quanto a IA e a transcrição gastaram nos últimos 30 dias, por serviço." />
      {uso === null ? <p className="cx-lead">Carregando…</p> : uso.length === 0 ? (
        <article className="cx-card"><h3>Nenhum uso registrado ainda</h3><p>Quando as funções de IA e transcrição forem usadas, o gasto de cada chamada aparece aqui.</p></article>
      ) : (
        <>
          <div className="crm-resumo">
            <div><b>{total.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}</b><span>gasto em 30 dias</span></div>
            <div><b>{uso.length}</b><span>chamadas</span></div>
          </div>
          <div className="cx-card crm-tabela-wrap">
            <table className="cx-tabela">
              <thead><tr><th>Serviço</th><th>Chamadas</th><th>Tokens</th><th>Áudio</th><th>Custo</th></tr></thead>
              <tbody>{[...porProvedor.entries()].map(([p, v]) => (
                <tr key={p}><td className="nome">{ROTULO_SERVICO[p] ?? p}</td><td>{v.chamadas}</td><td>{v.tokens.toLocaleString('pt-BR')}</td><td>{Math.round(v.segundos / 60)} min</td><td>{v.custo.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
};

// ------------------------------------------------------------------ Integrações
export const CrmConfigIntegracoes = () => (
  <>
    <CrmSecao titulo="Integrações" sub="WhatsApp da clínica e anúncios da Meta. As contas são ligadas aqui quando a Sabrine quiser." />
    <div className="cx-pilha">
      <CrmWhatsAppConfig />
      <CrmMetaLeadsConfig />
    </div>
  </>
);

// ------------------------------------------------------------------ Equipe
// Visual no modelo da tela "Usuários e Equipes" do CRM Solvenza (hero, métricas, tabela + painel
// de detalhes), nas cores da Sabrine. Sem "equipes"/permissões por grupo: aqui o papel já define o acesso.
type Pessoa = { user_id: string; nome: string; email: string | null; papel: string; status: string; created_at: string };
const PAPEL: Record<string, string> = { admin: 'Administração', profissional: 'Nutricionista', atendente: 'Atendente', equipe: 'Equipe de conteúdo', familia: 'Família' };
const PAPEL_ACESSO: Record<string, string> = {
  admin: 'Tudo: CRM, NeuroPaladar, Gestão e Configurações.',
  profissional: 'CRM, NeuroPaladar (parte clínica) e Gestão.',
  atendente: 'Só o CRM e a Agenda da Gestão. Sem parte clínica e sem Configurações.',
};
const EQ_TONS = 6;
const eqHash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h % EQ_TONS; };
const eqIniciais = (nome: string, email: string | null) => {
  const p = (nome || email || '?').trim().split(/\s+/);
  return ((p[0]?.[0] ?? '') + (p[1]?.[0] ?? '')).toUpperCase() || '?';
};
const EqAvatar = ({ p, tam = 'm' }: { p: Pessoa; tam?: 'p' | 'm' | 'g' }) => (
  <span className={`eq-av eq-av-${tam} eq-tom-${eqHash(p.user_id)}`} aria-hidden="true">{eqIniciais(p.nome, p.email)}</span>
);
const EqPapel = ({ papel }: { papel: string }) => <span className={`eq-badge eq-papel-${papel}`}>{PAPEL[papel] ?? papel}</span>;
const EqSituacao = ({ status }: { status: string }) => (
  <span className={`eq-badge ${status === 'ativo' ? 'eq-ativo' : 'eq-bloq'}`}><i />{status === 'ativo' ? 'Ativo' : 'Bloqueado'}</span>
);
const EqNumeros = ({ n }: { n?: { total: number; on: number } }) => (
  !n ? <span className="eq-suave">—</span>
    : <span className={`eq-badge ${n.on === n.total ? 'eq-ativo' : 'eq-bloq'}`}><i />{n.total} {n.total === 1 ? 'número' : 'números'}{n.on !== n.total ? ` · ${n.total - n.on} fora` : ''}</span>
);
const dataBr = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');

export const CrmConfigEquipe = () => {
  const { user } = useNpAuth();
  const [pessoas, setPessoas] = useState<Pessoa[] | null>(null);
  const [form, setForm] = useState<{ nome: string; email: string; senha: string; papel: string } | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [ocupado, setOcupado] = useState(false);
  const [busca, setBusca] = useState('');
  const [selId, setSelId] = useState<string | null>(null);
  const [waPessoa, setWaPessoa] = useState<Pessoa | null>(null);
  const [numeros, setNumeros] = useState<Record<string, { total: number; on: number }>>({});
  const carregarNumeros = useCallback(async () => {
    const { data } = await crm.from('wa_canais').select('dono_id, status').not('dono_id', 'is', null).in('tipo', ['evolution', 'meta']);
    const r: Record<string, { total: number; on: number }> = {};
    for (const c of (data ?? []) as { dono_id: string; status: string }[]) {
      const x = (r[c.dono_id] ??= { total: 0, on: 0 }); x.total++; if (c.status === 'conectado') x.on++;
    }
    setNumeros(r);
  }, []);
  useEffect(() => { void carregarNumeros(); }, [carregarNumeros]);
  const carregar = useCallback(async () => {
    const { data } = await crm.from('np_perfis').select('user_id, nome, email, papel, status, created_at').in('papel', ['admin', 'profissional', 'atendente']).order('nome');
    setPessoas((data ?? []) as Pessoa[]);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const contas = async (body: Record<string, unknown>, ok: string) => {
    setOcupado(true); setMsg(null);
    const r = await chamarFuncao('np-contas', body);
    setOcupado(false);
    if (r.error) { setMsg({ tipo: 'erro', texto: r.error }); return false; }
    setMsg({ tipo: 'ok', texto: ok }); void carregar(); return true;
  };
  const criar = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (await contas({ action: 'criar_conta', ...form }, `Conta de ${form.nome} criada. Passe o e-mail e a senha para a pessoa.`)) setForm(null);
  };
  const trocarSenha = (p: Pessoa) => {
    const senha = window.prompt(`Nova senha para ${p.nome} (8+ caracteres):`);
    if (senha) void contas({ action: 'redefinir_senha', user_id: p.user_id, senha }, 'Senha trocada.');
  };
  const alternar = (p: Pessoa) => void contas(
    { action: 'status', user_id: p.user_id, status: p.status === 'ativo' ? 'bloqueado' : 'ativo' },
    p.status === 'ativo' ? 'Acesso bloqueado.' : 'Acesso liberado.',
  );
  const novaPessoa = () => setForm({ nome: '', email: '', senha: '', papel: 'profissional' });

  const todos = pessoas ?? [];
  const q = busca.trim().toLowerCase();
  const visiveis = q ? todos.filter((p) => `${p.nome} ${p.email ?? ''} ${PAPEL[p.papel] ?? ''}`.toLowerCase().includes(q)) : todos;
  const sel = todos.find((p) => p.user_id === selId) ?? todos[0] ?? null;
  const conta = (papel: string) => todos.filter((p) => p.papel === papel).length;
  const ativos = todos.filter((p) => p.status === 'ativo').length;
  const metricas = [
    { rot: 'Total na equipe', valor: todos.length, Icone: Users, tom: 0 },
    { rot: 'Administração', valor: conta('admin'), Icone: ShieldCheck, tom: 1 },
    { rot: 'Nutricionistas', valor: conta('profissional'), Icone: Stethoscope, tom: 2 },
    { rot: 'Atendentes', valor: conta('atendente'), Icone: Headset, tom: 3 },
  ];

  return (
    <div className="eq">
      <section className="eq-hero">
        <span className="eq-luz eq-luz-1" aria-hidden="true" /><span className="eq-luz eq-luz-2" aria-hidden="true" />
        <div className="eq-hero-texto">
          <p className="eq-sobre">Pessoas</p>
          <h2>Equipe</h2>
          <p className="cx-sub">Quem entra no CRM: administração, nutricionistas e atendentes. Atendente usa só o CRM, sem a parte clínica. As famílias usam só o NeuroPaladar.</p>
        </div>
        <div className="eq-hero-lado">
          <div className="eq-pilha" aria-hidden="true">{todos.slice(0, 5).map((p) => <EqAvatar key={p.user_id} p={p} />)}</div>
          <div className="eq-hero-num">
            <b>{todos.length} {todos.length === 1 ? 'pessoa' : 'pessoas'}</b>
            <small>{ativos} {ativos === 1 ? 'ativa' : 'ativas'}</small>
          </div>
          <button type="button" className="cx-btn cheio" onClick={novaPessoa}><UserPlus className="eq-ico" /> Adicionar pessoa</button>
        </div>
      </section>

      <div className="eq-metricas">
        {metricas.map(({ rot, valor, Icone, tom }) => (
          <div key={rot} className="eq-metrica">
            <div className="eq-metrica-cab"><span>{rot}</span><span className={`eq-metrica-ico eq-tom-${tom}`}><Icone /></span></div>
            <b>{valor}</b>
          </div>
        ))}
      </div>

      <Aviso msg={msg} />
      {form && (
        <form className="cx-card cx-form crm-form-equipe" onSubmit={criar}>
          <h3>Nova pessoa na equipe</h3>
          <div className="cx-form-grade">
            <label className="cx-campo"><span>Nome</span><input className="cx-input" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} required maxLength={120} /></label>
            <label className="cx-campo"><span>E-mail</span><input className="cx-input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></label>
            <label className="cx-campo"><span>Senha inicial (8+ caracteres)</span><input className="cx-input" type="text" autoComplete="off" value={form.senha} onChange={(e) => setForm({ ...form, senha: e.target.value })} required minLength={8} /></label>
            <label className="cx-campo"><span>Papel</span>
              <select className="cx-input" value={form.papel} onChange={(e) => setForm({ ...form, papel: e.target.value })}>
                <option value="profissional">Nutricionista</option><option value="atendente">Atendente (só CRM, sem parte clínica)</option><option value="admin">Administração</option>
              </select>
            </label>
          </div>
          <div className="crm-form-acoes">
            <button type="button" className="cx-btn" onClick={() => setForm(null)}>Cancelar</button>
            <button type="submit" className="cx-btn cheio" disabled={ocupado}>{ocupado ? 'Criando…' : 'Criar conta'}</button>
          </div>
        </form>
      )}

      <div className="eq-grade">
        <section className="eq-cartao">
          <div className="eq-cartao-cab">
            <b>Pessoas <span>({visiveis.length})</span></b>
            <label className="eq-busca"><Search className="eq-ico" /><input className="cx-input" placeholder="Buscar…" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar pessoa" /></label>
          </div>
          <div className="eq-rolagem">
            <table className="eq-tabela">
              <thead><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th>WhatsApp</th><th>Situação</th><th>Cadastro</th><th /></tr></thead>
              <tbody>
                {visiveis.map((p) => (
                  <tr key={p.user_id} className={sel?.user_id === p.user_id ? 'sel' : ''} onClick={() => setSelId(p.user_id)}
                    tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelId(p.user_id); } }}>
                    <td>
                      <div className="eq-pessoa">
                        <EqAvatar p={p} />
                        <div><b>{p.nome}{p.user_id === user?.id && <small> (você)</small>}</b><small>{PAPEL[p.papel] ?? p.papel}</small></div>
                      </div>
                    </td>
                    <td className="eq-suave">{p.email ?? '—'}</td>
                    <td><EqPapel papel={p.papel} /></td>
                    <td><EqNumeros n={numeros[p.user_id]} /></td>
                    <td><EqSituacao status={p.status} /></td>
                    <td className="eq-suave eq-num">{dataBr(p.created_at)}</td>
                    <td className="eq-acao"><button type="button" className="eq-btn-ico" title={`WhatsApp de ${p.nome}`} aria-label={`WhatsApp de ${p.nome}`} onClick={(e) => { e.stopPropagation(); setWaPessoa(p); }}><Smartphone /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {pessoas && visiveis.length === 0 && <p className="eq-vazio">Nenhuma pessoa encontrada.</p>}
            {!pessoas && <p className="eq-vazio">Carregando…</p>}
          </div>
          <div className="eq-cartao-rod">Mostrando {visiveis.length} de {todos.length} {todos.length === 1 ? 'pessoa' : 'pessoas'}</div>
        </section>

        <aside className="eq-cartao eq-detalhe">
          {sel ? (
            <>
              <div className="eq-detalhe-topo">
                <EqAvatar p={sel} tam="g" />
                <b>{sel.nome}{sel.user_id === user?.id && <small> (você)</small>}</b>
                <EqPapel papel={sel.papel} />
              </div>
              <div className="eq-atalhos tres">
                <button type="button" disabled={ocupado} onClick={() => trocarSenha(sel)}><KeyRound /> Trocar senha</button>
                <button type="button" onClick={() => setWaPessoa(sel)}><Smartphone /> WhatsApp</button>
                {sel.user_id !== user?.id
                  ? <button type="button" disabled={ocupado} onClick={() => alternar(sel)}>{sel.status === 'ativo' ? <><Lock /> Bloquear</> : <><LockOpen /> Liberar</>}</button>
                  : <button type="button" disabled title="Você não pode bloquear a própria conta"><Lock /> Bloquear</button>}
              </div>
              <hr />
              <p className="eq-rotulo">Informações</p>
              <div className="eq-info"><Mail /><span>{sel.email ?? '—'}</span></div>
              <div className="eq-info"><CalendarDays /><span>Na equipe desde {dataBr(sel.created_at)}</span></div>
              <hr />
              <div className="eq-linha"><span>Situação</span><EqSituacao status={sel.status} /></div>
              <button type="button" className="eq-linha eq-linha-btn" onClick={() => setWaPessoa(sel)}><span>WhatsApp</span><EqNumeros n={numeros[sel.user_id]} /></button>
              <div className="eq-linha eq-linha-col"><span>O que acessa</span><small>{PAPEL_ACESSO[sel.papel] ?? '—'}</small></div>
            </>
          ) : <p className="eq-vazio">Selecione uma pessoa.</p>}
        </aside>
      </div>
      {waPessoa && <CrmEquipeWhatsApp pessoa={waPessoa} equipe={todos} aoFechar={() => { setWaPessoa(null); void carregarNumeros(); }} />}
    </div>
  );
};

// ------------------------------------------------------------------ Resend / E-mail
export const CrmConfigEmail = () => {
  const { user } = useNpAuth();
  const { aj, salvar } = useAjustes();
  const { chaves, recarregar } = useChaves();
  const [para, setPara] = useState(user?.email ?? '');
  const [msg, setMsg] = useState<Msg>(null);
  if (!aj) return <p className="cx-lead">Carregando…</p>;
  return (
    <>
      <CrmSecao titulo="Resend / E-mail" sub="Para o CRM mandar e-mails (avisos, confirmações) com o endereço da clínica. O domínio do remetente precisa estar verificado no Resend." />
      <div className="cx-pilha">
        <section className="cx-bloco">
          <Passo n={1} titulo="Chave do Resend" sub="Em resend.com › API Keys (permissão de envio).">
            <ChaveCampo nome="resend" info={chaves.resend} aoMudar={() => void recarregar()} />
          </Passo>
          <Passo n={2} titulo="Remetente" sub="Nome e e-mail que aparecem para quem recebe.">
            <div className="cx-form-grade">
              <label className="cx-campo"><span>Nome</span><input className="cx-input" defaultValue={aj.email_nome ?? ''} onBlur={(e) => void salvar({ email_nome: e.target.value.trim() || null })} maxLength={80} /></label>
              <label className="cx-campo"><span>E-mail</span><input className="cx-input" type="email" defaultValue={aj.email_remetente ?? ''} placeholder="contato@dominio-da-clinica.com.br" onBlur={(e) => void salvar({ email_remetente: e.target.value.trim() || null })} /></label>
            </div>
          </Passo>
          <Passo n={3} titulo="Teste" sub="Manda um e-mail de teste para conferir.">
            <form className="cx-chave-linha" onSubmit={async (e) => {
              e.preventDefault(); setMsg(null);
              const r = await chamarFuncao<{ msg: string }>('crm-ajustes', { action: 'email_teste', para });
              setMsg(r.error ? { tipo: 'erro', texto: r.error } : { tipo: 'ok', texto: r.data?.msg ?? 'Enviado.' });
            }}>
              <input className="cx-input" type="email" value={para} onChange={(e) => setPara(e.target.value)} aria-label="Enviar teste para" />
              <button type="submit" className="cx-btn cheio">Enviar teste</button>
            </form>
            <Aviso msg={msg} />
          </Passo>
        </section>
      </div>
    </>
  );
};

// ------------------------------------------------------------------ Segurança
export const CrmConfigSeguranca = () => {
  const nav = useNavigate();
  const [senha, setSenha] = useState({ nova: '', confirma: '' });
  const [msg, setMsg] = useState<Msg>(null);
  const trocar = async (e: FormEvent) => {
    e.preventDefault(); setMsg(null);
    if (senha.nova.length < 8) { setMsg({ tipo: 'erro', texto: 'A senha precisa ter pelo menos 8 caracteres.' }); return; }
    if (senha.nova !== senha.confirma) { setMsg({ tipo: 'erro', texto: 'As duas senhas não são iguais.' }); return; }
    const { error } = await supabase.auth.updateUser({ password: senha.nova });
    if (error) { setMsg({ tipo: 'erro', texto: 'Não foi possível trocar a senha.' }); return; }
    setSenha({ nova: '', confirma: '' });
    setMsg({ tipo: 'ok', texto: 'Senha trocada. Vale também para o NeuroPaladar.' });
  };
  const sairDeTudo = async () => {
    if (!window.confirm('Sair desta conta em todos os computadores e celulares (inclusive este)?')) return;
    await supabase.auth.signOut({ scope: 'global' });
    nav('/crm/entrar', { replace: true });
  };
  return (
    <>
      <CrmSecao titulo="Segurança" sub="Sua senha e os aparelhos conectados à sua conta." />
      <Aviso msg={msg} />
      <div className="cx-pilha">
        <form className="cx-bloco" onSubmit={trocar}>
          <h3 className="cx-bloco-titulo">Trocar minha senha</h3>
          <div className="cx-form-grade">
            <label className="cx-campo"><span>Nova senha</span><input className="cx-input" type="password" autoComplete="new-password" value={senha.nova} onChange={(e) => setSenha({ ...senha, nova: e.target.value })} /></label>
            <label className="cx-campo"><span>Repita a nova senha</span><input className="cx-input" type="password" autoComplete="new-password" value={senha.confirma} onChange={(e) => setSenha({ ...senha, confirma: e.target.value })} /></label>
          </div>
          <div><button className="cx-btn cheio" type="submit">Trocar senha</button></div>
        </form>
        <section className="cx-bloco">
          <h3 className="cx-bloco-titulo">Aparelhos conectados</h3>
          <p className="cx-dica-esq">Esqueceu a conta aberta em outro computador ou trocou de celular? Saia de todos de uma vez.</p>
          <div><button className="cx-btn" type="button" onClick={() => void sairDeTudo()}>Sair de todos os aparelhos</button></div>
        </section>
      </div>
    </>
  );
};
