// Gestão · Pacientes: todos os pacientes da clínica, com a última consulta e o que falta conferir.
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, FileText } from 'lucide-react';
import { CrmCabecalho, CrmJanela } from '@/crm/CrmUi';
import { crm, dataCurta, idadeTexto, telefoneBonito } from '@/crm/crmClient';
import { avisarPaciente, LinkPaciente, useAbrirPaciente, usePacienteMudou } from './pacienteLink';
import { dia, semAcento, SITUACAO, type PacienteLinha } from './gesClient';

type Filtro = 'todos' | 'primeira' | 'revisar' | 'documentos' | 'formulario' | 'proximas' | 'arquivados';
const POR_PAGINA = 50;
const vazio = { nome: '', responsavel: '', telefone: '', nascimento: '', cidade: '' };

const Novo = ({ existentes, aoFechar }: { existentes: PacienteLinha[]; aoFechar: () => void }) => {
  const abrir = useAbrirPaciente();
  const [f, setF] = useState(vazio);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const campo = (k: keyof typeof vazio) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value })) });
  const dig = f.telefone.replace(/\D/g, '').slice(-8);
  const nome = semAcento(f.nome.trim());
  const parecidos = existentes.filter((p) => (dig.length === 8 && p.telefone_digitos.endsWith(dig)) || (nome.length > 3 && semAcento(p.nome) === nome)).slice(0, 5);
  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    if (f.nome.trim().length < 2) { setErro('Informe o nome do paciente.'); return; }
    setSalvando(true);
    const { data, error } = await crm.from('ges_pacientes').insert({
      nome: f.nome.trim(), responsavel: f.responsavel.trim() || null, telefone: f.telefone.trim() || null, nascimento: f.nascimento || null, cidade: f.cidade.trim() || null,
    }).select('id').single();
    setSalvando(false);
    if (error || !data) { setErro('Não foi possível cadastrar. Tente de novo.'); return; }
    const id = (data as { id: string }).id; avisarPaciente(id); aoFechar(); abrir(id);
  };
  return (
    <CrmJanela titulo="Novo paciente" aoFechar={aoFechar}>
      <form className="cx-form" onSubmit={(e) => void salvar(e)}>
        <div className="cx-form-grade">
          <label className="cx-campo"><span>Nome do paciente</span><input className="cx-input" {...campo('nome')} maxLength={160} /></label>
          <label className="cx-campo"><span>Nascimento</span><input className="cx-input" type="date" {...campo('nascimento')} /></label>
          <label className="cx-campo"><span>Responsável (se criança)</span><input className="cx-input" {...campo('responsavel')} maxLength={120} /></label>
          <label className="cx-campo"><span>Telefone</span><input className="cx-input" {...campo('telefone')} inputMode="tel" /></label>
          <label className="cx-campo"><span>Cidade</span><input className="cx-input" {...campo('cidade')} maxLength={80} /></label>
        </div>
        {parecidos.length > 0 && (
          <div className="cx-aviso"><b>Já existe na clínica:</b>
            <ul className="gp-parecidos">{parecidos.map((p) => <li key={p.id}><LinkPaciente id={p.id} onClick={aoFechar}>{p.nome}</LinkPaciente> · {telefoneBonito(p.telefone)}{p.ultima ? ` · última em ${dia(p.ultima)}` : ''}</li>)}</ul>
          </div>
        )}
        {erro && <p className="cx-erro">{erro}</p>}
        <div className="crm-form-acoes"><button type="button" className="cx-btn" onClick={aoFechar}>Cancelar</button><button type="submit" className="cx-btn cheio" disabled={salvando}>{salvando ? 'Salvando…' : 'Cadastrar'}</button></div>
      </form>
    </CrmJanela>
  );
};

