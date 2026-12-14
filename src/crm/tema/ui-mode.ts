// Modo de aparência claro/escuro (3º eixo, independente do tema de cores e do
// estilo). Ativa a classe `.dark` no <html>, que troca fundo/cards/bordas/texto
// para a paleta escura (ver styles.css). O accent do tema é preservado.
export type UiMode = "light" | "dark";

export const UI_MODES: { id: UiMode; name: string; desc: string }[] = [
  { id: "light", name: "Claro", desc: "Fundo claro (padrão)" },
  { id: "dark", name: "Escuro", desc: "Fundo escuro no app inteiro" },
];

export const MODE_IDS = UI_MODES.map((m) => m.id);
export const DEFAULT_MODE: UiMode = "light";
export const MODE_STORAGE_KEY = "crm-mode";

// O "Fundo do conteúdo" (camadas, ver theme-layers.ts) pode FORÇAR claro/escuro:
// data-fundo no <html> vence o modo escolhido. Sem data-fundo, vale o modo.
const FUNDO_DARK: Record<string, boolean> = { creme: false, claro: false, cinza: false, grafite: true, preto: true };
let userMode: UiMode = DEFAULT_MODE;

export function applyMode(mode: UiMode) {
  userMode = mode;
  syncDark();
}

/** Recalcula a classe .dark a partir do modo do usuário + data-fundo. */
export function syncDark() {
  if (typeof document === "undefined") return;
  const el = document.documentElement;
  const f = el.getAttribute("data-fundo");
  // "custom" (Personalizado): claro/escuro vem de data-fundo-dark (calculado da cor escolhida)
  const dark = f === "custom" ? el.hasAttribute("data-fundo-dark") : f && f in FUNDO_DARK ? FUNDO_DARK[f] : userMode === "dark";
  el.classList.toggle("dark", dark);
}
