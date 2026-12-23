import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  DEGRAUS, PONTOS_REGRAS, TIPO_ROTULO, VIDEO_MAX_MB, dataLonga, humorRotulo, megas, nivelDe, nomeDegrau, tipoDoVideo, urlsAssinadas,
  type NpConteudo, type NpPontos, type NpRegistro,
} from './npClient';

/** Barra dos 7 degraus: feitos em sálvia, a meta em damasco. */
export const NpDegrausBarra = ({ atual, meta, grande = false }: { atual: number; meta?: number | null; grande?: boolean }) => (
  <span
    className={`np-degraus ${grande ? 'grande' : ''}`}
    role="img"
    aria-label={`Chegou a ${atual ? nomeDegrau(atual) : 'nenhum degrau ainda'}${meta ? `; meta: ${nomeDegrau(meta)}` : ''}`}
  >
    {DEGRAUS.map((d) => (
      <i key={d.n} className={d.n <= atual ? 'ok' : d.n === meta ? 'alvo' : ''} />
    ))}
  </span>
);

/** Imagem do bucket privado (link assinado). Sem caminho, mostra um fundo de areia com o ponto. */
export const NpFoto = ({ caminho, alt, className = '' }: { caminho: string | null | undefined; alt: string; className?: string }) => {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    if (!caminho) { setUrl(null); return; }
    void urlsAssinadas([caminho]).then((m) => { if (vivo) setUrl(m[caminho] ?? null); });
    return () => { vivo = false; };
  }, [caminho]);
  if (!caminho || !url) {
    return <span className={`np-foto vazia ${className}`} aria-hidden={!alt}><span className="np-pto" /></span>;
  }
  return <img className={`np-foto ${className}`} src={url} alt={alt} loading="lazy" />;
};

/** Cartão de conteúdo da biblioteca (lista da equipe, missão da família). */
export const NpConteudoCartao = ({ c, para, mostrarStatus = false }: { c: NpConteudo; para: string; mostrarStatus?: boolean }) => (
  <Link className="np-cartao" to={para}>
    <NpFoto caminho={c.capa_path} alt="" />
    <span className="np-cartao-corpo">
      <span className="np-cartao-tags">
        <span>{TIPO_ROTULO[c.tipo]}</span>
        {c.degrau_sugerido && <span className="d">Degrau {c.degrau_sugerido} · {nomeDegrau(c.degrau_sugerido)}</span>}
        {mostrarStatus && (c.publicado
          ? <span className="ok">{c.exemplo ? 'Exemplo · publicado' : 'Publicado'}</span>
          : <span className="rasc">{c.exemplo ? 'Exemplo · revisar' : 'Rascunho'}</span>)}
      </span>
      <b>{c.titulo}</b>
      {c.resumo && <small>{c.resumo}</small>}
    </span>
  </Link>
);

/** Lista a partir de texto com um item por linha. */
export const NpLista = ({ itens, numerada = false }: { itens: string[]; numerada?: boolean }) =>
  numerada ? (
    <ol className="np-lista">{itens.map((t, i) => <li key={i}>{t}</li>)}</ol>
  ) : (
    <ul className="np-lista">{itens.map((t, i) => <li key={i}>{t}</li>)}</ul>
  );

// ------------------------------------------------------------------ ícones de traço (botões da tela inicial)
export type NpIconeNome = 'livro' | 'receita' | 'video' | 'mesa' | 'planejamento' | 'envio' | 'gerenciar' | 'pessoas' | 'missao' | 'plano' | 'camera' | 'filmar' | 'galeria' | 'lixo' | 'fechar' | 'estrela' | 'funil' | 'tarefas' | 'conversa';
const TRACOS: Record<NpIconeNome, JSX.Element> = {
  livro: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" /><path d="M4 20.5V5.5" /><path d="M8.5 7.5h7M8.5 11h5" /></>,
  receita: <><path d="M3 11.5h18a9 9 0 0 1-18 0z" /><path d="M8 8c0-1.6 1.2-2 1.2-3.6M12 8c0-1.6 1.2-2 1.2-3.6M16 8c0-1.6 1.2-2 1.2-3.6" /></>,
  video: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M10 9.2l5 2.8-5 2.8z" /></>,
  mesa: <><circle cx="12" cy="12" r="5" /><path d="M3 4v5.5A1.5 1.5 0 0 0 4.5 11v9M6 4v5" /><path d="M21 4c-2 1.2-2.2 4-2.2 7H21v9" /></>,
  planejamento: <><rect x="5" y="4" width="14" height="17" rx="2.5" /><path d="M9 4V2.8h6V4M9 10h6M9 14h6M9 18h3" /></>,
  envio: <><path d="M21.5 2.5L10.8 13.2" /><path d="M21.5 2.5l-6.8 19-3.9-8.3-8.3-3.9z" /></>,
  gerenciar: <><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" /><circle cx="15" cy="6" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="17" cy="18" r="2" /></>,
  pessoas: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c1.8.8 3 2.6 3.5 5.2" /></>,
  missao: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.4" /></>,
  plano: <><rect x="4" y="3.5" width="16" height="17" rx="2.5" /><path d="M8 8.5l1.5 1.5L12 7.5M8 14l1.5 1.5L12 13M14.5 9h2.5M14.5 14.5h2.5" /></>,
  camera: <><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.8l1.5-2h4.4l1.5 2h1.8A2.5 2.5 0 0 1 20 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5z" /><circle cx="12" cy="12.8" r="3.6" /></>,
  filmar: <><rect x="3" y="6.5" width="13" height="11" rx="2.5" /><path d="M16 10.5l5-3v9l-5-3z" /></>,
  galeria: <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><circle cx="9" cy="9.5" r="1.8" /><path d="M20.5 15.5l-5-5-8.5 9" /></>,
  lixo: <><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" /><path d="M10 11v5.5M14 11v5.5" /></>,
  fechar: <><path d="M6 6l12 12M18 6L6 18" /></>,
  conversa: <><path d="M4 19.5l1.4-4.1A8 8 0 1 1 8.6 18.6z" /><path d="M8.5 11h7M8.5 14h4.5" /></>,
  funil: <><path d="M3.5 4.5h17l-6.5 8v6l-4 2v-8z" /></>,
  tarefas: <><path d="M9 6h11M9 12h11M9 18h11" /><path d="M3.5 6l1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17" /></>,
  estrela: <><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z" /></>,
};
export const NpIcone = ({ nome }: { nome: NpIconeNome }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {TRACOS[nome]}
  </svg>
);

