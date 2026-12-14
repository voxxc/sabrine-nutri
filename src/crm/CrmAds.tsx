// CRM · Meta Ads (visão geral das campanhas + leads dos formulários) e Google Ads.
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { CrmCabecalho } from './CrmUi';
import { chamarFuncao, crm, dinheiro, type MetaConexao } from './crmClient';

const PERIODOS = [
  { id: 'last_7d', rot: '7 dias' }, { id: 'last_30d', rot: '30 dias' }, { id: 'this_month', rot: 'Este mês' },
  { id: 'last_month', rot: 'Mês passado' }, { id: 'last_90d', rot: '90 dias' },
];
type Linha = { id: string; nome: string; status: string | null; gasto: number; impressoes: number; alcance: number; cliques: number; leads_meta: number; leads_crm: number };

/** Abas sublinhadas do Meta Ads (Visão geral / Leads). */
export const CrmMetaAdsLayout = () => (
  <div className="cx-config">
    <CrmCabecalho titulo="Meta Ads" enfase="" sub="Campanhas do Facebook e Instagram: quanto custam e quantos leads viram contato." />
    <nav className="cx-abas" aria-label="Seções do Meta Ads">
      <NavLink to="/crm/meta-ads" end className={({ isActive }) => (isActive ? 'ativo' : '')}>Visão geral</NavLink>
      <NavLink to="/crm/meta-ads/leads" className={({ isActive }) => (isActive ? 'ativo' : '')}>Leads</NavLink>
    </nav>
    <Outlet />
  </div>
);

export const CrmMetaAdsVisao = () => {
  const [conexoes, setConexoes] = useState<MetaConexao[] | null>(null);
  const [conexao, setConexao] = useState('');
  const [periodo, setPeriodo] = useState('last_30d');
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    void crm.from('meta_conexoes').select('*').order('created_at').then(({ data }: { data: MetaConexao[] | null }) => {
      const l = (data ?? []) as MetaConexao[];
      setConexoes(l);
      const comConta = l.find((c) => (c as MetaConexao & { ad_account_id?: string }).ad_account_id);
      setConexao((comConta ?? l[0])?.id ?? '');
    });
  }, []);
  useEffect(() => {
    if (!conexao) return;
    setLinhas(null); setErro('');
    void chamarFuncao<{ campanhas: Linha[] }>('meta-leads', { action: 'ads_resumo', conexao_id: conexao, periodo }).then((r) => {
      if (r.error) { setErro(r.error); setLinhas([]); } else setLinhas(r.data?.campanhas ?? []);
    });
  }, [conexao, periodo]);

  if (conexoes === null) return <p className="cx-lead">Carregando…</p>;
  if (conexoes.length === 0) {
    return <article className="cx-card"><h3>Nenhuma conta da Meta conectada</h3><p>A administração conecta em <Link to="/crm/config/integracoes">Configurações › Integrações</Link> › Anúncios da Meta, informando também a conta de anúncios (act_…).</p></article>;
  }
  const tot = (linhas ?? []).reduce((s, l) => ({ gasto: s.gasto + l.gasto, imp: s.imp + l.impressoes, cliques: s.cliques + l.cliques, leads: s.leads + l.leads_meta, crm: s.crm + l.leads_crm }), { gasto: 0, imp: 0, cliques: 0, leads: 0, crm: 0 });
  return (
    <>
      <div className="crm-filtros">
        {conexoes.length > 1 && (
          <select className="cx-input" value={conexao} onChange={(e) => setConexao(e.target.value)} aria-label="Conta">
            {conexoes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        )}
        <div className="crm-segmento" role="group" aria-label="Período">
          {PERIODOS.map((p) => <button key={p.id} type="button" aria-pressed={periodo === p.id} onClick={() => setPeriodo(p.id)}>{p.rot}</button>)}
        </div>
      </div>
      {erro && <p className="cx-erro" role="alert">{erro}</p>}
      {linhas === null ? <p className="cx-lead">Buscando na Meta…</p> : !erro && (
        <>
          <div className="crm-resumo">
            <div><b>{dinheiro(tot.gasto)}</b><span>investido</span></div>
            <div><b>{tot.leads}</b><span>leads (Meta) · {tot.leads ? dinheiro(tot.gasto / tot.leads) : '—'} cada</span></div>
            <div><b>{tot.crm}</b><span>leads que entraram no CRM</span></div>
            <div><b>{tot.imp.toLocaleString('pt-BR')}</b><span>impressões · {tot.cliques.toLocaleString('pt-BR')} cliques</span></div>
          </div>
          {linhas.length === 0 ? <article className="cx-card"><h3>Nenhuma campanha com resultado no período</h3></article> : (
            <div className="cx-card crm-tabela-wrap">
              <table className="cx-tabela">
                <thead><tr><th>Campanha</th><th>Situação</th><th>Investido</th><th>Impressões</th><th>Cliques</th><th>Leads</th><th>Custo por lead</th><th>No CRM</th></tr></thead>
                <tbody>{linhas.sort((a, b) => b.gasto - a.gasto).map((l) => (
                  <tr key={l.id}>
                    <td className="nome">{l.nome}</td>
                    <td><span className={`cx-tag ${l.status === 'ACTIVE' ? 'boa' : 'info'}`}>{l.status === 'ACTIVE' ? 'Ativa' : l.status === 'PAUSED' ? 'Pausada' : l.status ?? '—'}</span></td>
                    <td>{dinheiro(l.gasto)}</td><td>{l.impressoes.toLocaleString('pt-BR')}</td><td>{l.cliques.toLocaleString('pt-BR')}</td>
                    <td>{l.leads_meta}</td><td>{l.leads_meta ? dinheiro(l.gasto / l.leads_meta) : '—'}</td><td>{l.leads_crm}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
};

export const CrmGoogleAds = () => (
  <>
    <CrmCabecalho titulo="Google Ads" enfase="" sub="Campanhas do Google: investimento, cliques e conversões ao lado dos contatos do CRM." />
    <div className="cx-pilha">
      <article className="cx-card">
        <h3>Ainda sem conta conectada</h3>
        <p>Para ligar o Google Ads são necessários: a conta de anúncios da Sabrine (ID de cliente, 10 dígitos), acesso de leitura liberado para o CRM e um token de desenvolvedor aprovado pelo Google. Quando a conta existir, a conexão é feita aqui e os números aparecem nesta tela.</p>
      </article>
      <article className="cx-card">
        <h3>Enquanto isso</h3>
        <p>Contatos que chegam pelo Google podem ser marcados com a origem "Google" ao cadastrar; o Dashboard já mostra quantos vieram de cada origem.</p>
      </article>
    </div>
  </>
);
