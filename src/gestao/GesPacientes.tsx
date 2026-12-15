// Gestão · Pacientes: as crianças e famílias que a clínica atende, com o objetivo da triagem,
// a última e a próxima consulta. A ficha completa (CRM) abre ao clicar; a tela de atendimento vem na fase 3.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CrmCabecalho } from '@/crm/CrmUi';
import { crm, dataCurta, idadeTexto, OBJETIVO_ROTULO, telefoneBonito, type CrmConsulta, type CrmContato } from '@/crm/crmClient';

type Linha = CrmContato & { ultima?: string; proxima?: string; consultas: number };

const GesPacientes = () => {
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [busca, setBusca] = useState('');
  const [aba, setAba] = useState<'atendimento' | 'todos'>('atendimento');

  useEffect(() => {
    void Promise.all([
      crm.from('crm_contatos').select('*').is('arquivado_em', null).order('nome'),
      crm.from('crm_consultas').select('contato_id, inicio, status'),
    ]).then(([c, k]: [{ data: CrmContato[] | null }, { data: Pick<CrmConsulta, 'contato_id' | 'inicio' | 'status'>[] | null }]) => {
      const agora = Date.now();
      const por = new Map<string, { ultima?: string; proxima?: string; n: number }>();
      for (const x of k.data ?? []) {
        if (x.status === 'cancelada') continue;
        const r = por.get(x.contato_id) ?? { n: 0 };
        r.n += 1;
        const t = new Date(x.inicio).getTime();
        if (t < agora && x.status !== 'faltou') { if (!r.ultima || x.inicio > r.ultima) r.ultima = x.inicio; }
        if (t >= agora && x.status === 'agendada') { if (!r.proxima || x.inicio < r.proxima) r.proxima = x.inicio; }
        por.set(x.contato_id, r);
      }
      setLinhas((c.data ?? []).map((ct) => { const r = por.get(ct.id); return { ...ct, ultima: r?.ultima, proxima: r?.proxima, consultas: r?.n ?? 0 }; }));
    });
  }, []);

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (linhas ?? [])
      .filter((l) => aba === 'todos' || l.consultas > 0 || !!l.paciente_id)
      .filter((l) => !q || [l.nome, l.crianca_nome, l.telefone, l.cidade].some((v) => v?.toLowerCase().includes(q)));
  }, [linhas, busca, aba]);

  return (
    <>
      <CrmCabecalho titulo="Pacientes" enfase="da clínica." atual="Pacientes" sub="Quem já tem consulta marcada ou é paciente do NeuroPaladar." />
      <div className="crm-filtros">
        <input className="cx-input crm-busca" type="search" placeholder="Buscar por criança, responsável, telefone ou cidade" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar" />
        <div className="cx-abas-pilula" role="group" aria-label="Quem mostrar">
          <button type="button" className={aba === 'atendimento' ? 'ativo' : ''} aria-pressed={aba === 'atendimento'} onClick={() => setAba('atendimento')}>Em atendimento</button>
          <button type="button" className={aba === 'todos' ? 'ativo' : ''} aria-pressed={aba === 'todos'} onClick={() => setAba('todos')}>Todos os contatos</button>
        </div>
      </div>
      {linhas === null ? <p className="cx-lead">Carregando…</p> : lista.length === 0 ? (
        <article className="cx-card">
          <h3>{linhas.length ? 'Ninguém com esse filtro' : 'Nenhum paciente ainda'}</h3>
          <p>{aba === 'atendimento' ? 'Quem tiver consulta marcada aparece aqui. Marque pela Agenda ou pela ficha do contato no CRM.' : 'Mude a busca.'}</p>
        </article>
      ) : (
        <div className="cx-card crm-tabela-wrap">
          <table className="cx-tabela crm-tabela">
            <thead><tr><th>Criança</th><th>Responsável</th><th>Objetivo</th><th>Última consulta</th><th>Próxima</th><th /></tr></thead>
            <tbody>
              {lista.map((l) => (
                <tr key={l.id}>
                  <td className="nome"><Link to={`/crm/contatos/${l.id}`}>{l.crianca_nome || '—'}</Link>{l.crianca_nascimento ? <small> · {idadeTexto(l.crianca_nascimento)}</small> : null}</td>
                  <td>{l.nome}{l.telefone ? <small> · {telefoneBonito(l.telefone)}</small> : null}</td>
                  <td>{l.objetivo ? OBJETIVO_ROTULO[l.objetivo] : '—'}</td>
                  <td>{l.ultima ? dataCurta(l.ultima) : '—'}</td>
                  <td>{l.proxima ? <b>{dataCurta(l.proxima)}</b> : '—'}</td>
                  <td>{l.paciente_id ? <Link className="cx-tag boa" to={`/app/pacientes/${l.paciente_id}`}>NeuroPaladar</Link> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="cx-dica-esq">{lista.length} {lista.length === 1 ? 'pessoa' : 'pessoas'}</p>
        </div>
      )}
    </>
  );
};

export default GesPacientes;