export const NpSeta = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>;

/** Volta para a tela de cima: botão com seta ("← Voltar para o início") e, ao lado, onde a pessoa está. */
export const NpTrilha = ({ itens }: { itens: { rot: string; para?: string }[] }) => {
  const pai = [...itens].reverse().find((i) => i.para);
  const aqui = itens.filter((i) => !i.para);
  return (
    <div className="np-trilha">
      {pai && <Link className="np-voltar" to={pai.para!}>
        <NpSeta />
        {pai.rot === 'Início' ? 'Voltar para o início' : `Voltar para ${pai.rot}`}
      </Link>}
      {aqui.map((i) => <span key={i.rot} className="np-trilha-aqui">{i.rot}</span>)}
    </div>
  );
};

/** Vídeo do bucket privado (link assinado). */
export const NpVideo = ({ caminho, className = '' }: { caminho: string; className?: string }) => {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    void urlsAssinadas([caminho]).then((m) => { if (vivo) setUrl(m[caminho] ?? null); });
    return () => { vivo = false; };
  }, [caminho]);
  if (!url) return <span className={`np-video-vazio ${className}`}>Carregando vídeo…</span>;
  return <video className={`np-video ${className}`} src={url} controls playsInline preload="metadata" />;
};

/** Pontos da criança: total, nível (plantinha que cresce) e quanto falta para o próximo. */
export const NpPontosCartao = ({ p, nome, compacto = false }: { p: NpPontos; nome: string; compacto?: boolean }) => {
  const n = nivelDe(p.total);
  return (
    <section className={`np-pontos ${compacto ? 'compacto' : ''}`} aria-label={`Pontos de ${nome}`}>
      <span className="np-pontos-ico"><NpIcone nome="estrela" /></span>
      <div className="np-pontos-txt">
        <b>{p.total} pontos <em>· {n.nome}</em></b>
        <span className="np-pontos-barra" aria-hidden="true"><i style={{ width: `${n.pct}%` }} /></span>
        <small>
          {n.prox ? `Faltam ${n.falta} para ${n.prox.nome}.` : 'Nível máximo!'}
          {p.semana > 0 && ` ${p.semana} pontos nesta semana.`}
        </small>
      </div>
      {!compacto && (
        <ul className="np-pontos-regras">
          {PONTOS_REGRAS.map((r) => <li key={r.rot}><b>+{r.pts}</b> {r.rot}</li>)}
        </ul>
      )}
    </section>
  );
};

/** Janela central (no celular sobe de baixo), com fechar grande e Esc. */
export const NpJanela = ({ titulo, aoFechar, children }: { titulo: string; aoFechar: () => void; children: React.ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar(); };
    document.addEventListener('keydown', k);
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = antes; };
  }, [aoFechar]);
  return (
    <div className="np-janela-fundo" onClick={aoFechar}>
      <div className="np-janela" role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1} ref={ref} onClick={(e) => e.stopPropagation()}>
        <div className="np-janela-cab">
          <h2>{titulo}</h2>
          <button type="button" className="np-janela-x" onClick={aoFechar} aria-label="Fechar"><NpIcone nome="fechar" /></button>
        </div>
        <div className="np-janela-corpo">{children}</div>
      </div>
    </div>
  );
};

