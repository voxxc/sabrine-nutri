// Anexos antes de enviar (trazido do Vouti CRM, 31/12/2026): clipe, Ctrl+V e arrastar juntam aqui,
// lado a lado; clicar abre o visualizador com fundo desfocado e setas (também as do teclado) para passar.
import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, FileText, Film, Loader2, Music, SendHorizontal, Trash2, X } from 'lucide-react';

export type TipoAnexo = 'imagem' | 'video' | 'audio' | 'documento';
export type AnexoPendente = { id: string; file: File; tipo: TipoAnexo; preview?: string };

export const tipoDoArquivo = (f: File): TipoAnexo => {
  const t = f.type || '';
  // WhatsApp só mostra como foto jpg/png/webp; o resto (ex.: gif, heic) vai como documento
  if (/^image\/(jpeg|png|webp)$/.test(t)) return 'imagem';
  if (t.startsWith('video/')) return 'video';
  if (t.startsWith('audio/')) return 'audio';
  return 'documento';
};

const tamanho = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

const Icone = ({ tipo }: { tipo: TipoAnexo }) => (tipo === 'video' ? <Film /> : tipo === 'audio' ? <Music /> : <FileText />);

type Props = { anexos: AnexoPendente[]; onRemover: (id: string) => void; onLimpar: () => void; onEnviar: () => void; enviando?: boolean };

export const AnexosPendentes = ({ anexos, onRemover, onLimpar, onEnviar, enviando }: Props) => {
  const [aberto, setAberto] = useState<number | null>(null);

  // se o anexo aberto foi removido, ajusta o índice (ou fecha)
  useEffect(() => {
    if (aberto === null) return;
    if (anexos.length === 0) setAberto(null);
    else if (aberto > anexos.length - 1) setAberto(anexos.length - 1);
  }, [anexos.length, aberto]);

  // setas e Esc no visualizador
  useEffect(() => {
    if (aberto === null) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setAberto((i) => (i === null ? i : Math.min(anexos.length - 1, i + 1)));
      if (e.key === 'ArrowLeft') setAberto((i) => (i === null ? i : Math.max(0, i - 1)));
      if (e.key === 'Escape') { e.stopPropagation(); setAberto(null); }
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [aberto, anexos.length]);

  if (anexos.length === 0) return null;
  const atual = aberto !== null ? anexos[aberto] : null;

  return (
    <>
      <div className="cv-anexos">
        <div className="cv-anexos-topo">
          <span>{anexos.length === 1 ? '1 anexo para enviar' : `${anexos.length} anexos para enviar`} · clique para ver</span>
          <button type="button" onClick={onLimpar} disabled={enviando}>Remover todos</button>
        </div>
        <div className="cv-anexos-lista">
          {anexos.map((a, i) => (
            <div key={a.id} className="cv-anexo">
              <button type="button" className="cv-anexo-mini" onClick={() => setAberto(i)} title={a.file.name}>
                {a.preview ? <img src={a.preview} alt={a.file.name} /> : <span><Icone tipo={a.tipo} /><small>{a.file.name}</small></span>}
              </button>
              <button type="button" className="cv-anexo-x" onClick={() => onRemover(a.id)} disabled={enviando} title="Remover" aria-label={`Remover ${a.file.name}`}><X /></button>
            </div>
          ))}
          {enviando && <span className="cv-anexos-enviando"><Loader2 className="cv-gira" /> Enviando…</span>}
        </div>
      </div>

      {atual && aberto !== null && (
        <div className="cv-visor-fundo" onClick={() => setAberto(null)}>
          <div className="cv-visor" role="dialog" aria-modal="true" aria-label="Anexo" onClick={(e) => e.stopPropagation()}>
            <header>
              <b>{atual.file.name}</b>
              <small>{aberto + 1} de {anexos.length} · {tamanho(atual.file.size)}</small>
              <button type="button" className="cv-ico-btn" aria-label="Fechar" onClick={() => setAberto(null)}><X /></button>
            </header>
            <div className="cv-visor-palco">
              <Visualizar anexo={atual} />
              {aberto > 0 && <button type="button" className="cv-visor-seta esq" onClick={() => setAberto(aberto - 1)} title="Anterior" aria-label="Anterior"><ChevronLeft /></button>}
              {aberto < anexos.length - 1 && <button type="button" className="cv-visor-seta dir" onClick={() => setAberto(aberto + 1)} title="Próximo" aria-label="Próximo"><ChevronRight /></button>}
            </div>
            {anexos.length > 1 && (
              <div className="cv-visor-tiras">
                {anexos.map((a, i) => (
                  <button key={a.id} type="button" className={i === aberto ? 'sel' : ''} onClick={() => setAberto(i)} aria-label={a.file.name}>
                    {a.preview ? <img src={a.preview} alt="" /> : <Icone tipo={a.tipo} />}
                  </button>
                ))}
              </div>
            )}
            <footer>
              <button type="button" className="cv-btn perigo" disabled={enviando} onClick={() => onRemover(atual.id)}><Trash2 /> Remover este</button>
              <button type="button" className="cv-btn escuro" disabled={enviando} onClick={() => { setAberto(null); onEnviar(); }}>
                {enviando ? <Loader2 className="cv-gira" /> : <SendHorizontal />} {anexos.length === 1 ? 'Enviar' : `Enviar ${anexos.length}`}
              </button>
            </footer>
          </div>
        </div>
      )}
    </>
  );
};

function Visualizar({ anexo }: { anexo: AnexoPendente }) {
  const [url, setUrl] = useState<string | null>(anexo.preview ?? null);
  useEffect(() => {
    if (anexo.preview) { setUrl(anexo.preview); return; }
    const u = URL.createObjectURL(anexo.file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [anexo]);
  if (!url) return null;
  if (anexo.tipo === 'imagem') return <img src={url} alt={anexo.file.name} />;
  if (anexo.tipo === 'video') return <video src={url} controls />;
  if (anexo.tipo === 'audio') return <audio src={url} controls />;
  if (anexo.file.type === 'application/pdf') return <iframe src={url} title={anexo.file.name} />;
  if (anexo.file.type.startsWith('image/')) return <img src={url} alt={anexo.file.name} />;
  return (
    <div className="cv-visor-sem">
      <FileText />
      <b>{anexo.file.name}</b>
      <small>{tamanho(anexo.file.size)} · sem prévia para este tipo de arquivo</small>
    </div>
  );
}
