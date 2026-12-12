// Plano individual (família): tudo o que a nutricionista separou para a criança, com "Fizemos" e pontos.
// Fonte: np_conteudo_liberacoes (Envio de conteúdos) + itens da missão enviada; feito = np_realizacoes.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CONTEUDO_CAMPOS, TIPO_ROTULO, carregarPontos, dataCurta, hojeISO, np, primeiroNome, type NpConteudo, type NpPaciente, type NpPontos,
} from './npClient';
import { NpFoto, NpPontosCartao, NpTrilha } from './NpUi';
import { ORDEM_SECOES, SECOES, secaoDoTipo } from './NpSecao';
import { useNpAuth } from './NpAuthContext';

type Crianca = { paciente: NpPaciente | null };
type Feito = { id: string; conteudo_id: string; data: string; autor_id: string };
const CHAVE_CRIANCA = 'np_crianca';

const NpPlano = () => {
  const { user } = useNpAuth();
  const [criancas, setCriancas] = useState<NpPaciente[] | null>(null);
  const [sel, setSel] = useState<string>(() => { try { return localStorage.getItem(CHAVE_CRIANCA) ?? ''; } catch { return ''; } });

  useEffect(() => {
    if (!user) return;
    void np.from('np_vinculos').select('paciente:np_pacientes(*)').eq('user_id', user.id)
      .then(({ data }: { data: Crianca[] | null }) => {
        const cs = (data ?? []).map((c) => c.paciente).filter((p): p is NpPaciente => !!p?.ativo);
        setCriancas(cs);
        setSel((s) => (cs.some((c) => c.id === s) ? s : cs[0]?.id ?? ''));
      });
  }, [user]);

  const escolher = (id: string) => {
    setSel(id);
    try { localStorage.setItem(CHAVE_CRIANCA, id); } catch { /* só nesta visita */ }
  };

  if (criancas === null) return <p className="np-lead">Carregando…</p>;
  if (criancas.length === 0) {
    return (
      <>
        <div className="np-titulo"><div><NpTrilha itens={[{ rot: 'Início', para: '/app' }, { rot: 'Plano individual' }]} /><h1>Plano <em>individual.</em></h1></div></div>
        <article className="np-card"><h3>Nenhuma criança ligada a esta conta</h3><p>Abra o convite da nutricionista estando conectada(o) a esta conta.</p></article>
      </>
    );
  }
  const crianca = criancas.find((c) => c.id === sel) ?? criancas[0];
  return (
    <>
      {criancas.length > 1 && (
        <div className="np-filhos" role="tablist" aria-label="Qual criança">
          <span className="rot">Criança:</span>
          {criancas.map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={c.id === crianca.id} onClick={() => escolher(c.id)}>{primeiroNome(c.nome)}</button>
          ))}
        </div>
      )}
      <PlanoDaCrianca key={crianca.id} pac={crianca} />
    </>
  );
};

