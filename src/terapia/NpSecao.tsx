// Seções da biblioteca (botões da tela inicial) e a própria tela inicial em botões.
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { CONTEUDO_CAMPOS, carregarPontos, np, primeiroNome, type NpCategoria, type NpConteudo, type NpPontos, type NpTipoConteudo } from './npClient';
import { NpConteudoCartao, NpIcone, NpPontosCartao, NpTrilha, type NpIconeNome } from './NpUi';
import { alertasDoPainel, carregarPainel } from './NpPacientes';
import { useNpAuth } from './NpAuthContext';
import { contarNaoLidas, contarTarefasAtrasadas } from '@/crm/crmClient';

export type NpSecaoId = 'estrategias' | 'receitas' | 'videos' | 'mesa';

type Secao = {
  botao: string;          // texto do botão na tela inicial
  desc: string;
  eyebrow: string;
  titulo: string;
  enfase: string;
  curto: string;          // nome curto para a trilha
  tipos: NpTipoConteudo[];
  categorias?: NpTipoConteudo;
  icone: NpIconeNome;
  cor: string;
  item: [string, string]; // singular / plural
};

export const SECOES: Record<NpSecaoId, Secao> = {
  estrategias: {
    botao: 'Biblioteca de estratégias alimentares',
    desc: 'Passo a passo para aproximar a criança do alimento, sem pressão.',
    eyebrow: 'Biblioteca', titulo: 'Estratégias', enfase: 'alimentares', curto: 'Estratégias',
    tipos: ['estrategia', 'atividade'], icone: 'livro', cor: 'c1', item: ['estratégia', 'estratégias'],
  },
  receitas: {
    botao: 'Biblioteca de receitas terapêuticas e nutricionais',
    desc: 'Por refeição, com foto, ingredientes, porção, rendimento e variações.',
    eyebrow: 'Biblioteca', titulo: 'Receitas terapêuticas', enfase: 'e nutricionais', curto: 'Receitas',
    tipos: ['receita'], categorias: 'receita', icone: 'receita', cor: 'c2', item: ['receita', 'receitas'],
  },
  videos: {
    botao: 'Vídeos demonstrativos',
    desc: 'Aprenda na prática: fortificação, apresentação, interação e rotinas.',
    eyebrow: 'Vídeos demonstrativos', titulo: 'Aprenda', enfase: 'na prática', curto: 'Vídeos',
    tipos: ['video'], categorias: 'video', icone: 'video', cor: 'c3', item: ['vídeo', 'vídeos'],
  },
  mesa: {
    botao: 'Organização e disposição à mesa',
    desc: 'Posição da criança, utensílios, prato e ambiente da refeição.',
    eyebrow: 'Módulo', titulo: 'Organização e disposição', enfase: 'à mesa', curto: 'Mesa',
    tipos: ['mesa'], categorias: 'mesa', icone: 'mesa', cor: 'c4', item: ['guia', 'guias'],
  },
};
export const ORDEM_SECOES: NpSecaoId[] = ['estrategias', 'receitas', 'videos', 'mesa'];

/** Em qual seção um conteúdo aparece (para o envio e para a trilha). */
export const secaoDoTipo = (t: NpTipoConteudo): NpSecaoId =>
  ORDEM_SECOES.find((s) => SECOES[s].tipos.includes(t)) ?? 'estrategias';

const contar = (n: number, [um, varios]: [string, string]) => (n === 0 ? 'Em breve' : `${n} ${n === 1 ? um : varios}`);

// ------------------------------------------------------------------ tela inicial
type Botao = { para: string; icone: NpIconeNome; titulo: string; desc: string; cor: string; selo?: string; destaque?: boolean };

const BotaoHub = ({ b }: { b: Botao }) => (
  <Link to={b.para} className={`np-hub-btn ${b.cor} ${b.destaque ? 'destaque' : ''}`}>
    <span className="np-hub-ico"><NpIcone nome={b.icone} /></span>
    <span className="np-hub-txt">
      <b>{b.titulo}</b>
      <small>{b.desc}</small>
    </span>
    {b.selo && <span className="np-hub-selo">{b.selo}</span>}
  </Link>
);

