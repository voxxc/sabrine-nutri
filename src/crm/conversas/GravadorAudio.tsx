// Gravação de áudio como no WhatsApp (trazida do Vouti CRM, 31/12/2026): enquanto grava mostra a onda
// da voz ao vivo; ao parar dá para ouvir antes de enviar, pular para um ponto da onda ou descartar.
import { useEffect, useRef, useState } from 'react';
import { Loader2, Pause, Play, SendHorizontal, Square, Trash2 } from 'lucide-react';

const BARRAS = 48;

const formatar = (s: number) => {
  const t = Math.max(0, Math.floor(s));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/** Reduz a lista de volumes (um por quadro) para N barras. */
const resumir = (niveis: number[], n: number) => {
  if (niveis.length === 0) return Array(n).fill(0.05);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i * niveis.length) / n);
    const b = Math.max(a + 1, Math.floor(((i + 1) * niveis.length) / n));
    let m = 0;
    for (let j = a; j < b && j < niveis.length; j++) m = Math.max(m, niveis[j]);
    out.push(Math.max(0.05, m));
  }
  return out;
};

// Rascunho de áudio por conversa (como no WhatsApp): trocou de conversa no meio da gravação ou antes
// de enviar, o áudio fica guardado e volta quando a conversa é aberta de novo (até recarregar a página).
type Rascunho = { blob: Blob; barras: number[]; duracao: number };
const rascunhos = new Map<string, Rascunho>();
export const temRascunhoAudio = (chave: string) => rascunhos.has(chave);
export const apagarRascunhoAudio = (chave: string) => { rascunhos.delete(chave); };

/** Bytes do pedaço gravado; se a leitura falhar ou demorar, usa o pedaço original. */
const lerPedaco = (b: Blob): Promise<BlobPart> =>
  Promise.race([b.arrayBuffer().catch(() => b), new Promise<Blob>((r) => setTimeout(() => r(b), 3000))]);

type Props = { chave?: string; onCancelar: () => void; onEnviar: (blob: Blob) => Promise<void> | void; onErro: (msg: string) => void; enviando?: boolean };