const PlanoDaCrianca = ({ pac }: { pac: NpPaciente }) => {
  const { user } = useNpAuth();
  const [itens, setItens] = useState<NpConteudo[] | null>(null);
  const [feitos, setFeitos] = useState<Feito[]>([]);
  const [pontos, setPontos] = useState<NpPontos | null>(null);
  const [nutri, setNutri] = useState('');
  const [erro, setErro] = useState('');
  const nome = primeiroNome(pac.nome);

  const carregar = useCallback(async () => {
    const [{ data: libs }, { data: ms }, { data: fs }, { data: pf }] = await Promise.all([
      np.from('np_conteudo_liberacoes').select(`created_at, conteudo:np_conteudos(${CONTEUDO_CAMPOS})`).eq('paciente_id', pac.id).order('created_at', { ascending: false }),
      np.from('np_planos').select('id').eq('paciente_id', pac.id).eq('status', 'enviado'),
      np.from('np_realizacoes').select('id, conteudo_id, data, autor_id').eq('paciente_id', pac.id).order('data', { ascending: false }),
      np.rpc('np_nome_profissional', { _paciente: pac.id }),
    ]);
    const planos = ((ms ?? []) as { id: string }[]).map((m) => m.id);
    const { data: its } = planos.length
      ? await np.from('np_plano_itens').select(`conteudo:np_conteudos(${CONTEUDO_CAMPOS})`).in('plano_id', planos)
      : { data: [] };
    const mapa = new Map<string, NpConteudo>();
    for (const r of [...((libs ?? []) as { conteudo: NpConteudo | null }[]), ...((its ?? []) as { conteudo: NpConteudo | null }[])]) {
      if (r.conteudo) mapa.set(r.conteudo.id, r.conteudo);
    }
    setItens([...mapa.values()]);
    setFeitos((fs ?? []) as Feito[]);
    setNutri(typeof pf === 'string' ? primeiroNome(pf) : '');
    void carregarPontos(pac.id).then(setPontos);
  }, [pac.id]);

  useEffect(() => { void carregar(); }, [carregar]);

  const grupos = useMemo(() => ORDEM_SECOES.map((id) => ({
    id, itens: (itens ?? []).filter((c) => secaoDoTipo(c.tipo) === id),
  })).filter((g) => g.itens.length > 0), [itens]);

  const hoje = hojeISO();

  // UI otimista: marca na hora; se o banco recusar, desfaz e avisa.
  const marcar = async (c: NpConteudo) => {
    setErro('');
    const temp: Feito = { id: `tmp-${c.id}`, conteudo_id: c.id, data: hoje, autor_id: user!.id };
    setFeitos((f) => [temp, ...f]);
    setPontos((p) => (p ? { ...p, total: p.total + 5, semana: p.semana + 5, atividades: p.atividades + 1 } : p));
    const { data, error } = await np.from('np_realizacoes').insert({ paciente_id: pac.id, conteudo_id: c.id, autor_id: user!.id, data: hoje })
      .select('id, conteudo_id, data, autor_id').single();
    if (error || !data) {
      setFeitos((f) => f.filter((x) => x.id !== temp.id));
      setPontos((p) => (p ? { ...p, total: p.total - 5, semana: p.semana - 5, atividades: p.atividades - 1 } : p));
      setErro('Não foi possível marcar agora. Confira a internet e tente de novo.');
      return;
    }
    setFeitos((f) => f.map((x) => (x.id === temp.id ? (data as Feito) : x)));
  };

  const desfazer = async (feito: Feito) => {
    setErro('');
    setFeitos((f) => f.filter((x) => x.id !== feito.id));
    setPontos((p) => (p ? { ...p, total: p.total - 5, semana: p.semana - 5, atividades: p.atividades - 1 } : p));
    const { error } = await np.from('np_realizacoes').delete().eq('id', feito.id);
    if (error) { setErro('Não foi possível desfazer.'); void carregar(); }
  };

  return (
    <>
      <div className="np-titulo">
        <div>
          <NpTrilha itens={[{ rot: 'Início', para: '/app' }, { rot: 'Plano individual' }]} />
          <h1>O plano de <em>{nome}.</em></h1>
          <p className="np-sub">
            O que {nutri || 'a nutricionista'} separou para {nome}: estratégias, receitas, vídeos e a organização da mesa.
            Quando fizerem uma atividade, toque em <b>Fizemos hoje</b>.
          </p>
        </div>
      </div>

      {pontos && <NpPontosCartao p={pontos} nome={nome} />}
      {erro && <p className="np-erro" role="alert">{erro}</p>}

      {itens === null ? <p className="np-lead">Carregando…</p> : grupos.length === 0 ? (
        <article className="np-card">
          <h3>O plano ainda está sendo montado</h3>
          <p>Quando {nutri || 'a nutricionista'} enviar conteúdos para {nome}, eles aparecem aqui, separados por tipo.</p>
          <Link className="np-btn vazado" to="/app/hoje">Ver a missão da semana</Link>
        </article>
      ) : grupos.map((g) => (
        <section key={g.id} className="np-envio-grupo">
          <h2 className="np-hub-grupo">{SECOES[g.id].botao}</h2>
          <ul className="np-envio-lista">
            {g.itens.map((c) => {
              const meus = feitos.filter((f) => f.conteudo_id === c.id);
              const deHoje = meus.find((f) => f.data === hoje && f.autor_id === user?.id);
              return (
                <li key={c.id} className={`np-envio-item np-plano-item ${deHoje ? 'enviado' : ''}`}>
                  <Link to={`/app/biblioteca/${c.id}`} className="np-plano-abrir">
                    <NpFoto caminho={c.capa_path} alt="" />
                    <span className="txt">
                      <b>{c.titulo}</b>
                      <small>
                        {TIPO_ROTULO[c.tipo]}
                        {meus.length > 0 ? ` · feito ${meus.length}x, último ${dataCurta(meus[0].data)}` : ' · ainda não feito'}
                      </small>
                    </span>
                  </Link>
                  {deHoje ? (
                    <span className="np-plano-feito">
                      <span className="ok">Feito hoje</span>
                      {!deHoje.id.startsWith('tmp-') && <button type="button" className="np-acao" onClick={() => void desfazer(deHoje)}>Desfazer</button>}
                    </span>
                  ) : (
                    <button type="button" className="np-btn cheio peq" onClick={() => void marcar(c)}>Fizemos hoje</button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
};

export default NpPlano;
