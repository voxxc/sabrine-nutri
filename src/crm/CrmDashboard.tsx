// CRM · Dashboard: números do atendimento, funil por etapa, origem dos contatos e o que precisa de atenção.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CrmCabecalho } from './CrmUi';
import { carregarConfig, crm, dataCurta, diasDesde, dinheiro, type CrmContato, type CrmEtapa, type CrmFunil, type CrmOrigem, type CrmTarefa } from './crmClient';
import { useNpAuth } from '@/terapia/NpAuthContext';

const PERIODOS = [{ d: 7, rot: '7 dias' }, { d: 30, rot: '30 dias' }, { d: 90, rot: '90 dias' }];

const Barra = ({ rot, n, max, extra, cor }: { rot: string; n: number; max: number; extra?: string; cor?: string }) => (
  <div className="crm-barra">
    <span className="crm-barra-rot">{rot}</span>
    <span className="crm-barra-trilho"><i style={{ width: `${max ? Math.max(3, (n / max) * 100) : 0}%`, background: cor }} /></span>
    <span className="crm-barra-n">{n}{extra ? <small> {extra}</small> : null}</span>
  </div>
);
const COR: Record<string, string> = {
  areia: '#D8CDB0', salvia: 'oklch(0.62 0.09 160)', ceu: '#7FA3AD', caramelo: 'oklch(0.8 0.08 60)', oliva: 'oklch(0.26 0.06 260)', damasco: 'oklch(0.62 0.13 40)', lavanda: '#A79BC2',
};

