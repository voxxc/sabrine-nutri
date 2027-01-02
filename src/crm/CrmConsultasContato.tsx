// CRM · consultas de um contato (ficha): agendar com a Sabrine ou outra nutricionista e marcar o que aconteceu.
import { useEffect, useState, type FormEvent } from 'react';
import { CalendarPlus } from 'lucide-react';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { carregarTiposConsulta, crm, dinheiro, STATUS_CONSULTA, TIPO_CONSULTA, type CrmConsulta, type CrmEtapa, type CrmPessoa, type ConsultaStatus, type GesTipoConsulta } from './crmClient';
import { confirmar } from '@/lib/dialogo';

export const CrmConsultasContato = ({ contatoId, funilId, etapaId, etapas, pessoas, aoMudarEtapa, iniciarAgendando = false, jaPaciente = false }: {
  contatoId: string; funilId: string | null; etapaId: string | null; etapas: CrmEtapa[]; pessoas: CrmPessoa[]; aoMudarEtapa: () => void; iniciarAgendando?: boolean; jaPaciente?: boolean;
}) => {
  const { user } = useNpAuth();
  const [lista, setLista] = useState<CrmConsulta[]>([]);
  const [form, setForm] = useState<{ data: string; hora: string; tipo: CrmConsulta['tipo']; profissional: string; duracao: string } | null>(null);
  const [erro, setErro] = useState('');
  const [tipos, setTipos] = useState<GesTipoConsulta[]>([]);
  useEffect(() => { void carregarTiposConsulta().then(setTipos); }, []);
  const duracaoDo = (t: string) => String(tipos.find((x) => x.codigo === t)?.duracao_min ?? 60);
  const nomeTipo = (t: CrmConsulta['tipo']) => tipos.find((x) => x.codigo === t)?.nome ?? TIPO_CONSULTA[t];
  const opcoesTipo = tipos.length ? tipos.filter((x) => x.ativo || x.codigo === form?.tipo).map((x) => [x.codigo, x.nome] as const) : Object.entries(TIPO_CONSULTA);

  const carregar = async () => {
    const { data } = await crm.from('crm_consultas').select('*').eq('contato_id', contatoId).order('inicio', { ascending: false });
    setLista((data ?? []) as CrmConsulta[]);
    return (data ?? []).length > 0;
  };
  useEffect(() => { void carregar(); }, [contatoId]); // eslint-disable-line react-hooks/exhaustive-deps

  // a consulta é com a Sabrine (admin) por padrão; senão com quem está logado
  const padrao = pessoas.find((p) => p.papel === 'admin' && /sabrine/i.test(p.nome))?.user_id ?? user?.id ?? '';

  const abrirForm = (temAntes: boolean) => {
    const d = new Date(Date.now() + 86_400_000); const tipo = temAntes ? 'retorno' : 'primeira';
    setForm({ data: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, hora: '09:00', tipo, profissional: padrao, duracao: duracaoDo(tipo) });
  };
  // atalho "Consulta" da ficha lateral: já abre o formulário (depois de saber os tipos e se há consulta anterior)
  useEffect(() => {
    if (!iniciarAgendando) return;
    void Promise.all([carregarTiposConsulta(), carregar()]).then(([t, temConsulta]) => {
      const tem = temConsulta || jaPaciente; // já é da clínica: retorno, mesmo sem consulta nesta agenda
      setTipos(t);
      const tipo = tem ? 'retorno' : 'primeira';
      abrirForm(tem);
      setForm((x) => (x ? { ...x, duracao: String(t.find((y) => y.codigo === tipo)?.duracao_min ?? 60) } : x));
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const agendar = async (e: FormEvent) => {
    e.preventDefault();
    if (!form?.data || !form.hora) { setErro('Informe o dia e a hora.'); return; }
    setErro('');
    const inicio = new Date(`${form.data}T${form.hora}:00`).toISOString();
    const { data, error } = await crm.from('crm_consultas').insert({
      contato_id: contatoId, profissional_id: form.profissional || null, inicio, tipo: form.tipo, duracao_min: Number(form.duracao) || 60,
    }).select('*').single();
    if (error || !data) { setErro('Não foi possível agendar.'); return; }
    setLista((l) => [data as CrmConsulta, ...l]);
    setForm(null);
    // como no Solvenza: marcar a consulta leva o card para a etapa "Consulta agendada" (se ainda estiver antes dela)
    const doFunil = etapas.filter((x) => x.funil_id === funilId).sort((a, b) => a.ordem - b.ordem);
    const alvo = doFunil.find((x) => /consulta agendada/i.test(x.nome));
    const atual = doFunil.find((x) => x.id === etapaId);
    if (alvo && atual && atual.tipo === 'aberta' && atual.ordem < alvo.ordem) {
      await crm.from('crm_contatos').update({ etapa_id: alvo.id }).eq('id', contatoId);
      aoMudarEtapa();
    }
  };

  const mudar = async (k: CrmConsulta, status: ConsultaStatus) => {
    setLista((l) => l.map((x) => (x.id === k.id ? { ...x, status } : x)));
    const { error } = await crm.from('crm_consultas').update({ status }).eq('id', k.id);
    if (error) { setLista((l) => l.map((x) => (x.id === k.id ? k : x))); return; }
    if (status === 'realizada') {
      const doFunil = etapas.filter((x) => x.funil_id === funilId).sort((a, b) => a.ordem - b.ordem);
      const alvo = doFunil.find((x) => /consulta realizada/i.test(x.nome));
      const atual = doFunil.find((x) => x.id === etapaId);
      if (alvo && atual && atual.tipo === 'aberta' && atual.ordem < alvo.ordem) {
        await crm.from('crm_contatos').update({ etapa_id: alvo.id }).eq('id', contatoId);
      }
    }
    aoMudarEtapa();
  };
  const apagar = async (k: CrmConsulta) => {
    if (!await confirmar('Apagar esta consulta?')) return;
    setLista((l) => l.filter((x) => x.id !== k.id));
    await crm.from('crm_consultas').delete().eq('id', k.id);
  };

  const nomePessoa = (id: string | null) => pessoas.find((p) => p.user_id === id)?.nome ?? '—';
  const agora = Date.now();
  return (
    <section className="cx-bloco">
      <div className="cx-bloco-cab">
        <h2>Consultas</h2>
        {!form && <button type="button" className="cx-btn" onClick={() => abrirForm(lista.length > 0 || jaPaciente)}><CalendarPlus className="cx-ico" /> Agendar consulta</button>}
      </div>
      {form && (
        <form className="cx-form" onSubmit={agendar}>
          <div className="cx-form-grade">
            <label className="cx-campo"><span>Dia</span><input className="cx-input" type="date" value={form.data} onChange={(e) => setForm({ ...form, data: e.target.value })} required /></label>
            <label className="cx-campo"><span>Hora</span><input className="cx-input" type="time" value={form.hora} onChange={(e) => setForm({ ...form, hora: e.target.value })} required /></label>
            <label className="cx-campo"><span>Com</span>
              <select className="cx-input" value={form.profissional} onChange={(e) => setForm({ ...form, profissional: e.target.value })}>
                {pessoas.map((p) => <option key={p.user_id} value={p.user_id}>{p.nome}</option>)}
              </select>
            </label>
            <label className="cx-campo"><span>Tipo</span>
              <select className="cx-input" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as CrmConsulta['tipo'], duracao: duracaoDo(e.target.value) })}>
                {opcoesTipo.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
          </div>
          {erro && <p className="cx-erro">{erro}</p>}
          <div className="crm-form-acoes">
            <button type="button" className="cx-btn" onClick={() => setForm(null)}>Cancelar</button>
            <button type="submit" className="cx-btn cheio">Agendar</button>
          </div>
        </form>
      )}
      {lista.length === 0 ? <p className="cx-vazio">Nenhuma consulta ainda.</p> : (
        <ul className="cx-consultas">
          {lista.map((k) => {
            const d = new Date(k.inicio);
            const semStatus = k.status === 'agendada' && d.getTime() < agora;
            return (
              <li key={k.id} className={semStatus ? 'sem-status' : ''}>
                <div className="cx-consulta-info">
                  <b>{d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })} às {d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</b>
                  <small>{nomeTipo(k.tipo)} · {k.duracao_min} min{k.valor != null ? ` · ${dinheiro(k.valor)}` : ''} · com {nomePessoa(k.profissional_id)}</small>
                </div>
                <span className={`cx-tag ${k.status === 'realizada' ? 'boa' : semStatus || k.status === 'cancelada' || k.status === 'faltou' ? 'atencao' : 'info'}`}>
                  {semStatus ? 'Sem status' : STATUS_CONSULTA[k.status]}
                </span>
                <select className="cx-input cx-consulta-status" value={k.status} onChange={(e) => void mudar(k, e.target.value as ConsultaStatus)} aria-label="Situação da consulta">
                  {Object.entries(STATUS_CONSULTA).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <button type="button" className="crm-ev-x" onClick={() => void apagar(k)} aria-label="Apagar consulta">×</button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
