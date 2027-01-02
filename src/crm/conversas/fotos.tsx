import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { crm } from '../crmClient';

// Fotos de perfil das conversas: o caminho fica em wa_conversas.foto_path (bucket privado wa-midia);
// aqui vira link assinado, pedido em lote e guardado por 50 min.
const cache = new Map<string, { url: string; ate: number }>();
const fila = new Set<string>();
const ouvintes = new Set<() => void>();
let agendado = false;

function pedir(path: string) {
  fila.add(path);
  if (agendado) return;
  agendado = true;
  setTimeout(async () => {
    agendado = false;
    const lote = [...fila]; fila.clear();
    const { data } = await crm.storage.from('wa-midia').createSignedUrls(lote, 3600);
    for (const s of (data ?? []) as { path: string | null; signedUrl: string }[]) {
      if (s.path && s.signedUrl) cache.set(s.path, { url: s.signedUrl, ate: Date.now() + 50 * 60e3 });
    }
    ouvintes.forEach((f) => f());
  }, 30);
}

export function useFotoUrl(path?: string | null): string | null {
  const [, setN] = useState(0);
  useEffect(() => {
    const f = () => setN((n) => n + 1);
    ouvintes.add(f);
    return () => { ouvintes.delete(f); };
  }, []);
  if (!path) return null;
  const c = cache.get(path);
  if (c && c.ate > Date.now()) return c.url;
  if (!fila.has(path)) pedir(path);
  return c?.url ?? null;
}

/** Foto em tela cheia (clique fora ou Esc fecha). */
export function VerFoto({ url, nome, onFechar }: { url: string; nome: string; onFechar: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onFechar]);
  return createPortal(
    <div className="cv-verfoto" role="dialog" aria-modal="true" aria-label={`Foto de ${nome}`} onClick={onFechar}>
      <button type="button" className="cv-verfoto-x" aria-label="Fechar" onClick={onFechar}><X /></button>
      <img src={url} alt={nome} onClick={(e) => e.stopPropagation()} />
      <span>{nome}</span>
    </div>,
    document.body,
  );
}
