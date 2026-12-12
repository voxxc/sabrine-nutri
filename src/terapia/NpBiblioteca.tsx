import { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { CONTEUDO_CAMPOS, TIPO_ROTULO, np, type NpConteudo, type NpTipoConteudo } from './npClient';
import { NpConteudoCartao, NpTrilha } from './NpUi';
import { useNpAuth } from './NpAuthContext';

type Filtro = 'todos' | 'revisar' | 'publicados';

const NpBiblioteca = () => {
  const { ehEquipe, ehProfissional } = useNpAuth();
  const [lista, setLista] = useState<NpConteudo[] | null>(null);
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [tipo, setTipo] = useState<NpTipoConteudo | ''>('');

  useEffect(() => {
    void np.from('np_conteudos').select(CONTEUDO_CAMPOS).order('publicado').order('titulo')
      .then(({ data }: { data: NpConteudo[] | null }) => setLista(data ?? []));
  }, []);

  const visiveis = useMemo(() => (lista ?? []).filter((c) =>
    (filtro === 'todos' || (filtro === 'revisar' ? !c.publicado : c.publicado)) && (!tipo || c.tipo === tipo)), [lista, filtro, tipo]);

  if (!ehEquipe && !ehProfissional) return <Navigate to="/app" replace />;

  const revisar = (lista ?? []).filter((c) => !c.publicado).length;
  const tipos = [...new Set((lista ?? []).map((c) => c.tipo))];

  return (
    <>
      <div className="np-titulo">
        <div>
          <NpTrilha itens={[{ rot: 'Início', para: '/app' }, { rot: 'Gerenciamento de conteúdo' }]} />
          <h1>Gerenciamento <em>de conteúdo.</em></h1>
          <p className="np-sub">Tudo o que existe nas bibliotecas, publicado ou não. Só o publicado aparece para as nutricionistas e pode ser enviado às famílias.</p>
        </div>
      </div>

      {ehEquipe && revisar > 0 && (
        <div className="np-aviso">
          <b>{revisar} {revisar === 1 ? 'conteúdo aguarda' : 'conteúdos aguardam'} revisão.</b>{' '}
          Os marcados como exemplo foram escritos pela Vouti para a biblioteca não começar vazia. Abra, leia e publique só o que estiver de acordo com a sua prática.
        </div>
      )}

      <div className="np-filtros">
        {ehEquipe && (
          <div className="np-segmento" role="tablist" aria-label="Situação">
            {([['todos', 'Todos'], ['revisar', `Aguardando revisão${revisar ? ` (${revisar})` : ''}`], ['publicados', 'Publicados']] as [Filtro, string][]).map(([v, r]) => (
              <button key={v} type="button" role="tab" aria-selected={filtro === v} onClick={() => setFiltro(v)}>{r}</button>
            ))}
          </div>
        )}
        {tipos.length > 1 && (
          <div className="np-segmento" role="tablist" aria-label="Tipo">
            <button type="button" role="tab" aria-selected={!tipo} onClick={() => setTipo('')}>Todos os tipos</button>
            {tipos.map((t) => <button key={t} type="button" role="tab" aria-selected={tipo === t} onClick={() => setTipo(t)}>{TIPO_ROTULO[t]}</button>)}
          </div>
        )}
      </div>

      {lista === null ? <p className="np-lead">Carregando…</p> : visiveis.length === 0 ? (
        <article className="np-card"><h3>Nada por aqui</h3><p>{ehEquipe ? 'Nenhum conteúdo com esse filtro.' : 'Ainda não há conteúdos publicados.'}</p></article>
      ) : (
        <div className="np-cartoes">
          {visiveis.map((c) => <NpConteudoCartao key={c.id} c={c} para={`/app/biblioteca/${c.id}`} mostrarStatus={ehEquipe} />)}
        </div>
      )}
      <p className="np-dica-esq" style={{ marginTop: 28 }}>O cadastro de conteúdos novos, com vídeo, chega na próxima fase.</p>
    </>
  );
};

export default NpBiblioteca;
