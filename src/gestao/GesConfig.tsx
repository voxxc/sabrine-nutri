// Gestão · Configurações (só administração): tipos de consulta (duração e valor) e horários de atendimento.
// A agenda, o financeiro e a IA de atendimento usam esses dados.
import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Settings, Trash2 } from 'lucide-react';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { CrmSecao } from '@/crm/CrmConfigLayout';
import { carregarTiposConsulta, crm, DIAS_SEMANA, type GesHorario, type GesTipoConsulta } from '@/crm/crmClient';

const ORDEM_DIAS = [1, 2, 3, 4, 5, 6, 0];

const GesConfig = () => {
  const { ehAdmin } = useNpAuth();
  const [aba, setAba] = useState<'tipos' | 'horarios'>('tipos');
  if (!ehAdmin) return <Navigate to="/gestao" replace />;
  return (
    <div className="cx-config">
      <h1 className="cx-config-titulo"><Settings className="cx-ico" /> Configurações</h1>
      <nav className="cx-abas" aria-label="Seções das configurações">
        <button type="button" className={aba === 'tipos' ? 'ativo' : ''} onClick={() => setAba('tipos')}>Tipos de consulta</button>
        <button type="button" className={aba === 'horarios' ? 'ativo' : ''} onClick={() => setAba('horarios')}>Horários de atendimento</button>
      </nav>
      {aba === 'tipos' ? <Tipos /> : <Horarios />}
    </div>
  );
};

const Tipos = () => {
  const [tipos, setTipos] = useState<GesTipoConsulta[] | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { void carregarTiposConsulta().then(setTipos); }, []);

  const salvar = async (t: GesTipoConsulta, patch: Partial<GesTipoConsulta>) => {
    setTipos((l) => (l ?? []).map((x) => (x.codigo === t.codigo ? { ...x, ...patch } : x)));
    const { error } = await crm.from('ges_tipos_consulta').update(patch).eq('codigo', t.codigo);
    if (error) { setTipos((l) => (l ?? []).map((x) => (x.codigo === t.codigo ? t : x))); setMsg('Não foi possível salvar.'); return; }
    setMsg('Salvo.');
  };
  const valorTxt = (v: number | null) => (v == null ? '' : String(v).replace('.', ','));

  return (
    <section className="cx-card">
      <CrmSecao titulo="Tipos de consulta" sub="Duração e valor de cada tipo. Valem para as próximas consultas marcadas; as já marcadas guardam o valor do dia." />
      {tipos === null ? <p className="cx-lead">Carregando…</p> : (
        <table className="cx-tabela ges-tipos">
          <thead><tr><th>Nome</th><th>Duração (min)</th><th>Valor (R$)</th><th>Em uso</th></tr></thead>
          <tbody>
            {tipos.map((t) => (
              <tr key={t.codigo}>
                <td><input className="cx-input" defaultValue={t.nome} maxLength={60} aria-label="Nome"
                  onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== t.nome) void salvar(t, { nome: v }); }} /></td>
                <td><input className="cx-input" type="number" min={10} max={480} step={5} defaultValue={t.duracao_min} aria-label="Duração em minutos"
                  onBlur={(e) => { const v = Number(e.target.value); if (v >= 10 && v <= 480 && v !== t.duracao_min) void salvar(t, { duracao_min: v }); }} /></td>
                <td><input className="cx-input" inputMode="decimal" defaultValue={valorTxt(t.valor)} placeholder="—" aria-label="Valor"
                  onBlur={(e) => {
                    const s = e.target.value.trim().replace(/\./g, '').replace(',', '.');
                    const v = s === '' ? null : Number(s);
                    if (v !== null && (Number.isNaN(v) || v < 0)) return;
                    if (v !== (t.valor == null ? null : Number(t.valor))) void salvar(t, { valor: v });
                  }} /></td>
                <td><label className="crm-check"><input type="checkbox" checked={t.ativo} onChange={(e) => void salvar(t, { ativo: e.target.checked })} /> {t.ativo ? 'Sim' : 'Não'}</label></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {msg && <p className="cx-dica-esq" role="status">{msg}</p>}
    </section>
  );
};

const Horarios = () => {
  const [lista, setLista] = useState<GesHorario[] | null>(null);
  const [erro, setErro] = useState('');
  const carregar = () => crm.from('ges_horarios').select('*').order('inicio').then(({ data }: { data: GesHorario[] | null }) => setLista(data ?? []));
  useEffect(() => { void carregar(); }, []);

  const adicionar = async (dia: number) => {
    setErro('');
    const doDia = (lista ?? []).filter((h) => h.dia_semana === dia);
    const ultimo = doDia[doDia.length - 1];
    const [inicio, fim] = ultimo ? ['13:30', '18:00'] : ['08:00', '12:00'];
    const { data, error } = await crm.from('ges_horarios').insert({ dia_semana: dia, inicio, fim }).select('*').single();
    if (error || !data) { setErro('Não foi possível adicionar.'); return; }
    setLista((l) => [...(l ?? []), data as GesHorario]);
  };
  const mudar = async (h: GesHorario, patch: Partial<GesHorario>) => {
    const novo = { ...h, ...patch };
    if (novo.fim <= novo.inicio) { setErro('O fim precisa ser depois do início.'); return; }
    setErro('');
    setLista((l) => (l ?? []).map((x) => (x.id === h.id ? novo : x)));
    const { error } = await crm.from('ges_horarios').update(patch).eq('id', h.id);
    if (error) { setLista((l) => (l ?? []).map((x) => (x.id === h.id ? h : x))); setErro('Não foi possível salvar.'); }
  };
  const tirar = async (h: GesHorario) => {
    setLista((l) => (l ?? []).filter((x) => x.id !== h.id));
    const { error } = await crm.from('ges_horarios').delete().eq('id', h.id);
    if (error) void carregar();
  };

  return (
    <section className="cx-card">
      <CrmSecao titulo="Horários de atendimento" sub="A agenda destaca esses horários, e a IA de atendimento só oferece consultas dentro deles. Para férias ou um compromisso, use Bloquear horário na Agenda." />
      {lista === null ? <p className="cx-lead">Carregando…</p> : (
        <ul className="ges-horarios">
          {ORDEM_DIAS.map((dia) => {
            const doDia = lista.filter((h) => h.dia_semana === dia).sort((a, b) => a.inicio.localeCompare(b.inicio));
            return (
              <li key={dia}>
                <b>{DIAS_SEMANA[dia]}</b>
                <div className="ges-faixas">
                  {doDia.length === 0 && <span className="cx-sub">Sem atendimento</span>}
                  {doDia.map((h) => (
                    <span key={h.id} className="ges-faixa">
                      <input className="cx-input" type="time" step={900} value={h.inicio.slice(0, 5)} onChange={(e) => void mudar(h, { inicio: e.target.value })} aria-label="Início" />
                      <span>às</span>
                      <input className="cx-input" type="time" step={900} value={h.fim.slice(0, 5)} onChange={(e) => void mudar(h, { fim: e.target.value })} aria-label="Fim" />
                      <button type="button" className="cx-icone-btn" onClick={() => void tirar(h)} aria-label="Tirar este horário"><Trash2 className="cx-ico" /></button>
                    </span>
                  ))}
                  <button type="button" className="cx-btn vazado" onClick={() => void adicionar(dia)}>+ Horário</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {erro && <p className="cx-erro">{erro}</p>}
    </section>
  );
};

export default GesConfig;
