import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CONTEUDO_CAMPOS, DEGRAUS, HUMORES, SITUACAO_ROTULO, carregarPontos, dataCurta, dataLonga, hojeISO, humorRotulo, idade, linhas, nomeDegrau, np,
  primeiroNome, reduzirFoto, tipoDoVideo, type NpAlimento, type NpConteudo, type NpHumor, type NpMissao, type NpPaciente, type NpPontos,
  type NpRegistro,
} from './npClient';
import { NpConteudoCartao, NpDegrausBarra, NpLista, NpMidiaCampo, NpPontosCartao, NpRegistroDetalhe, NpTrilha } from './NpUi';
import { useNpAuth } from './NpAuthContext';

type Crianca = { parentesco: string | null; paciente: NpPaciente | null };
const CHAVE_CRIANCA = 'np_crianca';

const ontemISO = () => {
  const d = new Date(Date.now() - 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const NpHoje = () => {
  const { perfil, user } = useNpAuth();
  const [criancas, setCriancas] = useState<Crianca[] | null>(null);
  const [sel, setSel] = useState<string>(() => { try { return localStorage.getItem(CHAVE_CRIANCA) ?? ''; } catch { return ''; } });

  useEffect(() => {
    if (!user) return;
    void np.from('np_vinculos')
      .select('parentesco, paciente:np_pacientes(*)')
      .eq('user_id', user.id)
      .then(({ data }: { data: Crianca[] | null }) => {
        const cs = (data ?? []).filter((c) => c.paciente?.ativo);
        setCriancas(cs);
        setSel((s) => (cs.some((c) => c.paciente!.id === s) ? s : cs[0]?.paciente!.id ?? ''));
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
        <div className="np-titulo"><div><NpTrilha itens={[{ rot: 'Início', para: '/app' }, { rot: 'Missão da semana' }]} /><h1>Olá, <em>{primeiroNome(perfil?.nome ?? '')}.</em></h1></div></div>
        <article className="np-card">
          <h3>Nenhuma criança ligada a esta conta</h3>
          <p>Quando a nutricionista mandar o convite, abra o link estando conectada(o) a esta conta para ligar a criança aqui.</p>
        </article>
      </>
    );
  }

  const crianca = criancas.find((c) => c.paciente!.id === sel)?.paciente ?? criancas[0].paciente!;
  return (
    <>
      {criancas.length > 1 && (
        <div className="np-filhos" role="tablist" aria-label="Qual criança">
          <span className="rot">Criança:</span>
          {criancas.map((c) => (
            <button key={c.paciente!.id} type="button" role="tab" aria-selected={c.paciente!.id === crianca.id} onClick={() => escolher(c.paciente!.id)}>
              {primeiroNome(c.paciente!.nome)}
            </button>
          ))}
        </div>
      )}
      <DiaDaCrianca key={crianca.id} pac={crianca} varias={criancas.length > 1} />
    </>
  );
};

const DiaDaCrianca = ({ pac, varias }: { pac: NpPaciente; varias: boolean }) => {
  const { perfil } = useNpAuth();
  const [missao, setMissao] = useState<NpMissao | null | undefined>(undefined);
  const [alimentos, setAlimentos] = useState<NpAlimento[]>([]);
  const [conteudos, setConteudos] = useState<NpConteudo[]>([]);
  const [registros, setRegistros] = useState<NpRegistro[]>([]);
  const [nutri, setNutri] = useState('');
  const [pontos, setPontos] = useState<NpPontos | null>(null);
  const [aberto, setAberto] = useState<NpRegistro | null>(null);
  const registrarRef = useRef<HTMLDivElement>(null);

  const carregar = useCallback(async () => {
    const [{ data: ms }, { data: als }, { data: regs }, { data: pf }] = await Promise.all([
      np.from('np_planos').select('*').eq('paciente_id', pac.id).eq('status', 'enviado').order('enviado_em', { ascending: false }).limit(1),
      np.from('np_alimentos').select('*').eq('paciente_id', pac.id).order('nome'),
      np.from('np_registros').select('*').eq('paciente_id', pac.id).order('data', { ascending: false }).order('created_at', { ascending: false }).limit(8),
      np.rpc('np_nome_profissional', { _paciente: pac.id }),
    ]);
    const m = ((ms ?? []) as NpMissao[])[0] ?? null;
    setMissao(m);
    setAlimentos((als ?? []) as NpAlimento[]);
    setRegistros((regs ?? []) as NpRegistro[]);
    setNutri(typeof pf === 'string' ? pf : '');
    void carregarPontos(pac.id).then(setPontos);
    if (m) {
      const { data: its } = await np.from('np_plano_itens').select(`ordem, conteudo:np_conteudos(${CONTEUDO_CAMPOS})`).eq('plano_id', m.id).order('ordem');
      setConteudos(((its ?? []) as { conteudo: NpConteudo | null }[]).map((i) => i.conteudo).filter(Boolean) as NpConteudo[]);
    } else setConteudos([]);
  }, [pac.id]);

  useEffect(() => { void carregar(); }, [carregar]);

  const alimento = missao?.alimento_id ? alimentos.find((a) => a.id === missao.alimento_id) ?? null : null;
  const nomeNutri = nutri ? primeiroNome(nutri) : 'a nutricionista';
  const seguros = alimentos.filter((a) => a.situacao === 'seguro');
  const aquecendo = alimentos.filter((a) => a.situacao === 'aquecimento');

  return (
    <>
      <div className="np-titulo">
        <div>
          <NpTrilha itens={[{ rot: 'Início', para: '/app' }, { rot: dataLonga(hojeISO()) }]} />
          <h1>
            Oi, {primeiroNome(perfil?.nome ?? '')}.{' '}
            {alimento ? <em>Hoje é dia de {alimento.nome.toLowerCase()}.</em> : <em>Este é o espaço de {primeiroNome(pac.nome)}.</em>}
          </h1>
        </div>
      </div>

      {pontos && <NpPontosCartao p={pontos} nome={primeiroNome(pac.nome)} compacto />}

      {missao === undefined ? <p className="np-lead">Carregando…</p> : !missao ? (
        <article className="np-card">
          <span className="np-chip">{primeiroNome(pac.nome)}{pac.nascimento ? ` · ${idade(pac.nascimento)}` : ''}</span>
          <h3>A primeira missão está a caminho</h3>
          <p>Assim que {nomeNutri} enviar a missão da semana, ela aparece aqui com o passo a passo para fazer em casa.</p>
        </article>
      ) : (
        <div className="np-hoje">
          <article className="np-missao-familia">
            <span className="np-missao-eyebrow">Missão de {primeiroNome(pac.nome)}{missao.fim ? ` · até ${dataCurta(missao.fim)}` : ''}</span>
            <h2>{alimento?.nome ?? missao.titulo}</h2>
            <p>
              Meta de {nomeNutri}: chegar a <b>{nomeDegrau(missao.degrau_meta)}</b>.
              {alimento && alimento.degrau > 0 && <> Até agora: {nomeDegrau(alimento.degrau)}.</>}
            </p>
            <NpDegrausBarra atual={alimento?.degrau ?? 0} meta={missao.degrau_meta} grande />
            {missao.orientacao && <div className="np-missao-bloco"><b>Como fazer</b><NpLista itens={linhas(missao.orientacao)} /></div>}
            {missao.o_que_dizer && <div className="np-missao-bloco fala"><b>O que dizer</b><NpLista itens={linhas(missao.o_que_dizer)} /></div>}
            <button type="button" className="np-btn claro" onClick={() => registrarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
              Registrar agora
            </button>
          </article>

          <div ref={registrarRef} className="np-registrar-wrap">
            <Registrar pac={pac} missao={missao} alimento={alimento} nomeNutri={nomeNutri} varias={varias} aoSalvar={carregar} />
          </div>

          {conteudos.length > 0 && (
            <section className="np-bloco np-hoje-conteudos">
              <div className="np-bloco-cab"><h2>Para esta semana</h2></div>
              <div className="np-cartoes">
                {conteudos.map((c) => <NpConteudoCartao key={c.id} c={c} para={`/app/biblioteca/${c.id}`} />)}
              </div>
            </section>
          )}
        </div>
      )}

      <div className="np-duas np-hoje-rodape">
        <section className="np-bloco">
          <div className="np-bloco-cab"><h2>O prato de {primeiroNome(pac.nome)}</h2></div>
          {alimentos.length === 0 ? <p className="np-vazio">{nomeNutri} vai registrar aqui os alimentos que {primeiroNome(pac.nome)} já aceita e os que estão chegando.</p> : (
            <div className="np-prato-lista">
              <div><h3>{SITUACAO_ROTULO.seguro} <small>{seguros.length}</small></h3>
                <p className="np-chips">{seguros.length ? seguros.map((a) => <span key={a.id} className="np-chip ok">{a.nome}</span>) : '—'}</p>
              </div>
              <div><h3>{SITUACAO_ROTULO.aquecimento} <small>{aquecendo.length}</small></h3>
                {aquecendo.length ? (
                  <ul className="np-aquecendo">
                    {aquecendo.map((a) => <li key={a.id}><span>{a.nome}</span><NpDegrausBarra atual={a.degrau} /></li>)}
                  </ul>
                ) : <p>—</p>}
              </div>
            </div>
          )}
        </section>
        <section className="np-bloco">
          <div className="np-bloco-cab"><h2>Últimos registros</h2></div>
          {registros.length === 0 ? <p className="np-vazio">Os registros aparecem aqui. Cada degrau conta, inclusive só olhar.</p> : (
            <ol className="np-tempo curto">
              {registros.map((r) => (
                <li key={r.id}>
                  <button type="button" className="np-tempo-abrir" onClick={() => setAberto(r)} aria-label={`Ver o registro de ${dataCurta(r.data)}`}>
                    <span className="quando">{dataCurta(r.data)}</span>
                    <span className="o-que">
                      <b>{r.alimento ?? 'Registro'}{r.degrau ? `: ${nomeDegrau(r.degrau)}` : ''}</b>
                      <span>{[humorRotulo(r.humor), r.comentario ? 'com observação' : ''].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="np-tempo-midias">
                      {r.foto_path && <span className="np-mini-tag">Foto</span>}
                      {r.video_path && <span className="np-mini-tag">Vídeo</span>}
                      <span className="ver" aria-hidden="true">Ver ›</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
      {aberto && <NpRegistroDetalhe r={aberto} aoFechar={() => setAberto(null)} />}
    </>
  );
};

// ------------------------------------------------------------------ registrar em um toque
const Registrar = ({ pac, missao, alimento, nomeNutri, varias, aoSalvar }: {
  pac: NpPaciente; missao: NpMissao; alimento: NpAlimento | null; nomeNutri: string; varias: boolean; aoSalvar: () => Promise<void>;
}) => {
  const { user } = useNpAuth();
  const [degrau, setDegrau] = useState<number | null>(null);
  const [humor, setHumor] = useState<NpHumor | null>(null);
  const [quando, setQuando] = useState<'hoje' | 'ontem'>('hoje');
  const [comentario, setComentario] = useState('');
  const [foto, setFoto] = useState<File | null>(null);
  const [video, setVideo] = useState<File | null>(null);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState('');
  const [salvo, setSalvo] = useState<{ texto: string; pts: number } | null>(null);
  const nome = primeiroNome(pac.nome);

  const salvar = async () => {
    setErro('');
    if (!degrau) { setErro(`Toque em até onde ${nome} chegou.`); return; }
    try {
      let foto_path: string | null = null;
      let video_path: string | null = null;
      if (foto) {
        setSalvando('Enviando a foto…');
        const blob = await reduzirFoto(foto);
        const caminho = `registros/${pac.id}/${crypto.randomUUID()}.jpg`;
        const { error } = await np.storage.from('np-midia').upload(caminho, blob, { contentType: 'image/jpeg' });
        if (error) throw new Error('Não foi possível enviar a foto. Tente de novo ou apague a foto.');
        foto_path = caminho;
      }
      if (video) {
        const t = tipoDoVideo(video);
        if (!t) throw new Error('Esse formato de vídeo não é aceito.');
        setSalvando('Enviando o vídeo… pode levar até um minuto.');
        const caminho = `registros/${pac.id}/${crypto.randomUUID()}.${t.ext}`;
        const { error } = await np.storage.from('np-midia').upload(caminho, video, { contentType: t.tipo });
        if (error) throw new Error('Não foi possível enviar o vídeo. Confira a internet ou grave um trecho mais curto.');
        video_path = caminho;
      }
      setSalvando('Salvando…');
      const { error } = await np.from('np_registros').insert({
        paciente_id: pac.id,
        plano_id: missao.id,
        autor_id: user!.id,
        data: quando === 'hoje' ? hojeISO() : ontemISO(),
        degrau,
        alimento: alimento?.nome ?? null,
        humor,
        comentario: comentario.trim() || null,
        foto_path,
        video_path,
      });
      if (error) throw new Error('Não foi possível salvar. Confira a internet e tente de novo.');
      const meta = missao.degrau_meta ?? 99;
      const bateuMeta = degrau >= meta && (alimento?.degrau ?? 0) < meta;
      const pts = 10 + (foto_path || video_path ? 5 : 0) + (bateuMeta ? 30 : 0);
      setSalvo({
        texto: degrau >= meta
          ? `${nome} chegou a ${nomeDegrau(degrau)}. É a meta da missão! ${nomeNutri} vai ver no painel.`
          : `${nome} chegou a ${nomeDegrau(degrau)}. Cada degrau conta.`,
        pts,
      });
      setDegrau(null); setHumor(null); setComentario(''); setFoto(null); setVideo(null); setQuando('hoje');
      await aoSalvar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setSalvando('');
    }
  };

  return (
    <section className="np-registrar" aria-labelledby="np-reg-tit">
      <div className="np-registrar-cab">
        <h2 id="np-reg-tit">Registrar</h2>
        {varias && <span className="np-chip">Registro de {nome}</span>}
      </div>
      {salvo && (
        <div className="np-salvo" role="status">
          <span className="np-salvo-pts">+{salvo.pts} pontos</span>
          <b>Registrado.</b> {salvo.texto}
          <button type="button" className="np-acao" onClick={() => setSalvo(null)}>Registrar outro</button>
        </div>
      )}
      {!salvo && (
        <>
          <p className="np-registrar-pergunta">Quando foi?</p>
          <div className="np-quando" role="radiogroup" aria-label="Quando foi">
            <button type="button" role="radio" aria-checked={quando === 'hoje'} onClick={() => setQuando('hoje')}>Hoje</button>
            <button type="button" role="radio" aria-checked={quando === 'ontem'} onClick={() => setQuando('ontem')}>Ontem</button>
          </div>
          <p className="np-registrar-pergunta">Até onde {nome} chegou{alimento ? <> com <b>{alimento.nome.toLowerCase()}</b></> : ''}?</p>
          <div className="np-degrau-escolha" role="radiogroup" aria-label="Degrau alcançado">
            {DEGRAUS.map((d) => (
              <button key={d.n} type="button" role="radio" aria-checked={degrau === d.n} className={`np-deg ${d.n === missao.degrau_meta ? 'meta' : ''}`}
                onClick={() => setDegrau(d.n)} title={d.desc}>
                <b>{d.n}</b><span>{d.nome}</span>
              </button>
            ))}
          </div>
          <p className="np-registrar-pergunta">Como {nome} estava?</p>
          <div className="np-humores" role="radiogroup" aria-label="Como estava">
            {HUMORES.map((h) => (
              <button key={h.v} type="button" role="radio" aria-checked={humor === h.v} onClick={() => setHumor(humor === h.v ? null : h.v)}>{h.rot}</button>
            ))}
          </div>
          <p className="np-registrar-pergunta">Foto ou vídeo <small>(opcional, +5 pontos)</small></p>
          <NpMidiaCampo foto={foto} video={video} aoFoto={setFoto} aoVideo={setVideo} aoErro={setErro} />
          <p className="np-dica-esq">Fica guardado só para você e {nomeNutri}. Prefira mostrar o prato e as mãos, sem o rosto da criança.</p>
          <label className="np-campo" htmlFor="np-reg-obs"><span>Observação (opcional)</span>
            <textarea id="np-reg-obs" className="np-input np-textarea" rows={2} maxLength={2000} value={comentario} onChange={(e) => setComentario(e.target.value)}
              placeholder="Ex.: pegou o palito e cheirou duas vezes" />
          </label>
          {erro && <p className="np-erro" role="alert">{erro}</p>}
          <button type="button" className="np-btn caramelo bloco" onClick={() => void salvar()} disabled={!!salvando}>{salvando || 'Salvar registro'}</button>
        </>
      )}
    </section>
  );
};

export default NpHoje;