/** O registro como foi enviado: degrau, humor, observação, foto e vídeo. */
export const NpRegistroDetalhe = ({ r, autor, aoFechar }: { r: NpRegistro; autor?: string; aoFechar: () => void }) => (
  <NpJanela titulo={`${r.alimento ?? 'Registro'}${r.degrau ? `: ${nomeDegrau(r.degrau)}` : ''}`} aoFechar={aoFechar}>
    <p className="np-reg-quando">{dataLonga(r.data)}{autor ? ` · por ${autor}` : ''}</p>
    {r.degrau ? <NpDegrausBarra atual={r.degrau} grande /> : null}
    <dl className="np-reg-dados">
      {r.degrau ? <><dt>Chegou a</dt><dd>{r.degrau} · {nomeDegrau(r.degrau)}</dd></> : null}
      {r.humor && <><dt>Como estava</dt><dd>{humorRotulo(r.humor)}</dd></>}
      {r.comentario && <><dt>Observação</dt><dd>{r.comentario}</dd></>}
    </dl>
    {r.foto_path && <NpFoto caminho={r.foto_path} alt="Foto enviada no registro" className="np-reg-foto" />}
    {r.video_path && <NpVideo caminho={r.video_path} className="np-reg-video" />}
    {!r.foto_path && !r.video_path && <p className="np-vazio">Sem foto ou vídeo neste registro.</p>}
    <button type="button" className="np-btn vazado bloco" onClick={aoFechar}>Fechar</button>
  </NpJanela>
);

/** Foto e vídeo do registro: tirar/gravar na hora ou escolher da galeria, ver antes e apagar. */
export const NpMidiaCampo = ({ foto, video, aoFoto, aoVideo, aoErro }: {
  foto: File | null; video: File | null; aoFoto: (f: File | null) => void; aoVideo: (f: File | null) => void; aoErro: (m: string) => void;
}) => {
  const [urlFoto, setUrlFoto] = useState<string | null>(null);
  const [urlVideo, setUrlVideo] = useState<string | null>(null);
  useEffect(() => {
    if (!foto) { setUrlFoto(null); return; }
    const u = URL.createObjectURL(foto); setUrlFoto(u);
    return () => URL.revokeObjectURL(u);
  }, [foto]);
  useEffect(() => {
    if (!video) { setUrlVideo(null); return; }
    const u = URL.createObjectURL(video); setUrlVideo(u);
    return () => URL.revokeObjectURL(u);
  }, [video]);

  const escolher = (f: File | undefined) => {
    if (!f) return;
    aoErro('');
    if (f.type.startsWith('image/')) { aoFoto(f); return; }
    if (f.type.startsWith('video/') || tipoDoVideo(f)) {
      if (!tipoDoVideo(f)) { aoErro('Esse formato de vídeo não é aceito. Grave pela câmera do celular.'); return; }
      if (f.size > VIDEO_MAX_MB * 1024 * 1024) {
        aoErro(`O vídeo ficou com ${megas(f.size)}. O limite é ${VIDEO_MAX_MB} MB: grave um trecho mais curto (até uns 30 segundos).`);
        return;
      }
      aoVideo(f); return;
    }
    aoErro('Escolha uma foto ou um vídeo.');
  };
  const entrada = (accept: string, capture?: 'environment') => ({
    type: 'file', accept, capture, className: 'np-sr',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => { escolher(e.target.files?.[0]); e.target.value = ''; },
  });

  return (
    <div className="np-midia">
      {(!foto || !video) && (
        <div className="np-midia-botoes">
          {!foto && <label className="np-midia-btn"><input {...entrada('image/*', 'environment')} /><NpIcone nome="camera" /><span>Tirar foto</span></label>}
          {!video && <label className="np-midia-btn"><input {...entrada('video/*', 'environment')} /><NpIcone nome="filmar" /><span>Gravar vídeo</span></label>}
          <label className="np-midia-btn"><input {...entrada(!foto && !video ? 'image/*,video/*' : !foto ? 'image/*' : 'video/*')} /><NpIcone nome="galeria" /><span>Da galeria</span></label>
        </div>
      )}
      {foto && urlFoto && (
        <figure className="np-midia-previa">
          <img src={urlFoto} alt="Foto que vai junto com o registro" />
          <figcaption>
            <span>Foto pronta para enviar</span>
            <button type="button" className="np-midia-apagar" onClick={() => aoFoto(null)}><NpIcone nome="lixo" />Apagar foto</button>
          </figcaption>
        </figure>
      )}
      {video && urlVideo && (
        <figure className="np-midia-previa">
          <video src={urlVideo} controls playsInline preload="metadata" />
          <figcaption>
            <span>Vídeo pronto · {megas(video.size)}. Assista antes de enviar.</span>
            <button type="button" className="np-midia-apagar" onClick={() => aoVideo(null)}><NpIcone nome="lixo" />Apagar vídeo</button>
          </figcaption>
        </figure>
      )}
    </div>
  );
};
