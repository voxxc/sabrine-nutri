import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { dataCurta, diasDesde, idade, nomeDegrau, np, type NpAlimento, type NpMissao, type NpPaciente } from './npClient';
import { NpDegrausBarra, NpTrilha } from './NpUi';
import { useNpAuth } from './NpAuthContext';

type Linha = { p: NpPaciente; missao: NpMissao | null; alimento: NpAlimento | null; ultimo: string | null; semana: number };

/** Carrega pacientes + missão enviada + registros recentes (usado também no Início da equipe). */
export async function carregarPainel(): Promise<Linha[]> {
  const { data: pacs } = await np.from('np_pacientes').select('*').eq('ativo', true).order('nome');
  const pacientes = (pacs ?? []) as NpPaciente[];
  if (!pacientes.length) return [];
  const ids = pacientes.map((p) => p.id);
  const desde = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const [{ data: ms }, { data: regs }, { data: als }] = await Promise.all([
    np.from('np_planos').select('*').in('paciente_id', ids).eq('status', 'enviado').order('enviado_em', { ascending: false }),
    np.from('np_registros').select('paciente_id, data, created_at').in('paciente_id', ids).gte('data', desde).order('data', { ascending: false }),
    np.from('np_alimentos').select('*').in('paciente_id', ids),
  ]);
  const missoes = (ms ?? []) as NpMissao[];
  const registros = (regs ?? []) as { paciente_id: string; data: string }[];
  const alimentos = (als ?? []) as NpAlimento[];
  const semanaDesde = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  return pacientes.map((p) => {
    const missao = missoes.find((m) => m.paciente_id === p.id) ?? null;
    const rs = registros.filter((r) => r.paciente_id === p.id);
    return {
      p,
      missao,
      alimento: missao?.alimento_id ? alimentos.find((a) => a.id === missao.alimento_id) ?? null : null,
      ultimo: rs[0]?.data ?? null,
      semana: rs.filter((r) => r.data >= semanaDesde).length,
    };
  });
}