const CrmDashboard = () => {
  const { perfil, user } = useNpAuth();
  const [dias, setDias] = useState(30);
  const [contatos, setContatos] = useState<CrmContato[] | null>(null);
  const [funis, setFunis] = useState<CrmFunil[]>([]);
  const [etapas, setEtapas] = useState<CrmEtapa[]>([]);
  const [origens, setOrigens] = useState<CrmOrigem[]>([]);
  const [tarefas, setTarefas] = useState<CrmTarefa[]>([]);
  const [naoLidas, setNaoLidas] = useState(0);

  useEffect(() => {
    void carregarConfig().then((c) => { setFunis(c.funis); setEtapas(c.etapas); setOrigens(c.origens); });
    void crm.from('crm_contatos').select('*').is('arquivado_em', null).then(({ data }: { data: CrmContato[] | null }) => setContatos(data ?? []));
    void crm.from('crm_tarefas').select('*, contato:crm_contatos(id, nome, crianca_nome)').is('concluida_em', null).order('prazo', { nullsFirst: false }).limit(50)
      .then(({ data }: { data: CrmTarefa[] | null }) => setTarefas(data ?? []));
    void crm.from('wa_conversas').select('nao_lidas').gt('nao_lidas', 0).eq('arquivada', false)
      .then(({ data }: { data: { nao_lidas: number }[] | null }) => setNaoLidas((data ?? []).length));
  }, []);

  const funilPadrao = funis.find((f) => f.padrao) ?? funis[0];
  const r = useMemo(() => {
    const lista = contatos ?? [];
    const desde = Date.now() - dias * 86_400_000;
    const tipo = Object.fromEntries(etapas.map((e) => [e.id, e.tipo]));
    const novos = lista.filter((c) => new Date(c.created_at).getTime() >= desde);
    const ganhos = lista.filter((c) => tipo[c.etapa_id] === 'ganho' && c.fechado_em && new Date(c.fechado_em).getTime() >= desde);
    const perdidos = lista.filter((c) => tipo[c.etapa_id] === 'perdido' && new Date(c.etapa_desde).getTime() >= desde);
    const abertos = lista.filter((c) => tipo[c.etapa_id] === 'aberta');
    const parados = abertos.filter((c) => (diasDesde(c.etapa_desde) ?? 0) >= 7).sort((a, b) => a.etapa_desde.localeCompare(b.etapa_desde));
    const porEtapa = etapas.filter((e) => e.funil_id === funilPadrao?.id).sort((a, b) => a.ordem - b.ordem)
      .map((e) => ({ e, n: lista.filter((c) => c.etapa_id === e.id).length }));
    const porOrigem = origens.map((o) => ({ o, n: novos.filter((c) => c.origem_id === o.id).length }))
      .concat([{ o: { id: '', nome: 'Sem origem', ordem: 99, ativo: true }, n: novos.filter((c) => !c.origem_id).length }])
      .filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
    return {
      novos: novos.length, ganhos: ganhos.length, perdidos: perdidos.length, abertos: abertos.length,
      valorGanho: ganhos.reduce((s, c) => s + (c.valor_fechado ?? c.valor_previsto ?? 0), 0),
      previsto: abertos.reduce((s, c) => s + (c.valor_previsto ?? 0), 0),
      conversao: ganhos.length + perdidos.length ? Math.round((ganhos.length / (ganhos.length + perdidos.length)) * 100) : null,
      parados, porEtapa, porOrigem,
    };
  }, [contatos, etapas, origens, dias, funilPadrao]);

  const atrasadas = tarefas.filter((t) => t.prazo && new Date(t.prazo).getTime() < Date.now() && (t.responsavel_id === user?.id || !t.responsavel_id));
  const maxEtapa = Math.max(1, ...r.porEtapa.map((x) => x.n));
  const maxOrigem = Math.max(1, ...r.porOrigem.map((x) => x.n));

  return (
    <>
      <CrmCabecalho titulo="Dashboard" enfase="" sub={`Olá, ${(perfil?.nome ?? '').split(' ')[0]}. Como está o atendimento da clínica.`}
        acoes={(
          <div className="crm-segmento" role="group" aria-label="Período">
            {PERIODOS.map((p) => <button key={p.d} type="button" aria-pressed={dias === p.d} onClick={() => setDias(p.d)}>{p.rot}</button>)}
          </div>
        )} />

      {contatos === null ? <p className="cx-lead">Carregando…</p> : (
        <>
          <div className="crm-resumo">
            <div><b>{r.novos}</b><span>contatos novos em {dias} dias</span></div>
            <div><b>{r.abertos}</b><span>em andamento{r.previsto ? ` · ${dinheiro(r.previsto)}` : ''}</span></div>
            <div><b>{r.ganhos}</b><span>fecharam acompanhamento{r.valorGanho ? ` · ${dinheiro(r.valorGanho)}` : ''}</span></div>
            <div><b>{r.conversao == null ? '—' : `${r.conversao}%`}</b><span>de conversão (fechou ÷ decidiu)</span></div>
          </div>

          <div className="crm-dash">
            <section className="cx-bloco">
              <div className="cx-bloco-cab"><h3 className="cx-bloco-titulo">Funil {funilPadrao ? `· ${funilPadrao.nome}` : ''}</h3><Link to="/crm/pipelines" className="crm-link">Abrir pipelines</Link></div>
              {r.porEtapa.length === 0 ? <p className="cx-vazio">Sem etapas.</p> : r.porEtapa.map(({ e, n }) => <Barra key={e.id} rot={e.nome} n={n} max={maxEtapa} cor={COR[e.cor]} />)}
            </section>
            <section className="cx-bloco">
              <div className="cx-bloco-cab"><h3 className="cx-bloco-titulo">De onde vieram</h3><span className="cx-dica-esq">contatos novos em {dias} dias</span></div>
              {r.porOrigem.length === 0 ? <p className="cx-vazio">Nenhum contato novo no período.</p> : r.porOrigem.map(({ o, n }) => <Barra key={o.id || 'sem'} rot={o.nome} n={n} max={maxOrigem} />)}
            </section>
            <section className="cx-bloco">
              <div className="cx-bloco-cab"><h3 className="cx-bloco-titulo">Precisa de atenção</h3></div>
              <ul className="crm-atencao">
                {naoLidas > 0 && <li><Link to="/crm/conversas"><span className="cx-tag atencao">{naoLidas}</span> {naoLidas === 1 ? 'conversa não lida' : 'conversas não lidas'}</Link></li>}
                {atrasadas.length > 0 && <li><Link to="/crm/tarefas"><span className="cx-tag atencao">{atrasadas.length}</span> {atrasadas.length === 1 ? 'tarefa atrasada' : 'tarefas atrasadas'}</Link></li>}
                {r.parados.slice(0, 6).map((c) => (
                  <li key={c.id}><Link to={`/crm/contatos/${c.id}`}><span className="cx-tag info">{diasDesde(c.etapa_desde)}d</span> {c.nome}{c.crianca_nome ? ` · ${c.crianca_nome}` : ''} <small>parado em {etapas.find((e) => e.id === c.etapa_id)?.nome}</small></Link></li>
                ))}
                {!naoLidas && !atrasadas.length && !r.parados.length && <li className="cx-vazio">Tudo em dia.</li>}
              </ul>
            </section>
            <section className="cx-bloco">
              <div className="cx-bloco-cab"><h3 className="cx-bloco-titulo">Próximas tarefas</h3><Link to="/crm/tarefas" className="crm-link">Ver todas</Link></div>
              {tarefas.length === 0 ? <p className="cx-vazio">Nenhuma tarefa aberta.</p> : (
                <ul className="crm-atencao">
                  {tarefas.slice(0, 6).map((t) => (
                    <li key={t.id}>
                      <Link to={t.contato ? `/crm/contatos/${t.contato.id}` : '/crm/tarefas'}>
                        <span className={`cx-tag ${t.prazo && new Date(t.prazo).getTime() < Date.now() ? 'atencao' : 'info'}`}>{t.prazo ? dataCurta(t.prazo) : 'sem prazo'}</span> {t.titulo}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
};

export default CrmDashboard;