export const NpHub = () => {
  const { perfil, user, ehAdmin, ehEquipe, ehProfissional, ehFamilia } = useNpAuth();
  const [avisos, setAvisos] = useState(0);
  const [revisar, setRevisar] = useState(0);
  const [missao, setMissao] = useState<string | null>(null);
  const [pontos, setPontos] = useState<{ nome: string; p: NpPontos }[]>([]);
  const [atrasadas, setAtrasadas] = useState(0);
  const [naoLidas, setNaoLidas] = useState(0);

  useEffect(() => {
    if (ehProfissional) void carregarPainel().then((l) => setAvisos(alertasDoPainel(l).length));
    if (ehProfissional && user) void contarTarefasAtrasadas(user.id).then(setAtrasadas);
    if (ehProfissional) void contarNaoLidas().then(setNaoLidas);
    if (ehEquipe) {
      void np.from('np_conteudos').select('id', { count: 'exact', head: true }).eq('publicado', false)
        .then(({ count }: { count: number | null }) => setRevisar(count ?? 0));
    }
    if (ehFamilia) {
      void np.from('np_planos').select('alimento:np_alimentos(nome)').eq('status', 'enviado')
        .then(({ data }: { data: { alimento: { nome: string } | null }[] | null }) => {
          const nomes = (data ?? []).map((d) => d.alimento?.nome).filter(Boolean) as string[];
          setMissao(nomes.length ? nomes.join(', ') : '');
        });
      if (user) {
        void np.from('np_vinculos').select('paciente:np_pacientes(id, nome, ativo)').eq('user_id', user.id)
          .then(async ({ data }: { data: { paciente: { id: string; nome: string; ativo: boolean } | null }[] | null }) => {
            const cs = (data ?? []).map((d) => d.paciente).filter((c) => c?.ativo) as { id: string; nome: string }[];
            const ps = await Promise.all(cs.map(async (c) => ({ nome: primeiroNome(c.nome), p: await carregarPontos(c.id) })));
            setPontos(ps.filter((x) => x.p) as { nome: string; p: NpPontos }[]);
          });
      }
    }
  }, [ehProfissional, ehEquipe, ehFamilia, user]);

  const bibliotecas: Botao[] = ORDEM_SECOES.map((id) => ({
    para: `/app/${id}`, icone: SECOES[id].icone, titulo: SECOES[id].botao, desc: SECOES[id].desc, cor: SECOES[id].cor,
  }));

  const atendimento: Botao[] = [];
  if (ehProfissional) {
    atendimento.push({
      para: '/app/pacientes', icone: 'planejamento', titulo: 'Planejamento individualizado', cor: 'c5',
      desc: 'Crianças, alimentos, missão da semana e o que a família registrou.',
      selo: avisos ? `${avisos} ${avisos === 1 ? 'aviso' : 'avisos'}` : undefined,
    });
    atendimento.push({
      para: '/app/envio', icone: 'envio', titulo: 'Envio de conteúdos', cor: 'c5',
      desc: 'Escolha a criança e mande estratégias, receitas e vídeos para a família.',
    });
  }
  if (ehEquipe) {
    atendimento.push({
      para: '/app/biblioteca', icone: 'gerenciar', titulo: 'Gerenciamento de conteúdo', cor: 'c5',
      desc: 'Revisar, publicar e organizar o que entra nas bibliotecas.',
      selo: revisar ? `${revisar} p/ revisar` : undefined,
    });
  }
  if (ehAdmin) {
    atendimento.push({
      para: '/app/profissionais', icone: 'pessoas', titulo: 'Profissionais', cor: 'c5',
      desc: 'Contas das nutricionistas e da equipe.',
    });
  }

  const crmBotoes: Botao[] = ehProfissional ? [
    { para: '/app/crm', icone: 'funil', titulo: 'Funil de atendimento', cor: 'c5', desc: 'Quem entrou em contato e em que etapa está, do primeiro oi ao acompanhamento.' },
    {
      para: '/app/crm/conversas', icone: 'conversa', titulo: 'Conversas', cor: 'c5', desc: 'WhatsApp da clínica dentro do CRM, ligado à ficha de cada família.',
      selo: naoLidas ? `${naoLidas} ${naoLidas === 1 ? 'nova' : 'novas'}` : undefined,
    },
    { para: '/app/crm/contatos', icone: 'pessoas', titulo: 'Contatos', cor: 'c5', desc: 'Todas as famílias que procuraram a clínica, com busca e planilha.' },
    {
      para: '/app/crm/tarefas', icone: 'tarefas', titulo: 'Tarefas', cor: 'c5', desc: 'Retornos, confirmações e o que ficou combinado com cada família.',
      selo: atrasadas ? `${atrasadas} ${atrasadas === 1 ? 'atrasada' : 'atrasadas'}` : undefined,
    },
    ...(ehAdmin ? [{ para: '/app/crm/config', icone: 'gerenciar' as NpIconeNome, titulo: 'Configurações do CRM', cor: 'c5', desc: 'Etapas do funil e de onde vêm os contatos.' }] : []),
  ] : [];

  const hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <>
      <div className="np-titulo np-hub-titulo">
        <div>
          <p className="np-eyebrow">{hoje}</p>
          <h1>{ehFamilia ? 'Oi' : 'Olá'}, <em>{primeiroNome(perfil?.nome ?? '')}.</em></h1>
          <p className="np-sub">O que você quer ver agora?</p>
        </div>
      </div>

      {ehFamilia && pontos.length > 0 && (
        <div className="np-hub-pontos">
          {pontos.map((x) => <NpPontosCartao key={x.nome} p={x.p} nome={x.nome} compacto />)}
        </div>
      )}

      {ehFamilia && (
        <div className="np-hub np-hub-familia">
          <BotaoHub b={{
            para: '/app/hoje', icone: 'missao', titulo: 'Missão da semana', cor: 'c0', destaque: true,
            desc: missao ? `Hoje é dia de ${missao.toLowerCase()}. Toque para registrar como foi.` : 'Veja a missão que a nutricionista mandou e registre como foi.',
          }} />
          <BotaoHub b={{
            para: '/app/plano', icone: 'plano', titulo: 'Plano individual', cor: 'c0b', destaque: true,
            desc: 'Tudo o que a nutricionista separou para vocês. Marque o que fizeram e ganhe pontos.',
          }} />
        </div>
      )}

      {atendimento.length > 0 && <h2 className="np-hub-grupo">Bibliotecas</h2>}
      <div className="np-hub">
        {bibliotecas.map((b) => <BotaoHub key={b.para} b={b} />)}
      </div>

      {crmBotoes.length > 0 && (
        <>
          <h2 className="np-hub-grupo">CRM</h2>
          <div className="np-hub">
            {crmBotoes.map((b) => <BotaoHub key={b.para} b={b} />)}
          </div>
        </>
      )}

      {atendimento.length > 0 && (
        <>
          <h2 className="np-hub-grupo">Atendimento e gestão</h2>
          <div className="np-hub">
            {atendimento.map((b) => <BotaoHub key={b.para} b={b} />)}
          </div>
        </>
      )}
    </>
  );
};

