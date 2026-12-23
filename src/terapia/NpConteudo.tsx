import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CONTEUDO_CAMPOS, TIPO_ROTULO, faixaEtaria, linhas, nomeDegrau, np, type NpCategoria, type NpConteudo } from './npClient';
import { NpFoto, NpLista, NpSeta, NpVideo } from './NpUi';
import { SECOES, secaoDoTipo } from './NpSecao';
import { useNpAuth } from './NpAuthContext';

type Receita = {
  ingredientes: { item: string; quantidade?: string; unidade?: string }[];
  preparo: string[];
  rendimento: string | null;
  porcao: string | null;
  alergenos: string[];
  como_apresentar: string | null;
  adaptacoes_textura: string | null;
  substituicoes: string | null;
  cuidados: string | null;
};

const NpConteudoPagina = () => {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const { ehEquipe, ehFamilia } = useNpAuth();
  const [c, setC] = useState<NpConteudo | null | undefined>(undefined);
  const [rec, setRec] = useState<Receita | null>(null);
  const [objetivos, setObjetivos] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [cats, setCats] = useState<NpCategoria[]>([]);

  const carregar = useCallback(async () => {
    const { data } = await np.from('np_conteudos').select(CONTEUDO_CAMPOS).eq('id', id).maybeSingle();
    const cont = (data as NpConteudo | null) ?? null;
    setC(cont);
    if (!cont) return;
    const [{ data: r }, { data: obs }] = await Promise.all([
      cont.tipo === 'receita' ? np.from('np_receitas').select('*').eq('conteudo_id', id).maybeSingle() : Promise.resolve({ data: null }),
      np.from('np_conteudo_objetivos').select('objetivo:np_objetivos(nome, ordem)').eq('conteudo_id', id),
    ]);
    setRec((r as Receita | null) ?? null);
    const tipoCat = SECOES[secaoDoTipo(cont.tipo)].categorias;
    if (tipoCat) {
      const { data: cs } = await np.from('np_categorias').select('id, tipo, nome, ordem').eq('tipo', tipoCat).order('ordem');
      setCats((cs ?? []) as NpCategoria[]);
    }
    setObjetivos(((obs ?? []) as { objetivo: { nome: string; ordem: number } | null }[])
      .map((o) => o.objetivo).filter(Boolean).sort((a, b) => a!.ordem - b!.ordem).map((o) => o!.nome));
  }, [id]);

  useEffect(() => { void carregar(); }, [carregar]);

  const publicar = async (v: boolean) => {
    setSalvando(true);
    await np.from('np_conteudos').update({ publicado: v }).eq('id', id);
    await carregar();
    setSalvando(false);
  };

  const mudarCategoria = async (v: string) => {
    setSalvando(true);
    await np.from('np_conteudos').update({ categoria_id: v || null }).eq('id', id);
    await carregar();
    setSalvando(false);
  };

  const voltar = c ? `/app/${secaoDoTipo(c.tipo)}` : '/app';
  if (c === undefined) return <p className="np-lead">Carregando…</p>;
  if (c === null) {
    return (
      <article className="np-card">
        <h3>Conteúdo indisponível</h3>
        <p>Ele pode ter saído da missão ou ainda não ter sido publicado.</p>
        <Link className="np-btn vazado" to={voltar}>Voltar</Link>
      </article>
    );
  }

  const adulto = linhas(c.passos_adulto);
  const crianca = linhas(c.passos_crianca);
  const dizer = linhas(c.o_que_dizer);
  const evitar = linhas(c.evitar);

  return (
    <article className="np-conteudo">
      <div className="np-trilha">
        <button type="button" className="np-voltar" onClick={() => (window.history.length > 1 ? nav(-1) : nav(voltar))}><NpSeta /> Voltar</button>
      </div>

      {ehEquipe && (
        <div className={`np-revisao ${c.publicado ? 'ok' : ''}`}>
          <span>
            {c.publicado
              ? 'Publicado: pode ser anexado às missões.'
              : c.exemplo
                ? 'Exemplo escrito pela Vouti. Leia e ajuste à sua prática antes de publicar.'
                : 'Rascunho: ainda não aparece para anexar às missões.'}
          </span>
          {c.publicado
            ? <button type="button" className="np-acao" disabled={salvando} onClick={() => void publicar(false)}>Voltar para rascunho</button>
            : <button type="button" className="np-btn cheio peq" disabled={salvando} onClick={() => void publicar(true)}>Aprovar e publicar</button>}
          {cats.length > 0 && (
            <label className="np-revisao-cat">
              <span>Seção</span>
              <select className="np-input" value={c.categoria_id ?? ''} disabled={salvando} onChange={(e) => void mudarCategoria(e.target.value)}>
                <option value="">Sem categoria</option>
                {cats.map((k) => <option key={k.id} value={k.id}>{k.nome}</option>)}
              </select>
            </label>
          )}
        </div>
      )}

      <div className="np-conteudo-cab">
        <div className="np-conteudo-texto">
          <div className="np-cartao-tags">
            <span>{TIPO_ROTULO[c.tipo]}</span>
            {c.degrau_sugerido && <span className="d">Degrau {c.degrau_sugerido} · {nomeDegrau(c.degrau_sugerido)}</span>}
            {faixaEtaria(c.faixa_min_meses, c.faixa_max_meses) && <span>{faixaEtaria(c.faixa_min_meses, c.faixa_max_meses)}</span>}
          </div>
          <h1>{c.titulo}</h1>
          {c.resumo && <p className="np-lead">{c.resumo}</p>}
        </div>
        {c.capa_path && <NpFoto caminho={c.capa_path} alt={c.titulo} className="np-conteudo-capa" />}
      </div>

      {c.tipo === 'video' && (
        c.video_path
          ? <NpVideo caminho={c.video_path} className="np-conteudo-video" />
          : (
            <div className="np-video-breve" role="note">
              <span className="play" aria-hidden="true" />
              <div><b>Vídeo em gravação</b><small>A equipe do NeuroPaladar está gravando este vídeo. Enquanto isso, siga o passo a passo abaixo.</small></div>
            </div>
          )
      )}

      {c.corpo && c.tipo !== 'video' && <p className="np-conteudo-corpo">{c.corpo}</p>}

      {(adulto.length > 0 || crianca.length > 0) && (
        <div className="np-passos2">
          {adulto.length > 0 && <section><h2>{c.tipo === 'video' ? 'O que o vídeo mostra' : c.tipo === 'mesa' ? 'Como organizar' : 'O adulto'}</h2><NpLista itens={adulto} numerada /></section>}
          {crianca.length > 0 && <section><h2>A criança</h2><NpLista itens={crianca} /></section>}
        </div>
      )}

      {rec && (
        <section className="np-receita">
          <h2>Receita</h2>
          {(rec.porcao || rec.rendimento) && (
            <div className="np-receita-numeros">
              {rec.porcao && <span><small>Porção</small><b>{rec.porcao}</b></span>}
              {rec.rendimento && <span><small>Rendimento</small><b>{rec.rendimento}</b></span>}
            </div>
          )}
          <div className="np-receita-grade">
            <div>
              <h3>Ingredientes</h3>
              <ul className="np-lista">
                {rec.ingredientes.map((i, k) => <li key={k}>{[i.quantidade, i.unidade, i.item].filter(Boolean).join(' ')}</li>)}
              </ul>
              {rec.alergenos.length > 0 && <p className="np-receita-alerg">Contém: {rec.alergenos.join(', ')}.</p>}
            </div>
            <div>
              <h3>Preparo</h3>
              <NpLista itens={rec.preparo} numerada />
            </div>
          </div>
          {(rec.como_apresentar || rec.adaptacoes_textura || rec.substituicoes) && (
            <div className="np-possib">
              <h3>Possibilidades</h3>
              {rec.como_apresentar && <p><b>Como apresentar.</b> {rec.como_apresentar}</p>}
              {rec.adaptacoes_textura && <p><b>Outras texturas.</b> {rec.adaptacoes_textura}</p>}
              {rec.substituicoes && <p><b>Trocas possíveis.</b> {rec.substituicoes}</p>}
            </div>
          )}
          {rec.cuidados && <p><b>Cuidado.</b> {rec.cuidados}</p>}
        </section>
      )}

      {(dizer.length > 0 || evitar.length > 0) && (
        <div className="np-passos2">
          {dizer.length > 0 && <section className="np-dizer"><h2>O que dizer</h2><NpLista itens={dizer} /></section>}
          {evitar.length > 0 && <section className="np-evitar"><h2>O que evitar</h2><NpLista itens={evitar} /></section>}
        </div>
      )}

      {objetivos.length > 0 && !ehFamilia && (
        <p className="np-chips" style={{ marginTop: 28 }}>{objetivos.map((o) => <span key={o} className="np-chip">{o}</span>)}</p>
      )}
    </article>
  );
};

export default NpConteudoPagina;
