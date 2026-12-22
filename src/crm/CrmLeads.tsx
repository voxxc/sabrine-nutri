// CRM · Leads dos anúncios da Meta (o que chegou pelos formulários) e de onde vieram.
import { Fragment, useEffect, useMemo, useState } from 'react';
import { LinkFicha } from './fichaLink';
import { Link, Navigate } from 'react-router-dom';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { CrmCabecalho } from './CrmUi';
import { chamarFuncao, crm, dataHora, telefoneBonito, type MetaConexao, type MetaLead } from './crmClient';
import { janelaDoPeriodo, rotuloPeriodo, useFiltrosOpcional } from './CrmMetaAds';

const CrmLeads = ({ embutido = false }: { embutido?: boolean }) => {
  const { ehCrm } = useNpAuth();
  const [leads, setLeads] = useState<MetaLead[] | null>(null);
  const [conexoes, setConexoes] = useState<MetaConexao[]>([]);
  const [aberto, setAberto] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [sincronizando, setSincronizando] = useState(false);

  const carregar = async () => {
    const { data } = await crm.from('meta_leads').select('*').order('created_at', { ascending: false }).limit(300);
    setLeads((data ?? []) as MetaLead[]);
  };
  useEffect(() => {
    void carregar();
    void crm.from('meta_conexoes').select('*').order('created_at').then(({ data }: { data: MetaConexao[] | null }) => setConexoes(data ?? []));
  }, []);

  // dentro do Meta Ads vale o filtro do topo (período e campanha)
  const filtros = useFiltrosOpcional();
  const lista = useMemo(() => {
    if (!leads || !filtros) return leads;
    const [desde, ate] = janelaDoPeriodo(filtros.periodo);
    return leads.filter((l) => {
      const t = new Date(l.criado_em_meta ?? l.created_at).getTime();
      return t >= desde.getTime() && (!ate || t < ate.getTime()) && (filtros.campanha === 'todas' || l.campanha_id === filtros.campanha);
    });
  }, [leads, filtros]);
  const porCampanha = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of lista ?? []) if (l.recebido_por !== 'teste') m.set(l.campanha_nome ?? 'Sem campanha', (m.get(l.campanha_nome ?? 'Sem campanha') ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [lista]);

  if (!ehCrm) return <Navigate to="/app" replace />;

  const sincronizar = async () => {
    setSincronizando(true); setMsg(null);
    let novos = 0;
    for (const c of conexoes) {
      const r = await chamarFuncao<{ novos: number }>('meta-leads', { action: 'sincronizar', conexao_id: c.id });
      if (r.error) { setMsg({ tipo: 'erro', texto: `${c.nome}: ${r.error}` }); setSincronizando(false); return; }
      novos += r.data?.novos ?? 0;
    }
    setSincronizando(false);
    setMsg({ tipo: 'ok', texto: novos ? `${novos} ${novos === 1 ? 'lead novo' : 'leads novos'}.` : 'Nada novo: tudo já estava aqui.' });
    void carregar();
  };

  const ultimos7 = (lista ?? []).filter((l) => l.recebido_por !== 'teste' && (filtros || Date.now() - new Date(l.created_at).getTime() < 7 * 86_400_000)).length;

  return (
    <>
      {embutido ? (conexoes.length > 0 && <div className="crm-filtros">{conexoes.length ? <button type="button" className="cx-btn cheio" onClick={() => void sincronizar()} disabled={sincronizando}>{sincronizando ? 'Sincronizando…' : 'Sincronizar'}</button> : undefined}</div>) : (
        <CrmCabecalho titulo="Leads" enfase="dos anúncios." atual="Leads" acoes={conexoes.length ? <button type="button" className="cx-btn cheio" onClick={() => void sincronizar()} disabled={sincronizando}>{sincronizando ? 'Sincronizando…' : 'Sincronizar'}</button> : undefined} />
      )}
      {msg && <p className={msg.tipo === 'erro' ? 'cx-erro' : 'crm-ok'} role={msg.tipo === 'erro' ? 'alert' : 'status'}>{msg.texto}</p>}

      {conexoes.length === 0 && (
        <article className="cx-card">
          <h3>Nenhuma Página de anúncios conectada</h3>
          <p>A administração conecta em <Link to="/crm/config/integracoes">Configurações › Integrações</Link>. Depois disso, cada formulário preenchido vira contato no funil.</p>
        </article>
      )}

      {lista && lista.length > 0 && (
        <>
          <div className="crm-resumo">
            <div><b>{ultimos7}</b><span>{filtros ? `leads · ${rotuloPeriodo(filtros.periodo).toLowerCase()}` : 'leads nos últimos 7 dias'}</span></div>
            <div><b>{(lista ?? []).filter((l) => l.contato_novo && l.recebido_por !== 'teste').length}</b><span>viraram contato novo</span></div>
            {porCampanha.slice(0, 2).map(([nome, n]) => <div key={nome}><b>{n}</b><span>{nome}</span></div>)}
          </div>
          <div className="cx-card crm-tabela-wrap">
            <table className="cx-tabela crm-tabela">
              <thead><tr><th>Quando</th><th>Nome</th><th>Telefone</th><th>Formulário / campanha</th><th>No CRM</th></tr></thead>
              <tbody>
                {lista.map((l) => (
                  <Fragment key={l.id}>
                    <tr className="crm-lead-linha" onClick={() => setAberto((a) => (a === l.id ? null : l.id))}>
                      <td>{dataHora(l.criado_em_meta ?? l.created_at)}{l.recebido_por === 'teste' && <span className="cx-tag info"> teste</span>}</td>
                      <td className="nome">{l.nome ?? '—'}</td>
                      <td>{telefoneBonito(l.telefone) || '—'}</td>
                      <td>{l.form_nome ?? '—'}{l.campanha_nome ? <small> · {l.campanha_nome}</small> : null}</td>
                      <td>
                        {l.erro ? <span className="cx-tag atencao" title={l.erro}>Não lido</span>
                          : l.contato_id ? <LinkFicha id={l.contato_id} onClick={(e) => e.stopPropagation()}>{l.contato_novo ? 'Contato novo' : 'Já era contato'}</LinkFicha>
                            : '—'}
                      </td>
                    </tr>
                    {aberto === l.id && (
                      <tr className="crm-lead-respostas"><td colSpan={5}>
                        {l.erro ? <p className="cx-erro">{l.erro}. Clique em Sincronizar para tentar de novo.</p> : (
                          <dl>{l.respostas.map((r, i) => <div key={i}><dt>{r.campo}</dt><dd>{r.valor}</dd></div>)}</dl>
                        )}
                        {l.ad_nome && <p className="cx-dica-esq">Anúncio: {l.ad_nome}</p>}
                      </td></tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {lista && lista.length === 0 && conexoes.length > 0 && (
        <article className="cx-card"><h3>{leads?.length ? 'Nenhum lead neste período ou campanha' : 'Nenhum lead ainda'}</h3><p>Quando alguém preencher um formulário de anúncio, ele aparece aqui e no funil.</p></article>
      )}
    </>
  );
};

export default CrmLeads;