// ------------------------------------------------------------------ página de uma seção
export const NpSecaoPagina = ({ secao }: { secao: NpSecaoId }) => {
  const s = SECOES[secao];
  const { cat } = useParams();
  const { ehEquipe, ehFamilia } = useNpAuth();
  const [cats, setCats] = useState<NpCategoria[] | null>(s.categorias ? null : []);
  const [lista, setLista] = useState<NpConteudo[] | null>(null);
  const [objs, setObjs] = useState<Record<string, string[]>>({});
  const [objetivo, setObjetivo] = useState('');

  useEffect(() => {
    if (s.categorias || !lista?.length) return;
    void np.from('np_conteudo_objetivos').select('conteudo_id, objetivo:np_objetivos(nome, ordem)').in('conteudo_id', lista.map((c) => c.id))
      .then(({ data }: { data: { conteudo_id: string; objetivo: { nome: string; ordem: number } | null }[] | null }) => {
        const m: Record<string, string[]> = {};
        for (const r of data ?? []) if (r.objetivo) (m[r.conteudo_id] ??= []).push(r.objetivo.nome);
        setObjs(m);
      });
  }, [lista, s.categorias]);

  useEffect(() => {
    setLista(null);
    void np.from('np_conteudos').select(CONTEUDO_CAMPOS).in('tipo', s.tipos).order('titulo')
      .then(({ data }: { data: NpConteudo[] | null }) => setLista(data ?? []));
    if (s.categorias) {
      void np.from('np_categorias').select('id, tipo, nome, ordem').eq('tipo', s.categorias).order('ordem')
        .then(({ data }: { data: NpCategoria[] | null }) => setCats(data ?? []));
    }
  }, [secao, s.tipos, s.categorias]);

  // a equipe vê também os rascunhos (com o selo), para conferir como vai ficar
  const visiveis = useMemo(() => (lista ?? []).filter((c) => c.publicado || ehEquipe), [lista, ehEquipe]);
  const semCategoria = useMemo(() => {
    const ids = new Set((cats ?? []).map((c) => c.id));
    return visiveis.filter((c) => !c.categoria_id || !ids.has(c.categoria_id));
  }, [visiveis, cats]);

  const carregando = lista === null || cats === null;
  const vazioTexto = ehFamilia
    ? 'A nutricionista ainda não enviou nada desta parte para vocês. Quando enviar, aparece aqui.'
    : ehEquipe
      ? 'Ainda não há conteúdo aqui. O cadastro de conteúdos novos chega na próxima fase.'
      : 'Ainda não há conteúdo publicado aqui.';

  const cartoes = (itens: NpConteudo[]) => itens.length === 0
    ? <article className="np-card"><h3>Nada por aqui ainda</h3><p>{vazioTexto}</p></article>
    : <div className="np-cartoes">{itens.map((c) => <NpConteudoCartao key={c.id} c={c} para={`/app/biblioteca/${c.id}`} mostrarStatus={ehEquipe} />)}</div>;

  // dentro de uma categoria
  if (cat) {
    if (carregando) return <p className="np-lead">Carregando…</p>;
    const categoria = (cats ?? []).find((c) => c.id === cat);
    if (cat !== 'outros' && !categoria) return <Navigate to={`/app/${secao}`} replace />;
    const itens = cat === 'outros' ? semCategoria : visiveis.filter((c) => c.categoria_id === cat);
    return (
      <>
        <div className="np-titulo">
          <div>
            <NpTrilha itens={[{ rot: 'Início', para: '/app' }, { rot: s.curto, para: `/app/${secao}` }]} />
            <h1>{categoria ? categoria.nome : <em>Outros</em>}</h1>
            <p className="np-sub">{contar(itens.length, s.item)}</p>
          </div>
        </div>
        {cartoes(itens)}
      </>
    );
  }

  return (
    <>
      <div className="np-titulo">
        <div>
          <NpTrilha itens={[{ rot: 'Início', para: '/app' }, { rot: s.eyebrow }]} />
          <h1>{s.titulo} <em>{s.enfase}</em></h1>
          <p className="np-sub">{s.desc}</p>
        </div>
      </div>

      {!s.categorias && Object.keys(objs).length > 0 && (
        <div className="np-filtros">
          <div className="np-segmento np-objetivos" role="tablist" aria-label="Objetivo terapêutico">
            <button type="button" role="tab" aria-selected={!objetivo} onClick={() => setObjetivo('')}>Todos os objetivos</button>
            {[...new Set(visiveis.flatMap((c) => objs[c.id] ?? []))].sort().map((o) => (
              <button key={o} type="button" role="tab" aria-selected={objetivo === o} onClick={() => setObjetivo(o)}>{o}</button>
            ))}
          </div>
        </div>
      )}

      {carregando ? <p className="np-lead">Carregando…</p> : s.categorias ? (
        <div className="np-cats">
          {(cats ?? []).map((c) => {
            const n = visiveis.filter((x) => x.categoria_id === c.id).length;
            return (
              <Link key={c.id} to={`/app/${secao}/${c.id}`} className={`np-cat ${s.cor} ${n ? '' : 'vazia'}`}>
                <b>{c.nome}</b>
                <small>{contar(n, s.item)}</small>
              </Link>
            );
          })}
          {semCategoria.length > 0 && (
            <Link to={`/app/${secao}/outros`} className={`np-cat ${s.cor}`}>
              <b>Outros</b>
              <small>{contar(semCategoria.length, s.item)}</small>
            </Link>
          )}
        </div>
      ) : cartoes(objetivo ? visiveis.filter((c) => (objs[c.id] ?? []).includes(objetivo)) : visiveis)}
    </>
  );
};

export const NpEstrategias = () => <NpSecaoPagina secao="estrategias" />;
export const NpReceitas = () => <NpSecaoPagina secao="receitas" />;
export const NpVideos = () => <NpSecaoPagina secao="videos" />;
export const NpMesa = () => <NpSecaoPagina secao="mesa" />;

export default NpHub;
