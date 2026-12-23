import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import {
  CONTEUDO_CAMPOS, DEGRAUS, SITUACAO_ROTULO, TIPO_ROTULO, copiarTexto, dataCurta, hojeISO, humorRotulo, idade, nomeDegrau,
  np, npContas, primeiroNome, type NpAlimento, type NpConteudo, type NpMissao, type NpPaciente, type NpRegistro, type NpSituacao,
} from './npClient';
import { NpDegrausBarra, NpFoto, NpTrilha, NpVideo } from './NpUi';
import { useNpAuth } from './NpAuthContext';

type Vinculo = { user_id: string; parentesco: string | null; nome?: string; email?: string | null };
type Convite = { token_hash: string; created_at: string; expira_em: string };

const somaDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

const NpPaciente = () => {
  const { id = '' } = useParams();
  const { ehProfissional } = useNpAuth();
  const [pac, setPac] = useState<NpPaciente | null | undefined>(undefined);
  const [alimentos, setAlimentos] = useState<NpAlimento[]>([]);
  const [missao, setMissao] = useState<NpMissao | null>(null);
  const [itens, setItens] = useState<NpConteudo[]>([]);
  const [registros, setRegistros] = useState<NpRegistro[]>([]);
  const [familia, setFamilia] = useState<Vinculo[]>([]);
  const [convites, setConvites] = useState<Convite[]>([]);
  const [autores, setAutores] = useState<Record<string, string>>({});

  const carregar = useCallback(async () => {
    const { data: p } = await np.from('np_pacientes').select('*').eq('id', id).maybeSingle();
    setPac((p as NpPaciente | null) ?? null);
    if (!p) return;
    const [{ data: als }, { data: ms }, { data: regs }, { data: vs }, { data: cvs }] = await Promise.all([
      np.from('np_alimentos').select('*').eq('paciente_id', id).order('nome'),
      np.from('np_planos').select('*').eq('paciente_id', id).eq('status', 'enviado').order('enviado_em', { ascending: false }).limit(1),
      np.from('np_registros').select('*').eq('paciente_id', id).order('data', { ascending: false }).order('created_at', { ascending: false }).limit(60),
      np.from('np_vinculos').select('user_id, parentesco').eq('paciente_id', id),
      np.from('np_convites').select('token_hash, created_at, expira_em').eq('paciente_id', id).is('usado_em', null).is('revogado_em', null)
        .gt('expira_em', new Date().toISOString()).order('created_at', { ascending: false }),
    ]);
    setAlimentos((als ?? []) as NpAlimento[]);
    const m = ((ms ?? []) as NpMissao[])[0] ?? null;
    setMissao(m);
    setRegistros((regs ?? []) as NpRegistro[]);
    setConvites((cvs ?? []) as Convite[]);
    const vinc = (vs ?? []) as Vinculo[];
    const ids = [...new Set([...vinc.map((v) => v.user_id), ...((regs ?? []) as NpRegistro[]).map((r) => r.autor_id)])];
    const { data: perfis } = ids.length ? await np.from('np_perfis').select('user_id, nome, email').in('user_id', ids) : { data: [] };
    const mapa: Record<string, { nome: string; email: string | null }> = {};
    for (const x of (perfis ?? []) as { user_id: string; nome: string; email: string | null }[]) mapa[x.user_id] = x;
    setFamilia(vinc.map((v) => ({ ...v, nome: mapa[v.user_id]?.nome, email: mapa[v.user_id]?.email })));
    setAutores(Object.fromEntries(Object.entries(mapa).map(([k, v]) => [k, v.nome])));
    if (m) {
      const { data: its } = await np.from('np_plano_itens').select(`ordem, conteudo:np_conteudos(${CONTEUDO_CAMPOS})`).eq('plano_id', m.id).order('ordem');
      setItens(((its ?? []) as { conteudo: NpConteudo | null }[]).map((i) => i.conteudo).filter(Boolean) as NpConteudo[]);
    } else setItens([]);
  }, [id]);

  useEffect(() => { void carregar(); }, [carregar]);

  if (!ehProfissional) return <Navigate to="/app" replace />;
  if (pac === undefined) return <p className="np-lead">Carregando…</p>;
  if (pac === null) {
    return (
      <article className="np-card">
        <h3>Criança não encontrada</h3>
        <p>Ela pode ter sido removida ou estar com outra nutricionista.</p>
        <Link className="np-btn vazado" to="/app/pacientes">Voltar para pacientes</Link>
      </article>
    );
  }

  const alimentoMissao = missao?.alimento_id ? alimentos.find((a) => a.id === missao.alimento_id) ?? null : null;

  return (
    <>
      <div className="np-titulo">
        <div>
          <NpTrilha itens={[{ rot: 'Pacientes', para: '/app/pacientes' }]} />
          <h1>{pac.nome}{pac.nascimento && <em> · {idade(pac.nascimento)}</em>}</h1>
          <p className="np-sub">
            {pac.alergias.length ? `Alergias: ${pac.alergias.join(', ')}` : 'Sem alergias informadas'}
            {pac.observacoes ? ` · ${pac.observacoes}` : ''}
          </p>
        </div>
      </div>

      <div className="np-ficha">
        <div className="np-ficha-principal">
          <Missao
            pac={pac} alimentos={alimentos} missao={missao} alimentoMissao={alimentoMissao} itens={itens} recarregar={carregar}
          />
          <Alimentos pacienteId={pac.id} alimentos={alimentos} recarregar={carregar} />
          <section className="np-bloco">
            <div className="np-bloco-cab"><h2>Linha do tempo</h2><span className="np-chip">{registros.length} registros</span></div>
            {registros.length === 0 ? (
              <p className="np-vazio">Os registros da família aparecem aqui, do mais recente para o mais antigo.</p>
            ) : (
              <ol className="np-tempo">
                {registros.map((r) => (
                  <li key={r.id}>
                    <span className="quando">{dataCurta(r.data)}</span>
                    <div className="o-que">
                      <b>{r.alimento ?? 'Registro'}{r.degrau ? `: ${nomeDegrau(r.degrau)}` : ''}</b>
                      <span>
                        {[humorRotulo(r.humor), autores[r.autor_id] ? `por ${primeiroNome(autores[r.autor_id])}` : ''].filter(Boolean).join(' · ')}
                      </span>
                      {r.comentario && <p>{r.comentario}</p>}
                    </div>
                    {r.degrau ? <NpDegrausBarra atual={r.degrau} /> : <span />}
                    {r.foto_path && <NpFoto caminho={r.foto_path} alt={`Foto do registro de ${dataCurta(r.data)}`} className="np-tempo-foto" />}
                    {r.video_path && <NpVideo caminho={r.video_path} className="np-tempo-foto np-tempo-video" />}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
        <aside className="np-ficha-lado">
          <Familia pac={pac} familia={familia} convites={convites} recarregar={carregar} />
        </aside>
      </div>
    </>
  );
};

// ------------------------------------------------------------------ missão da semana
const Missao = ({ pac, alimentos, missao, alimentoMissao, itens, recarregar }: {
  pac: NpPaciente; alimentos: NpAlimento[]; missao: NpMissao | null; alimentoMissao: NpAlimento | null; itens: NpConteudo[];
  recarregar: () => Promise<void>;
}) => {
  const { user } = useNpAuth();
  const [editando, setEditando] = useState(false);
  const [biblioteca, setBiblioteca] = useState<NpConteudo[] | null>(null);
  const [rascunhos, setRascunhos] = useState(0);
  const [f, setF] = useState({ alimentoId: '', novoAlimento: '', meta: 2, orientacao: '', fala: '', dias: 7, conteudos: [] as string[] });
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  const abrir = async () => {
    setErro('');
    setF({
      alimentoId: missao?.alimento_id ?? alimentos.find((a) => a.situacao !== 'seguro')?.id ?? '',
      novoAlimento: '',
      meta: Math.min(7, Math.max(1, (alimentoMissao?.degrau ?? 0) + 1)),
      orientacao: missao?.orientacao ?? '',
      fala: missao?.o_que_dizer ?? '',
      dias: 7,
      conteudos: itens.map((c) => c.id),
    });
    setEditando(true);
    if (!biblioteca) {
      const { data } = await np.from('np_conteudos').select(CONTEUDO_CAMPOS).order('titulo');
      const todos = (data ?? []) as NpConteudo[];
      setBiblioteca(todos.filter((c) => c.publicado));
      setRascunhos(todos.filter((c) => !c.publicado).length);
    }
  };

  const ordenados = useMemo(() => {
    if (!biblioteca) return [];
    const dist = (c: NpConteudo) => (c.degrau_sugerido == null ? 3 : Math.abs(c.degrau_sugerido - f.meta));
    return [...biblioteca].sort((a, b) => dist(a) - dist(b));
  }, [biblioteca, f.meta]);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    const novo = f.novoAlimento.trim();
    if (!f.alimentoId && !novo) { setErro('Escolha o alimento da missão ou escreva um novo.'); return; }
    setEnviando(true);
    try {
      let alimentoId = f.alimentoId;
      let alimentoNome = alimentos.find((a) => a.id === alimentoId)?.nome ?? '';
      if (novo) {
        const existente = alimentos.find((a) => a.nome.trim().toLowerCase() === novo.toLowerCase());
        if (existente) { alimentoId = existente.id; alimentoNome = existente.nome; }
        else {
          const { data, error } = await np.from('np_alimentos').insert({ paciente_id: pac.id, nome: novo, situacao: 'aquecimento' }).select('id, nome').single();
          if (error || !data) throw new Error('Não foi possível cadastrar o alimento.');
          alimentoId = (data as { id: string }).id;
          alimentoNome = (data as { nome: string }).nome;
        }
      }
      const inicio = hojeISO();
      const { data: plano, error } = await np.from('np_planos').insert({
        paciente_id: pac.id,
        profissional_id: pac.profissional_id ?? user!.id,
        titulo: `${alimentoNome} · meta: ${nomeDegrau(f.meta)}`.slice(0, 160),
        alimento_id: alimentoId,
        degrau_meta: f.meta,
        orientacao: f.orientacao.trim() || null,
        o_que_dizer: f.fala.trim() || null,
        inicio,
        fim: somaDias(inicio, f.dias),
        status: 'enviado',
        enviado_em: new Date().toISOString(),
      }).select('id').single();
      if (error || !plano) throw new Error('Não foi possível salvar a missão.');
      const planoId = (plano as { id: string }).id;
      if (f.conteudos.length) {
        const { error: e2 } = await np.from('np_plano_itens').insert(f.conteudos.map((c, i) => ({ plano_id: planoId, conteudo_id: c, ordem: i })));
        if (e2) throw new Error('A missão foi salva, mas os conteúdos não foram anexados. Tente editar de novo.');
      }
      // a missão anterior sai do "Hoje" da família (os registros dela continuam na linha do tempo)
      if (missao) await np.from('np_planos').update({ status: 'arquivado' }).eq('id', missao.id);
      setEditando(false);
      await recarregar();
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  const encerrar = async () => {
    if (!missao) return;
    await np.from('np_planos').update({ status: 'arquivado' }).eq('id', missao.id);
    await recarregar();
  };

  const alternar = (cid: string) =>
    setF((x) => ({ ...x, conteudos: x.conteudos.includes(cid) ? x.conteudos.filter((c) => c !== cid) : [...x.conteudos, cid] }));

  return (
    <section className="np-bloco">
      <div className="np-bloco-cab">
        <h2>Missão da semana</h2>
        {!editando && (
          <div className="np-bloco-acoes">
            {missao && <button type="button" className="np-acao" onClick={encerrar}>Encerrar</button>}
            <button type="button" className="np-btn cheio peq" onClick={() => void abrir()}>{missao ? 'Nova missão' : 'Montar missão'}</button>
          </div>
        )}
      </div>

      {!editando && (missao ? (
        <article className="np-missao">
          <div className="np-missao-topo">
            <div>
              <span className="np-chip ok">Enviada {dataCurta(missao.enviado_em)}{missao.fim ? ` · até ${dataCurta(missao.fim)}` : ''}</span>
              <h3>{alimentoMissao?.nome ?? missao.titulo}</h3>
              <p>Meta: <b>{nomeDegrau(missao.degrau_meta)}</b>. {alimentoMissao ? `Até agora: ${alimentoMissao.degrau ? nomeDegrau(alimentoMissao.degrau) : 'nenhum degrau'}.` : ''}</p>
            </div>
            {alimentoMissao && <NpDegrausBarra atual={alimentoMissao.degrau} meta={missao.degrau_meta} grande />}
          </div>
          {missao.orientacao && <p className="np-missao-texto">{missao.orientacao}</p>}
          {missao.o_que_dizer && <p className="np-missao-fala">{missao.o_que_dizer}</p>}
          {itens.length > 0 && (
            <ul className="np-mini-lista">
              {itens.map((c) => <li key={c.id}><Link to={`/app/biblioteca/${c.id}`}>{c.titulo}</Link> <small>{TIPO_ROTULO[c.tipo]}</small></li>)}
            </ul>
          )}
        </article>
      ) : (
        <p className="np-vazio">Sem missão enviada. Monte a primeira: escolha um alimento, o degrau-meta e os conteúdos que a família vai usar em casa.</p>
      ))}

      {editando && (
        <form className="np-form np-missao-form" onSubmit={enviar}>
          <div className="np-form-grade">
            <label className="np-campo" htmlFor="np-ms-alim"><span>Alimento da missão</span>
              <select id="np-ms-alim" className="np-select" value={f.alimentoId} onChange={(e) => setF((x) => ({ ...x, alimentoId: e.target.value, novoAlimento: '' }))}>
                <option value="">{alimentos.length ? 'Escolha ou escreva um novo abaixo' : 'Escreva o alimento abaixo'}</option>
                {alimentos.filter((a) => a.situacao !== 'seguro').map((a) => (
                  <option key={a.id} value={a.id}>{a.nome} ({SITUACAO_ROTULO[a.situacao].toLowerCase()}{a.degrau ? `, ${nomeDegrau(a.degrau).toLowerCase()}` : ''})</option>
                ))}
              </select>
            </label>
            <label className="np-campo" htmlFor="np-ms-novo"><span>Ou um alimento novo</span>
              <input id="np-ms-novo" className="np-input" value={f.novoAlimento} maxLength={80} placeholder="Ex.: cenoura em palito"
                onChange={(e) => setF((x) => ({ ...x, novoAlimento: e.target.value, alimentoId: e.target.value ? '' : x.alimentoId }))} />
            </label>
          </div>

          <fieldset className="np-campo np-fieldset">
            <legend>Degrau-meta</legend>
            <div className="np-degrau-escolha" role="radiogroup" aria-label="Degrau-meta">
              {DEGRAUS.map((d) => (
                <button key={d.n} type="button" role="radio" aria-checked={f.meta === d.n} className="np-deg" onClick={() => setF((x) => ({ ...x, meta: d.n }))}>
                  <b>{d.n}</b>{d.nome}
                </button>
              ))}
            </div>
          </fieldset>

          <label className="np-campo" htmlFor="np-ms-ori"><span>Como fazer em casa</span>
            <textarea id="np-ms-ori" className="np-input np-textarea" rows={3} maxLength={4000} value={f.orientacao}
              onChange={(e) => setF((x) => ({ ...x, orientacao: e.target.value }))}
              placeholder={`Ex.: Ofereça 2 palitos no cantinho do prato no jantar, todos os dias. ${primeiroNome(pac.nome)} pode só olhar.`} />
          </label>
          <label className="np-campo" htmlFor="np-ms-fala"><span>O que dizer à mesa</span>
            <textarea id="np-ms-fala" className="np-input np-textarea" rows={2} maxLength={1500} value={f.fala}
              onChange={(e) => setF((x) => ({ ...x, fala: e.target.value }))} placeholder='Ex.: "Ela é laranja e faz crec. Você pode só olhar."' />
          </label>
          <label className="np-campo np-campo-curto" htmlFor="np-ms-dias"><span>Duração</span>
            <select id="np-ms-dias" className="np-select" value={f.dias} onChange={(e) => setF((x) => ({ ...x, dias: Number(e.target.value) }))}>
              {[7, 10, 14, 21].map((d) => <option key={d} value={d}>{d} dias</option>)}
            </select>
          </label>

          <fieldset className="np-campo np-fieldset">
            <legend>Conteúdos para a família</legend>
            {biblioteca === null ? <p className="np-vazio">Carregando a biblioteca…</p> : ordenados.length === 0 ? (
              <p className="np-vazio">
                Nenhum conteúdo publicado ainda.{rascunhos > 0 && <> Há {rascunhos} na <Link to="/app/biblioteca">Biblioteca</Link> esperando revisão.</>}
              </p>
            ) : (
              <>
                <div className="np-escolhe-conteudo">
                  {ordenados.map((c) => (
                    <label key={c.id} className="np-escolha">
                      <input type="checkbox" checked={f.conteudos.includes(c.id)} onChange={() => alternar(c.id)} />
                      <NpFoto caminho={c.capa_path} alt="" />
                      <span><b>{c.titulo}</b><small>{TIPO_ROTULO[c.tipo]}{c.degrau_sugerido ? ` · ${nomeDegrau(c.degrau_sugerido)}` : ''}</small></span>
                    </label>
                  ))}
                </div>
                {rascunhos > 0 && <p className="np-dica-esq">Só aparecem conteúdos publicados. {rascunhos} aguardam revisão na <Link to="/app/biblioteca">Biblioteca</Link>.</p>}
              </>
            )}
          </fieldset>

          {erro && <p className="np-erro" role="alert">{erro}</p>}
          <div className="np-bloco-acoes">
            <button type="button" className="np-btn vazado" onClick={() => setEditando(false)}>Cancelar</button>
            <button type="submit" className="np-btn cheio" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar para a família'}</button>
          </div>
          {missao && <p className="np-dica-esq">A missão atual será encerrada. Os registros dela continuam na linha do tempo.</p>}
        </form>
      )}
    </section>
  );
};

// ------------------------------------------------------------------ alimentos
const Alimentos = ({ pacienteId, alimentos, recarregar }: { pacienteId: string; alimentos: NpAlimento[]; recarregar: () => Promise<void> }) => {
  const [nome, setNome] = useState('');
  const [sit, setSit] = useState<NpSituacao>('seguro');
  const [erro, setErro] = useState('');

  const adicionar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    const n = nome.trim();
    if (!n) return;
    if (alimentos.some((a) => a.nome.trim().toLowerCase() === n.toLowerCase())) { setErro('Esse alimento já está na lista.'); return; }
    const { error } = await np.from('np_alimentos').insert({ paciente_id: pacienteId, nome: n, situacao: sit, degrau: sit === 'seguro' ? 7 : 0 });
    if (error) { setErro('Não foi possível adicionar.'); return; }
    setNome('');
    await recarregar();
  };

  const mudar = async (a: NpAlimento, s: NpSituacao) => {
    await np.from('np_alimentos').update({ situacao: s, ...(s === 'seguro' ? { degrau: 7, seguro_em: new Date().toISOString() } : {}) }).eq('id', a.id);
    await recarregar();
  };
  const remover = async (a: NpAlimento) => {
    await np.from('np_alimentos').delete().eq('id', a.id);
    await recarregar();
  };

  const grupos: NpSituacao[] = ['seguro', 'aquecimento', 'recusa'];
  return (
    <section className="np-bloco">
      <div className="np-bloco-cab"><h2>Alimentos</h2></div>
      <form className="np-alim-novo" onSubmit={adicionar}>
        <label className="np-sr" htmlFor="np-al-nome">Alimento</label>
        <input id="np-al-nome" className="np-input" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: arroz branco" maxLength={80} />
        <label className="np-sr" htmlFor="np-al-sit">Situação</label>
        <select id="np-al-sit" className="np-select" value={sit} onChange={(e) => setSit(e.target.value as NpSituacao)}>
          {grupos.map((g) => <option key={g} value={g}>{SITUACAO_ROTULO[g]}</option>)}
        </select>
        <button className="np-btn cheio peq" type="submit">Adicionar</button>
      </form>
      {erro && <p className="np-erro" role="alert">{erro}</p>}
      <div className="np-alim-grupos">
        {grupos.map((g) => {
          const lista = alimentos.filter((a) => a.situacao === g);
          return (
            <div key={g} className={`np-alim-grupo ${g}`}>
              <h3>{SITUACAO_ROTULO[g]} <small>{lista.length}</small></h3>
              {lista.length === 0 ? <p className="np-vazio">Nenhum.</p> : (
                <ul>
                  {lista.map((a) => (
                    <li key={a.id}>
                      <span className="nome">{a.nome}</span>
                      {g === 'aquecimento' && <NpDegrausBarra atual={a.degrau} />}
                      <select aria-label={`Mudar situação de ${a.nome}`} className="np-mini-select" value={a.situacao} onChange={(e) => void mudar(a, e.target.value as NpSituacao)}>
                        {grupos.map((x) => <option key={x} value={x}>{SITUACAO_ROTULO[x]}</option>)}
                      </select>
                      <button type="button" className="np-x" aria-label={`Remover ${a.nome}`} onClick={() => void remover(a)}>×</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      <p className="np-dica-esq">O alimento da missão sobe de degrau sozinho com os registros da família. Depois de chegar a Comer 3 vezes, ele passa para Seguro.</p>
    </section>
  );
};

// ------------------------------------------------------------------ família e convite
const Familia = ({ pac, familia, convites, recarregar }: { pac: NpPaciente; familia: Vinculo[]; convites: Convite[]; recarregar: () => Promise<void> }) => {
  const { perfil } = useNpAuth();
  const [link, setLink] = useState('');
  const [nomeSug, setNomeSug] = useState('');
  const [erro, setErro] = useState('');
  const [gerando, setGerando] = useState(false);
  const [copiado, setCopiado] = useState('');

  const mensagem = link
    ? `Olá${nomeSug ? `, ${primeiroNome(nomeSug)}` : ''}! Este é o seu convite para acompanhar o plano alimentar de ${primeiroNome(pac.nome)} no NeuroPaladar:\n${link}\nO link vale por 14 dias. Qualquer dúvida, me chame.\n${perfil ? primeiroNome(perfil.nome) : ''}`
    : '';

  const gerar = async () => {
    setErro('');
    setGerando(true);
    try {
      const r = await npContas<{ link: string }>({ action: 'convite_criar', paciente_id: pac.id, nome_sugerido: nomeSug.trim() });
      setLink(r.link);
      await recarregar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setGerando(false);
    }
  };

  const copiar = async (t: string, qual: string) => {
    if (await copiarTexto(t)) { setCopiado(qual); setTimeout(() => setCopiado(''), 2000); }
  };

  const revogar = async (c: Convite) => {
    await np.from('np_convites').update({ revogado_em: new Date().toISOString() }).eq('token_hash', c.token_hash);
    await recarregar();
  };

  const desligar = async (v: Vinculo) => {
    await np.from('np_vinculos').delete().eq('paciente_id', pac.id).eq('user_id', v.user_id);
    await recarregar();
  };

  return (
    <section className="np-bloco np-lado-card">
      <h2>Família</h2>
      {familia.length === 0 ? <p className="np-vazio">Ninguém da família entrou ainda.</p> : (
        <ul className="np-familia">
          {familia.map((v) => (
            <li key={v.user_id}>
              <span><b>{v.nome ?? 'Responsável'}</b><small>{[v.parentesco, v.email].filter(Boolean).join(' · ')}</small></span>
              <button type="button" className="np-acao perigo" onClick={() => void desligar(v)}>Desligar</button>
            </li>
          ))}
        </ul>
      )}

      <div className="np-convite-box">
        <h3>Convidar alguém da família</h3>
        {!link ? (
          <>
            <label className="np-campo" htmlFor="np-cv-sug"><span>Nome de quem vai receber (opcional)</span>
              <input id="np-cv-sug" className="np-input" value={nomeSug} onChange={(e) => setNomeSug(e.target.value)} maxLength={120} placeholder="Ex.: Ana" />
            </label>
            {erro && <p className="np-erro" role="alert">{erro}</p>}
            <button type="button" className="np-btn cheio bloco" onClick={() => void gerar()} disabled={gerando}>{gerando ? 'Gerando…' : 'Gerar link de convite'}</button>
          </>
        ) : (
          <>
            <p className="np-dica-esq">Copie e mande pelo WhatsApp. Por segurança, o link completo só aparece agora.</p>
            <pre className="np-msg">{mensagem}</pre>
            <div className="np-bloco-acoes">
              <button type="button" className="np-btn cheio peq" onClick={() => void copiar(mensagem, 'msg')}>{copiado === 'msg' ? 'Copiado' : 'Copiar mensagem'}</button>
              <button type="button" className="np-btn vazado peq" onClick={() => void copiar(link, 'link')}>{copiado === 'link' ? 'Copiado' : 'Copiar só o link'}</button>
            </div>
            <button type="button" className="np-acao" onClick={() => { setLink(''); setNomeSug(''); }}>Gerar outro</button>
          </>
        )}
      </div>

      {convites.length > 0 && (
        <div className="np-convites-abertos">
          <h3>Convites em aberto</h3>
          <ul>
            {convites.map((c) => (
              <li key={c.token_hash}>
                <span>Gerado {dataCurta(c.created_at)} · vale até {dataCurta(c.expira_em)}</span>
                <button type="button" className="np-acao perigo" onClick={() => void revogar(c)}>Cancelar</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};

export default NpPaciente;
