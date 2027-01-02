// CRM · lista de contatos (todos os funis), com busca, filtros e exportação para planilha.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { LinkFicha, useContatoMudou } from './fichaLink';
import { Link, Navigate } from 'react-router-dom';
import { useNpAuth } from '@/terapia/NpAuthContext';
import { CorEtapa, CrmCabecalho, CrmNovoContato } from './CrmUi';
import { OFF_TRAFEGO, origemDe,
  carregarConfig, carregarContatos, carregarPessoas, dataCurta, idadeTexto, telefoneBonito,
  type CrmContato, type CrmEtapa, type CrmFunil, type CrmOrigem, type CrmPessoa,
} from './crmClient';

const csv = (linhas: (string | number | null | undefined)[][]) =>
  linhas.map((l) => l.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');

const CrmContatos = () => {
  const { ehCrm } = useNpAuth();
  const [contatos, setContatos] = useState<CrmContato[] | null>(null);
  // editou ou excluiu na ficha lateral: a lista acompanha na hora
  useContatoMudou(useCallback(({ id, contato }) => setContatos((l) => (l ? (contato ? l.map((x) => (x.id === id ? contato : x)) : l.filter((x) => x.id !== id)) : l)), []));
  const [funis, setFunis] = useState<CrmFunil[]>([]);
  const [etapas, setEtapas] = useState<CrmEtapa[]>([]);
  const [origens, setOrigens] = useState<CrmOrigem[]>([]);
  const [pessoas, setPessoas] = useState<CrmPessoa[]>([]);
  const [busca, setBusca] = useState('');
  const [etapa, setEtapa] = useState('');
  const [origem, setOrigem] = useState('');
  const [arquivados, setArquivados] = useState(false);
  const [novo, setNovo] = useState(false);

  useEffect(() => {
    void Promise.all([carregarConfig(), carregarPessoas()]).then(([c, p]) => {
      setFunis(c.funis); setEtapas(c.etapas); setOrigens(c.origens); setPessoas(p);
    });
  }, []);
  useEffect(() => {
    setContatos(null);
    void carregarContatos({ incluirArquivados: arquivados }).then((l) => setContatos(l.sort((a, b) => b.created_at.localeCompare(a.created_at))));
  }, [arquivados]);

  const etapaPor = useMemo(() => Object.fromEntries(etapas.map((e) => [e.id, e])), [etapas]);
  const pessoaNome = useMemo(() => Object.fromEntries(pessoas.map((p) => [p.user_id, p.nome])), [pessoas]);
  const funilNome = useMemo(() => Object.fromEntries(funis.map((f) => [f.id, f.nome])), [funis]);

  const lista = useMemo(() => {
    const t = busca.trim().toLowerCase();
    const tDig = t.replace(/\D/g, '');
    return (contatos ?? []).filter((c) => {
      if (arquivados && !c.arquivado_em) return false;
      if (etapa && (c.etapa_id ?? 'sem') !== etapa) return false;
      if (origem && origemDe(c, origens).id !== origem) return false;
      if (!t) return true;
      return [c.nome, c.crianca_nome, c.email, c.queixa, c.cidade].some((v) => v?.toLowerCase().includes(t))
        || (tDig.length >= 4 && (c.telefone_digitos ?? '').includes(tDig));
    });
  }, [contatos, busca, etapa, origem, arquivados, origens]);

  if (!ehCrm) return <Navigate to="/app" replace />;

  const exportar = () => {
    const cab = ['Nome', 'Telefone', 'E-mail', 'Cidade', 'Criança', 'Nascimento', 'Queixa', 'Origem', 'Indicado por', 'Funil', 'Etapa', 'Responsável', 'Valor previsto', 'Valor fechado', 'Criado em'];
    const linhas = lista.map((c) => [
      c.nome, telefoneBonito(c.telefone), c.email, c.cidade, c.crianca_nome, c.crianca_nascimento, c.queixa,
      origemDe(c, origens).nome, c.indicado_por, funilNome[c.funil_id ?? ''] ?? 'Nenhum', etapaPor[c.etapa_id ?? '']?.nome,
      c.responsavel_id ? pessoaNome[c.responsavel_id] : '', c.valor_previsto, c.valor_fechado, c.created_at.slice(0, 10),
    ]);
    const blob = new Blob([`﻿${csv([cab, ...linhas])}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `contatos-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <CrmCabecalho
        titulo="Contatos" enfase="da clínica." atual="Contatos"
        acoes={(
          <>
            <button type="button" className="cx-btn vazado" onClick={exportar} disabled={!lista.length}>Exportar planilha</button>
            <button type="button" className="cx-btn cheio" onClick={() => setNovo(true)} disabled={!etapas.length}>Novo contato</button>
          </>
        )}
      />
      <div className="crm-filtros">
        <input className="cx-input crm-busca" type="search" placeholder="Buscar por nome, criança, telefone, cidade…" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar" />
        <select className="cx-input" value={etapa} onChange={(e) => setEtapa(e.target.value)} aria-label="Etapa">
          <option value="">Todas as etapas</option>
          <option value="sem">Nenhum funil</option>
          {funis.map((f) => (
            <optgroup key={f.id} label={f.nome}>
              {etapas.filter((e) => e.funil_id === f.id).sort((a, b) => a.ordem - b.ordem).map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
            </optgroup>
          ))}
        </select>
        <select className="cx-input" value={origem} onChange={(e) => setOrigem(e.target.value)} aria-label="Origem">
          <option value="">Todas as origens</option>
          {origens.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
          <option value="off">{OFF_TRAFEGO}</option>
        </select>
        <label className="crm-check"><input type="checkbox" checked={arquivados} onChange={(e) => setArquivados(e.target.checked)} /> Só arquivados</label>
      </div>

      {contatos === null ? (
        <p className="cx-lead">Carregando…</p>
      ) : lista.length === 0 ? (
        <article className="cx-card">
          <h3>{contatos.length ? 'Nenhum contato com esse filtro' : 'Nenhum contato ainda'}</h3>
          <p>{contatos.length ? 'Mude a busca ou os filtros.' : 'Cadastre o primeiro contato. Se quiser, já escolha a etapa dele na pipeline.'}</p>
        </article>
      ) : (
        <div className="cx-card crm-tabela-wrap">
          <table className="cx-tabela crm-tabela">
            <thead>
              <tr><th>Nome</th><th>Criança</th><th>Telefone</th><th>Etapa</th><th>Origem</th><th>Responsável</th><th>Desde</th></tr>
            </thead>
            <tbody>
              {lista.map((c) => {
                const e = etapaPor[c.etapa_id ?? ''];
                return (
                  <tr key={c.id}>
                    <td className="nome"><LinkFicha id={c.id}>{c.nome}</LinkFicha></td>
                    <td>{c.crianca_nome ?? '—'}{c.crianca_nascimento ? <small> · {idadeTexto(c.crianca_nascimento)}</small> : null}</td>
                    <td>{telefoneBonito(c.telefone) || '—'}</td>
                    <td>{e ? <span className="crm-etapa-atual"><CorEtapa cor={e.cor} />{e.nome}</span> : 'Nenhum'}</td>
                    <td>{origemDe(c, origens).nome}</td>
                    <td>{c.responsavel_id ? pessoaNome[c.responsavel_id] ?? '—' : '—'}</td>
                    <td>{dataCurta(c.created_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="cx-dica-esq">{lista.length} {lista.length === 1 ? 'contato' : 'contatos'}</p>
        </div>
      )}

      {novo && (
        <CrmNovoContato
          funis={funis} etapas={etapas} origens={origens} pessoas={pessoas} podeSemFunil
          aoFechar={() => setNovo(false)}
          aoCriar={(c) => { setNovo(false); setContatos((l) => [c, ...(l ?? [])]); }}
        />
      )}
    </>
  );
};

export default CrmContatos;