const GesPacientes = () => {
  const [linhas, setLinhas] = useState<PacienteLinha[] | null>(null);
  const [erro, setErro] = useState('');
  const [novo, setNovo] = useState(false);
  // busca e filtros ficam no endereço: abrir uma ficha e voltar não perde o lugar
  const [params, setParams] = useSearchParams();
  const busca = params.get('q') ?? ''; const filtro = (params.get('f') ?? 'todos') as Filtro; const ano = params.get('ano') ?? ''; const ordem = params.get('o') ?? 'nome';
  const pagina = Math.max(1, Number(params.get('p') ?? 1) || 1);
  const mudar = (k: string, v: string) => setParams((a) => { const n = new URLSearchParams(a); if (v) n.set(k, v); else n.delete(k); if (k !== 'p') n.delete('p'); return n; }, { replace: true });

  useEffect(() => {
    void (async () => {
      const todos: PacienteLinha[] = [];
      for (let i = 0; ; i += 500) {
        const { data, error } = await crm.from('ges_pacientes_lista').select('*').order('nome').order('id').range(i, i + 499);
        if (error) { setErro('Não foi possível carregar os pacientes. Atualize a página.'); setLinhas([]); return; }
        todos.push(...((data ?? []) as PacienteLinha[]));
        if ((data ?? []).length < 500) break;
      }
      setLinhas(todos.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' })));
    })();
  }, []);

  // a ficha avisa quando muda: atualiza só aquela linha
  usePacienteMudou(useCallback((id: string) => {
    void crm.from('ges_pacientes_lista').select('*').eq('id', id).maybeSingle().then(({ data }: { data: PacienteLinha | null }) => {
      if (data) setLinhas((l) => l && [...l.filter((x) => x.id !== id), data].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' })));
    });
  }, []));

  const ativos = useMemo(() => (linhas ?? []).filter((l) => !l.arquivado_em), [linhas]);
  const anos = useMemo(() => { const m = new Map<string, number>(); for (const l of ativos) if (l.ultima) m.set(l.ultima.slice(0, 4), (m.get(l.ultima.slice(0, 4)) ?? 0) + 1); return [...m].sort((a, b) => b[0].localeCompare(a[0])); }, [ativos]);
  const lista = useMemo(() => {
    const q = semAcento(busca.trim()); const dig = q.replace(/\D/g, '');
    const l = (filtro === 'arquivados' ? (linhas ?? []).filter((x) => x.arquivado_em) : ativos).filter((x) =>
      (filtro !== 'primeira' || x.so_primeira) && (filtro !== 'revisar' || x.revisar.length > 0) && (filtro !== 'documentos' || x.documentos > 0) && (filtro !== 'formulario' || x.formulario === 'novo') && (filtro !== 'proximas' || !!x.proxima)
      && (!ano || (ano === 'sem' ? !x.ultima : x.ultima?.startsWith(ano)))
      && (!q || [x.nome, x.responsavel, x.email, x.cidade, x.diagnosticos].some((v) => v && semAcento(v).includes(q)) || (dig.length >= 4 && x.telefone_digitos.includes(dig))));
    if (ordem === 'recente') l.sort((a, b) => (b.ultima ?? '').localeCompare(a.ultima ?? ''));
    if (ordem === 'antiga') l.sort((a, b) => (a.ultima ?? '9').localeCompare(b.ultima ?? '9'));
    return l;
  }, [linhas, ativos, busca, filtro, ano, ordem]);
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA)); const pg = Math.min(pagina, paginas);
  const n = (f: (l: PacienteLinha) => boolean) => ativos.filter(f).length;
  const cartoes: [Filtro, number, string][] = [
    ['todos', ativos.length, 'pacientes'], ['primeira', n((l) => l.so_primeira), 'só fizeram a primeira consulta'], ['proximas', n((l) => !!l.proxima), 'com consulta marcada'],
    ['documentos', n((l) => l.documentos > 0), 'com documentos'], ['formulario', n((l) => l.formulario === 'novo'), 'com respostas novas'], ['revisar', n((l) => l.revisar.length > 0), 'para conferir'],
  ];

  return (
    <>
      <CrmCabecalho titulo="Pacientes" enfase="" sub="O cadastro da clínica: histórico, anamnese, alimentação, medidas e documentos." acoes={<button type="button" className="cx-btn cheio" onClick={() => setNovo(true)}>Novo paciente</button>} />
      {erro && <p className="cx-erro" role="alert">{erro}</p>}
      {linhas === null ? <p className="cx-lead">Carregando…</p> : (
        <>
          <div className="gp-cartoes">{cartoes.map(([f, v, r]) => <button key={f} type="button" aria-pressed={filtro === f} onClick={() => mudar('f', f === 'todos' ? '' : f)}><b>{v}</b><span>{r}</span></button>)}</div>
          <div className="crm-filtros">
            <input className="cx-input crm-busca" type="search" placeholder="Buscar por nome, responsável, telefone ou cidade" value={busca} onChange={(e) => mudar('q', e.target.value)} aria-label="Buscar" />
            <select className="cx-input gp-sel" value={ano} onChange={(e) => mudar('ano', e.target.value)} aria-label="Ano da última consulta">
              <option value="">Última consulta: qualquer ano</option>{anos.map(([a, q]) => <option key={a} value={a}>Última em {a} ({q})</option>)}<option value="sem">Sem consulta registrada</option>
            </select>
            <select className="cx-input gp-sel" value={ordem} onChange={(e) => mudar('o', e.target.value === 'nome' ? '' : e.target.value)} aria-label="Ordenar"><option value="nome">Por nome</option><option value="recente">Consulta mais recente</option><option value="antiga">Consulta mais antiga</option></select>
            <select className="cx-input gp-sel" value={filtro === 'arquivados' ? 'arquivados' : 'ativos'} onChange={(e) => mudar('f', e.target.value === 'arquivados' ? 'arquivados' : '')} aria-label="Arquivados"><option value="ativos">Cadastro atual</option><option value="arquivados">Arquivados</option></select>
          </div>
          {lista.length === 0 ? <article className="cx-card"><h3>{linhas.length ? 'Ninguém com esse filtro' : 'Nenhum paciente ainda'}</h3><p>{linhas.length ? 'Mude a busca ou os filtros.' : 'Cadastre o primeiro em Novo paciente.'}</p></article> : (
            <div className="cx-card crm-tabela-wrap">
              <table className="cx-tabela crm-tabela gp-tabela">
                <thead><tr><th>Paciente</th><th>Telefone</th><th>Última consulta</th><th>Tipo</th><th>Próxima</th><th /></tr></thead>
                <tbody>{lista.slice((pg - 1) * POR_PAGINA, pg * POR_PAGINA).map((l) => (
                  <tr key={l.id}>
                    <td className="nome"><LinkPaciente id={l.id}>{l.nome}</LinkPaciente>{l.nascimento ? <small> · {idadeTexto(l.nascimento)}</small> : null}{l.responsavel ? <small> · resp. {l.responsavel}</small> : null}</td>
                    <td>{telefoneBonito(l.telefone) || '—'}</td>
                    <td>{dia(l.ultima) || '—'}{l.registros > 1 ? <small> · {l.registros} registros</small> : null}</td>
                    <td>{l.ultimo_procedimento ?? '—'}</td>
                    <td>{l.proxima ? <b>{dataCurta(l.proxima)}</b> : '—'}</td>
                    <td className="gp-selos">
                      {l.situacao !== 'ativo' && <span className="cx-tag info">{SITUACAO[l.situacao]}</span>}
                      {l.formulario === 'novo' && <span className="cx-tag atencao">Família respondeu</span>}
                      {l.formulario === 'aberto' && <span className="cx-tag info">Formulário enviado</span>}
                      {l.documentos > 0 && <span className="cx-tag boa" title={`${l.documentos} documento(s)`}><FileText className="gp-mini" /> {l.documentos}</span>}
                      {l.revisar.length > 0 && <span className="cx-tag atencao" title={l.revisar.join('\n')}><AlertTriangle className="gp-mini" /> Conferir</span>}
                    </td>
                  </tr>
                ))}</tbody>
              </table>
              <div className="gp-paginas">
                <span className="cx-dica-esq">{(pg - 1) * POR_PAGINA + 1} a {Math.min(pg * POR_PAGINA, lista.length)} de {lista.length}</span>
                {paginas > 1 && <span><button type="button" className="cx-btn" disabled={pg <= 1} onClick={() => mudar('p', String(pg - 1))}>Anterior</button><button type="button" className="cx-btn" disabled={pg >= paginas} onClick={() => mudar('p', String(pg + 1))}>Próxima</button></span>}
              </div>
            </div>
          )}
        </>
      )}
      {novo && <Novo existentes={linhas ?? []} aoFechar={() => setNovo(false)} />}
    </>
  );
};

export default GesPacientes;