export const NpTabelaPacientes = ({ linhas }: { linhas: Linha[] }) => (
  <div className="np-tabela-wrap">
    <table className="np-tabela">
      <thead>
        <tr><th>Criança</th><th>Missão</th><th>Degrau</th><th>Registros (7 dias)</th><th>Último</th></tr>
      </thead>
      <tbody>
        {linhas.map(({ p, missao, alimento, ultimo, semana }) => (
          <tr key={p.id}>
            <td className="nome"><Link to={`/app/pacientes/${p.id}`}>{p.nome}</Link><small>{idade(p.nascimento)}</small></td>
            <td>{missao ? missao.titulo : <span className="np-chip">Sem missão</span>}</td>
            <td>{alimento ? <NpDegrausBarra atual={alimento.degrau} meta={missao?.degrau_meta} /> : '—'}</td>
            <td className="num">{semana}</td>
            <td>{ultimo ? dataCurta(ultimo) : '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export type { Linha as NpLinhaPainel };

/** Alertas a partir do painel: avanço, família sem registrar, criança sem missão. */
export const alertasDoPainel = (linhas: Linha[]) => {
  const out: { tipo: 'boa' | 'atencao' | 'info'; texto: string; para: string }[] = [];
  for (const l of linhas) {
    const para = `/app/pacientes/${l.p.id}`;
    if (l.alimento && l.missao?.degrau_meta && l.alimento.degrau >= l.missao.degrau_meta) {
      out.push({ tipo: 'boa', texto: `${l.p.nome} chegou a ${nomeDegrau(l.alimento.degrau)} com ${l.alimento.nome}. Meta da missão atingida.`, para });
    }
    if (l.missao) {
      const d = diasDesde(l.ultimo ?? l.missao.enviado_em);
      if (d !== null && d >= 4) out.push({ tipo: 'atencao', texto: `${l.p.nome}: ${d} dias sem registro da família.`, para });
    } else {
      out.push({ tipo: 'info', texto: `${l.p.nome} ainda não tem missão enviada.`, para });
    }
  }
  return out;
};

const NpPacientes = () => {
  const { ehProfissional, user } = useNpAuth();
  const nav = useNavigate();
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [aberto, setAberto] = useState(false);
  const [form, setForm] = useState({ nome: '', nascimento: '', alergias: '', observacoes: '' });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => { if (ehProfissional) void carregarPainel().then(setLinhas); }, [ehProfissional]);

  if (!ehProfissional) return <Navigate to="/app" replace />;

  const criar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    if (form.nome.trim().length < 2) { setErro('Informe o nome da criança.'); return; }
    setEnviando(true);
    const { data, error } = await np.from('np_pacientes').insert({
      profissional_id: user!.id,
      nome: form.nome.trim(),
      nascimento: form.nascimento || null,
      alergias: form.alergias.split(',').map((s) => s.trim()).filter(Boolean),
      observacoes: form.observacoes.trim() || null,
    }).select('id').single();
    setEnviando(false);
    if (error || !data) { setErro('Não foi possível cadastrar a criança. Tente de novo.'); return; }
    nav(`/app/pacientes/${(data as { id: string }).id}`);
  };

  const campo = (k: keyof typeof form) => ({
    value: form[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
  });

  return (
    <>
      <div className="np-titulo">
        <div>
          <NpTrilha itens={[{ rot: 'Início', para: '/app' }, { rot: 'Planejamento individualizado' }]} />
          <h1>Crianças em <em>acompanhamento.</em></h1>
        </div>
        <button type="button" className="np-btn cheio" onClick={() => setAberto((v) => !v)} aria-expanded={aberto}>
          {aberto ? 'Fechar' : 'Cadastrar criança'}
        </button>
      </div>

      {aberto && (
        <form className="np-card np-form np-form-largo" onSubmit={criar}>
          <h3>Nova criança</h3>
          <div className="np-form-grade">
            <label className="np-campo" htmlFor="np-pc-nome"><span>Nome</span>
              <input id="np-pc-nome" className="np-input" {...campo('nome')} maxLength={120} required autoComplete="off" />
            </label>
            <label className="np-campo" htmlFor="np-pc-nasc"><span>Nascimento</span>
              <input id="np-pc-nasc" className="np-input" type="date" {...campo('nascimento')} />
            </label>
          </div>
          <label className="np-campo" htmlFor="np-pc-alerg"><span>Alergias (separe por vírgula)</span>
            <input id="np-pc-alerg" className="np-input" {...campo('alergias')} placeholder="Ex.: leite, ovo" />
          </label>
          <label className="np-campo" htmlFor="np-pc-obs"><span>Observações para a equipe</span>
            <textarea id="np-pc-obs" className="np-input np-textarea" {...campo('observacoes')} rows={3} maxLength={2000} placeholder="Diagnóstico, sensibilidades, rotina" />
          </label>
          {erro && <p className="np-erro" role="alert">{erro}</p>}
          <button className="np-btn cheio" type="submit" disabled={enviando}>{enviando ? 'Salvando…' : 'Cadastrar e abrir a ficha'}</button>
        </form>
      )}

      {linhas === null ? (
        <p className="np-lead">Carregando…</p>
      ) : linhas.length === 0 ? (
        <article className="np-card">
          <h3>Nenhuma criança cadastrada ainda</h3>
          <p>Cadastre a primeira criança. Na ficha dela você registra os alimentos, monta a missão da semana e gera o convite da família.</p>
        </article>
      ) : (
        <>
          {alertasDoPainel(linhas).length > 0 && (
            <ul className="np-alertas">
              {alertasDoPainel(linhas).map((a, i) => (
                <li key={i}>
                  <Link to={a.para}>
                    <span className={`np-tag ${a.tipo}`}>{a.tipo === 'boa' ? 'Avanço' : a.tipo === 'atencao' ? 'Atenção' : 'Pendente'}</span>
                    <span>{a.texto}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <NpTabelaPacientes linhas={linhas} />
        </>
      )}
    </>
  );
};

export default NpPacientes;
