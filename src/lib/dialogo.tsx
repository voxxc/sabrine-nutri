// Janelas de confirmar / perguntar / avisar no visual do sistema (no lugar das do navegador).
// Uso: if (!await confirmar('Apagar isto? Não dá para desfazer.')) return;
//      const nome = await perguntar('Novo funil', { rotulo: 'Nome do funil' });
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as TeclaReact } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { CampoSenha } from './CampoSenha';
import './dialogo.css';

type Opcoes = { titulo?: string; ok?: string; nao?: string; perigo?: boolean };
type OpcoesPergunta = { rotulo: string; inicial?: string; dica?: string; ok?: string; minimo?: number; maximo?: number; senha?: boolean };
type Pedido = {
  id: number; tipo: 'confirmar' | 'perguntar' | 'avisar';
  titulo: string; texto: string; ok: string; nao: string; perigo: boolean;
  campo?: OpcoesPergunta; responder: (v: string | null) => void;
};

let fila: Pedido[] = [];
let avisar_: (() => void) | null = null;
let seq = 0;
const abrir = (p: Omit<Pedido, 'id' | 'responder'>) => new Promise<string | null>((r) => {
  const id = ++seq;
  fila = [...fila, { ...p, id, responder: (v) => { fila = fila.filter((x) => x.id !== id); avisar_?.(); r(v); } }];
  avisar_?.();
});

const PERIGO = /^(Apagar|Excluir|Remover|Desconectar|Bloquear|Limpar|Descartar|Sair|Cancelar)\b/;
/** "Apagar isto? O resto explica." → título = a pergunta, texto = a explicação, botão = o verbo. */
const separar = (t: string) => {
  const m = /^([^?]+\?)\s*([\s\S]*)$/.exec(t);
  return m ? { titulo: m[1], texto: m[2] } : { titulo: 'Confirmar', texto: t };
};

export const confirmar = async (texto: string, o: Opcoes = {}): Promise<boolean> => {
  const s = o.titulo ? { titulo: o.titulo, texto } : separar(texto);
  const ok = o.ok ?? (/^(\p{L}+)/u.exec(s.titulo)?.[1] || 'Confirmar');
  return (await abrir({ tipo: 'confirmar', ...s, ok, nao: o.nao ?? 'Cancelar', perigo: o.perigo ?? PERIGO.test(s.titulo) })) !== null;
};
/** Devolve o texto sem espaços nas pontas, ou null se a pessoa cancelar. */
export const perguntar = (titulo: string, campo: OpcoesPergunta) =>
  abrir({ tipo: 'perguntar', titulo, texto: '', ok: campo.ok ?? 'Salvar', nao: 'Cancelar', perigo: false, campo });
export const avisar = async (texto: string, titulo = 'Aviso') => { await abrir({ tipo: 'avisar', titulo, texto, ok: 'Entendi', nao: '', perigo: false }); };

const Janela = ({ p }: { p: Pedido }) => {
  const [valor, setValor] = useState(p.campo?.inicial ?? '');
  const caixa = useRef<HTMLFormElement>(null);
  const curto = valor.trim().length < (p.campo?.minimo ?? 1);
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    const rolagem = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const alvo = caixa.current?.querySelector<HTMLElement>('[data-foco]');
    alvo?.focus();
    if (alvo instanceof HTMLInputElement) alvo.select();
    // na captura: o Esc fecha só esta janela, não a que estiver embaixo
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); p.responder(null); } };
    window.addEventListener('keydown', k, true);
    return () => { window.removeEventListener('keydown', k, true); document.body.style.overflow = rolagem; antes?.focus?.(); };
  }, [p]);
  const prender = (e: TeclaReact) => {
    if (e.key !== 'Tab') return;
    const l = [...(caixa.current?.querySelectorAll<HTMLElement>('input, button:not(:disabled)') ?? [])];
    const [pri, ult] = [l[0], l[l.length - 1]];
    if (e.shiftKey && document.activeElement === pri) { e.preventDefault(); ult.focus(); }
    else if (!e.shiftKey && document.activeElement === ult) { e.preventDefault(); pri.focus(); }
  };
  const enviar = (e: FormEvent) => { e.preventDefault(); if (!p.campo) p.responder(''); else if (!curto) p.responder(valor.trim()); };
  return (
    <div className="dlg-fundo" onMouseDown={(e) => { if (e.target === e.currentTarget) p.responder(null); }}>
      <form className="dlg" role={p.campo ? 'dialog' : 'alertdialog'} aria-modal="true" aria-labelledby="dlg-tit" aria-describedby={p.texto ? 'dlg-txt' : undefined}
        ref={caixa} onSubmit={enviar} onKeyDown={prender} noValidate autoComplete="off">
        <h2 className="dlg-tit" id="dlg-tit">{p.titulo}</h2>
        {p.texto && <p className="dlg-txt" id="dlg-txt">{p.texto}</p>}
        {p.campo && (
          <label className="dlg-campo">
            <span>{p.campo.rotulo}</span>
            {p.campo.senha
              ? <CampoSenha data-foco value={valor} onChange={(e) => setValor(e.target.value)} maxLength={p.campo.maximo ?? 72} autoComplete="new-password" />
              : <input data-foco type="text" value={valor} onChange={(e) => setValor(e.target.value)} maxLength={p.campo.maximo ?? 80} autoComplete="off" />}
            {p.campo.dica && <small>{p.campo.dica}</small>}
          </label>
        )}
        <div className="dlg-acoes">
          {p.nao && <button type="button" className="dlg-btn" data-foco={p.perigo || undefined} onClick={() => p.responder(null)}>{p.nao}</button>}
          <button type="submit" className={`dlg-btn cheio ${p.perigo ? 'perigo' : ''}`} data-foco={!p.campo && !p.perigo ? true : undefined} disabled={!!p.campo && curto}>{p.ok}</button>
        </div>
      </form>
    </div>
  );
};

/** Fica uma vez só no App, dentro do roteador. */
export const Dialogos = () => {
  const [, redesenhar] = useState(0);
  const { pathname } = useLocation();
  useEffect(() => { avisar_ = () => redesenhar((n) => n + 1); return () => { avisar_ = null; }; }, []);
  useEffect(() => () => { fila.forEach((p) => p.responder(null)); }, [pathname]); // trocou de página = cancelou
  const p = fila[0];
  // dentro da casca do sistema aberto, para herdar as cores e a fonte dele
  return p ? createPortal(<Janela key={p.id} p={p} />, document.querySelector('.crmx, .np') ?? document.body) : null;
};
