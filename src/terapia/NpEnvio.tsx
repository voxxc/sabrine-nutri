// Envio de conteúdos: a nutricionista escolhe a criança e libera conteúdos publicados para a família.
// Usa np_conteudo_liberacoes (a família passa a ver o conteúdo na seção correspondente).
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { CONTEUDO_CAMPOS, TIPO_ROTULO, np, primeiroNome, type NpConteudo } from './npClient';
import { NpFoto, NpTrilha } from './NpUi';
import { ORDEM_SECOES, SECOES, secaoDoTipo } from './NpSecao';
import { useNpAuth } from './NpAuthContext';

type Pac = { id: string; nome: string };
const CHAVE = 'np_envio_crianca';

const NpEnvio = () => {
  const { ehProfissional } = useNpAuth();
  const [pacs, setPacs] = useState<Pac[] | null>(null);
  const [pac, setPac] = useState<string>(() => { try { return localStorage.getItem(CHAVE) ?? ''; } catch { return ''; } });
  const [conts, setConts] = useState<NpConteudo[] | null>(null);
  const [enviados, setEnviados] = useState<Set<string>>(new Set());
  const [feitos, setFeitos] = useState<Record<string, number>>({});
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    void np.from('np_pacientes').select('id, nome').eq('ativo', true).order('nome')
      .then(({ data }: { data: Pac[] | null }) => setPacs(data ?? []));
    void np.from('np_conteudos').select(CONTEUDO_CAMPOS).eq('publicado', true).order('titulo')
      .then(({ data }: { data: NpConteudo[] | null }) => setConts(data ?? []));
  }, []);

  // criança escolhida: a lembrada neste aparelho, senão a primeira
  const atual = pacs?.find((p) => p.id === pac) ?? pacs?.[0] ?? null;

  useEffect(() => {
    if (!atual) return;
    try { localStorage.setItem(CHAVE, atual.id); } catch { /* só nesta visita */ }
    void np.from('np_conteudo_liberacoes').select('conteudo_id').eq('paciente_id', atual.id)
      .then(({ data }: { data: { conteudo_id: string }[] | null }) => setEnviados(new Set((data ?? []).map((d) => d.conteudo_id))));
    void np.from('np_realizacoes').select('conteudo_id').eq('paciente_id', atual.id)
      .then(({ data }: { data: { conteudo_id: string }[] | null }) => {
        const m: Record<string, number> = {};
        for (const r of data ?? []) m[r.conteudo_id] = (m[r.conteudo_id] ?? 0) + 1;
        setFeitos(m);
      });
  }, [atual?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const grupos = useMemo(() => ORDEM_SECOES.map((id) => ({
    id, itens: (conts ?? []).filter((c) => secaoDoTipo(c.tipo) === id),
  })).filter((g) => g.itens.length > 0), [conts]);

  if (!ehProfissional) return <Navigate to="/app" replace />;

  const alternar = async (c: NpConteudo) => {
    if (!atual) return;
    setOcupado(c.id);
    setErro('');
    const ja = enviados.has(c.id);
    const { error } = ja
      ? await np.from('np_conteudo_liberacoes').delete().eq('paciente_id', atual.id).eq('conteudo_id', c.id)
      : await np.from('np_conteudo_liberacoes').insert({ paciente_id: atual.id, conteudo_id: c.id });
    setOcupado(null);
    if (error) { setErro('Não foi possível salvar. Tente de novo.'); return; }
    setEnviados((s) => {
      const n = new Set(s);
      if (ja) n.delete(c.id); else n.add(c.id);
      return n;
    });
  };

  return (
    <>
      <div className="np-titulo">
        <div>
          <NpTrilha itens={[{ rot: 'Início', para: '/app' }, { rot: 'Envio de conteúdos' }]} />
          <h1>O que a família <em>vai receber.</em></h1>
          <p className="np-sub">Escolha a criança e toque em Enviar. O conteúdo entra no <b>Plano individual</b> da família e na seção certa da biblioteca dela; quando fizerem, aparece aqui quantas vezes.</p>
        </div>
      </div>

      {pacs === null || conts === null ? <p className="np-lead">Carregando…</p> : pacs.length === 0 ? (
        <article className="np-card">
          <h3>Nenhuma criança cadastrada</h3>
          <p>Cadastre a criança no Planejamento individualizado antes de enviar conteúdos.</p>
          <Link className="np-btn cheio" to="/app/pacientes">Abrir o planejamento</Link>
        </article>
      ) : (
        <>
          <div className="np-filtros">
            <div className="np-segmento" role="tablist" aria-label="Criança">
              {pacs.map((p) => (
                <button key={p.id} type="button" role="tab" aria-selected={atual?.id === p.id} onClick={() => setPac(p.id)}>{p.nome}</button>
              ))}
            </div>
          </div>

          {erro && <p className="np-erro" role="alert">{erro}</p>}

          {grupos.length === 0 ? (
            <article className="np-card">
              <h3>Nenhum conteúdo publicado ainda</h3>
              <p>Só dá para enviar o que já foi aprovado. Abra o Gerenciamento de conteúdo, leia e publique.</p>
              <Link className="np-btn cheio" to="/app/biblioteca">Gerenciamento de conteúdo</Link>
            </article>
          ) : grupos.map((g) => (
            <section key={g.id} className="np-envio-grupo">
              <h2 className="np-hub-grupo">{SECOES[g.id].botao}</h2>
              <ul className="np-envio-lista">
                {g.itens.map((c) => {
                  const ok = enviados.has(c.id);
                  return (
                    <li key={c.id} className={`np-envio-item ${ok ? 'enviado' : ''}`}>
                      <NpFoto caminho={c.capa_path} alt="" />
                      <span className="txt">
                        <Link to={`/app/biblioteca/${c.id}`}><b>{c.titulo}</b></Link>
                        <small>
                          {TIPO_ROTULO[c.tipo]}{ok && atual ? ` · ${primeiroNome(atual.nome)} já recebeu` : ''}
                          {feitos[c.id] ? ` · família fez ${feitos[c.id]}x` : ''}
                        </small>
                      </span>
                      <button
                        type="button"
                        className={ok ? 'np-acao' : 'np-btn cheio peq'}
                        disabled={ocupado === c.id}
                        onClick={() => void alternar(c)}
                        aria-label={ok ? `Desfazer envio de ${c.titulo}` : `Enviar ${c.titulo}`}
                      >
                        {ok ? 'Desfazer' : 'Enviar'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </>
      )}
    </>
  );
};

export default NpEnvio;