export const GravadorAudio = ({ chave, onCancelar, onEnviar, onErro, enviando }: Props) => {
  const rascunhoInicial = chave ? rascunhos.get(chave) : undefined;
  const [fase, setFase] = useState<'gravando' | 'ouvindo'>(rascunhoInicial ? 'ouvindo' : 'gravando');
  const [tempo, setTempo] = useState(0);
  const [aoVivo, setAoVivo] = useState<number[]>(() => Array(BARRAS).fill(0.05));
  const [gravado, setGravado] = useState<{ blob: Blob; url: string; barras: number[]; duracao: number } | null>(
    () => rascunhoInicial ? { ...rascunhoInicial, url: URL.createObjectURL(rascunhoInicial.blob) } : null);
  const [tocando, setTocando] = useState(false);
  const [posicao, setPosicao] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  // cada pedaço é lido para a memória na hora: depois que o microfone fecha, o navegador pode não conseguir ler o original
  const pedacos = useRef<Promise<BlobPart>[]>([]);
  const niveis = useRef<number[]>([]);
  const inicio = useRef(0);
  const raf = useRef(0);
  const enviarAoParar = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tipoRef = useRef('audio/webm');
  const finalizado = useRef(false);
  const descartado = useRef(false);
  const vigia = useRef<number>(0);
  // sempre a versão mais nova das funções do pai (o onstop nasce no 1º render)
  const onEnviarRef = useRef(onEnviar);
  const onCancelarRef = useRef(onCancelar);
  const onErroRef = useRef(onErro);
  onEnviarRef.current = onEnviar;
  onCancelarRef.current = onCancelar;
  onErroRef.current = onErro;

  const liberar = () => {
    cancelAnimationFrame(raf.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
  };

  // começa a gravar assim que aparece
  useEffect(() => {
    if (rascunhoInicial) return; // já tem áudio gravado desta conversa: não abre o microfone
    finalizado.current = false; descartado.current = false;
    let vivo = true;
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!vivo) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        // ogg/opus quando o navegador grava (Firefox): a API oficial da Meta aceita; webm no Chrome
        const tipo = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
        tipoRef.current = tipo.split(';')[0] || 'audio/webm';
        const rec = tipo ? new MediaRecorder(stream, { mimeType: tipo }) : new MediaRecorder(stream);
        recorderRef.current = rec;
        pedacos.current = [];
        niveis.current = [];
        rec.ondataavailable = (e) => { if (e.data.size > 0) pedacos.current.push(lerPedaco(e.data)); };
        rec.onstop = () => void finalizar();

        // onda ao vivo: volume do microfone a cada quadro
        const ctx = new AudioContext();
        ctxRef.current = ctx;
        const analisador = ctx.createAnalyser();
        analisador.fftSize = 1024;
        ctx.createMediaStreamSource(stream).connect(analisador);
        const dados = new Uint8Array(analisador.fftSize);
        let ultimo = 0;
        const medir = (agora: number) => {
          analisador.getByteTimeDomainData(dados);
          let soma = 0;
          for (let i = 0; i < dados.length; i++) { const v = (dados[i] - 128) / 128; soma += v * v; }
          const nivel = Math.min(1, Math.sqrt(soma / dados.length) * 3.2);
          niveis.current.push(nivel);
          if (agora - ultimo > 70) { // ~14 barras novas por segundo
            ultimo = agora;
            setAoVivo((ant) => [...ant.slice(1), Math.max(0.05, nivel)]);
            setTempo((performance.now() - inicio.current) / 1000);
          }
          raf.current = requestAnimationFrame(medir);
        };

        inicio.current = performance.now();
        rec.start(250);
        raf.current = requestAnimationFrame(medir);
      } catch (err) {
        console.error('microfone', err);
        onErro('Não foi possível usar o microfone. Libere a permissão no navegador.');
        onCancelar();
      }
    })();
    return () => {
      vivo = false;
      finalizado.current = true;
      window.clearTimeout(vigia.current);
      const rec = recorderRef.current;
      if (rec && rec.state !== 'inactive') {
        // saiu da conversa no meio da gravação: guarda o que foi gravado como rascunho
        const duracao = (performance.now() - inicio.current) / 1000;
        const barras = resumir(niveis.current, BARRAS);
        rec.onstop = async () => {
          const blob = new Blob(await Promise.all(pedacos.current), { type: tipoRef.current });
          if (chave && blob.size >= 1000) rascunhos.set(chave, { blob, barras, duracao });
        };
        try { rec.requestData(); } catch { /* ignora */ }
        rec.stop();
      }
      liberar();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => { if (gravado) URL.revokeObjectURL(gravado.url); }, [gravado]);

  // Fecha a gravação: vira a tela de "ouvir" (com o áudio pronto) e, se pediu, já envia.
  // Se o envio falhar, o áudio continua ali para tentar de novo — nunca fica congelado em "gravando".
  const finalizar = async () => {
    if (finalizado.current) return;
    finalizado.current = true;
    window.clearTimeout(vigia.current);
    const duracao = (performance.now() - inicio.current) / 1000;
    liberar();
    const blob = new Blob(await Promise.all(pedacos.current), { type: tipoRef.current });
    if (descartado.current) return;
    if (blob.size < 1000) { onErroRef.current('Áudio muito curto.'); onCancelarRef.current(); return; }
    const barras = resumir(niveis.current, BARRAS);
    if (chave) rascunhos.set(chave, { blob, barras, duracao });
    setGravado({ blob, url: URL.createObjectURL(blob), barras, duracao });
    setFase('ouvindo');
    if (enviarAoParar.current) void onEnviarRef.current(blob);
  };

  const parar = (enviar: boolean) => {
    enviarAoParar.current = enviar;
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try { rec.requestData(); } catch { /* ignora */ }
      rec.stop();
      // rede de segurança: se o navegador não avisar que parou, fecha com o que já foi gravado
      vigia.current = window.setTimeout(() => void finalizar(), 1500);
    } else {
      void finalizar();
    }
  };

  const descartar = () => {
    audioRef.current?.pause();
    descartado.current = true;
    finalizado.current = true;
    window.clearTimeout(vigia.current);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.onstop = null;
      recorderRef.current.stop();
    }
    liberar();
    if (chave) rascunhos.delete(chave);
    onCancelar();
  };

  const alternarPlay = () => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) void a.play(); else a.pause();
  };

  const progresso = gravado && gravado.duracao > 0 ? Math.min(1, posicao / gravado.duracao) : 0;
  const barras = fase === 'gravando' ? aoVivo : gravado?.barras ?? aoVivo;

  return (
    <div className="cv-grav">
      <button type="button" className="cv-ico-btn cv-grav-lixo" onClick={descartar} title="Descartar áudio" aria-label="Descartar áudio" disabled={enviando}><Trash2 /></button>

      <div className="cv-grav-faixa">
        {fase === 'gravando'
          ? <span className="cv-grav-ponto" title="Gravando" />
          : <button type="button" className="cv-grav-play" onClick={alternarPlay} title={tocando ? 'Pausar' : 'Ouvir'} aria-label={tocando ? 'Pausar' : 'Ouvir'}>{tocando ? <Pause /> : <Play />}</button>}

        <div className={`cv-grav-onda ${fase}`}
          onClick={(e) => {
            if (fase !== 'ouvindo' || !audioRef.current || !gravado) return;
            const r = e.currentTarget.getBoundingClientRect();
            audioRef.current.currentTime = ((e.clientX - r.left) / r.width) * gravado.duracao;
          }}>
          {barras.map((v, i) => (
            <span key={i} className={fase === 'ouvindo' && i / barras.length < progresso ? 'tocado' : ''} style={{ height: `${Math.round(8 + v * 92)}%` }} />
          ))}
        </div>

        <span className="cv-grav-tempo">{fase === 'gravando' ? formatar(tempo) : formatar(tocando || posicao > 0 ? posicao : gravado?.duracao ?? 0)}</span>
      </div>

      {fase === 'gravando' && (
        <button type="button" className="cv-ico-btn borda" onClick={() => parar(false)} title="Parar e ouvir antes de enviar" aria-label="Parar e ouvir antes de enviar"><Square /></button>
      )}
      <button type="button" className="cv-enviar" title="Enviar áudio" aria-label="Enviar áudio" disabled={enviando}
        onClick={() => (fase === 'gravando' ? parar(true) : gravado && onEnviar(gravado.blob))}>
        {enviando ? <Loader2 className="cv-gira" /> : <SendHorizontal />}
      </button>

      {gravado && (
        <audio ref={audioRef} src={gravado.url} preload="auto" hidden
          onPlay={() => setTocando(true)} onPause={() => setTocando(false)}
          onEnded={() => { setTocando(false); setPosicao(0); }}
          onTimeUpdate={(e) => setPosicao(e.currentTarget.currentTime)} />
      )}
    </div>
  );
};
