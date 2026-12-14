// Cores de destaque — só têm efeito COMBINADAS com o tema "Preto (OLED)".
// Pintam apenas os realces (botão, item ativo, foco, progresso); o fundo continua
// preto puro. As cores reais vivem em styles.css (blocos .dark[data-theme="preto"][data-accent]).
export type AccentId =
  | "cobre" | "ambar" | "vermelho" | "rosa"
  | "roxo" | "azul" | "ciano" | "esmeralda" | "branco";

export type AccentDef = { id: AccentId; name: string; color: string; fg: string };

const FG_LIGHT = "oklch(0.98 0 0)";
const FG_DARK = "oklch(0.15 0 0)";

export const ACCENTS: AccentDef[] = [
  { id: "cobre", name: "Cobre", color: "oklch(0.66 0.13 45)", fg: FG_LIGHT },
  { id: "ambar", name: "Âmbar", color: "oklch(0.80 0.15 85)", fg: FG_DARK },
  { id: "vermelho", name: "Vermelho", color: "oklch(0.62 0.22 25)", fg: FG_LIGHT },
  { id: "rosa", name: "Rosa", color: "oklch(0.68 0.20 350)", fg: FG_DARK },
  { id: "roxo", name: "Roxo", color: "oklch(0.62 0.20 300)", fg: FG_LIGHT },
  { id: "azul", name: "Azul", color: "oklch(0.65 0.17 250)", fg: FG_LIGHT },
  { id: "ciano", name: "Ciano", color: "oklch(0.72 0.13 200)", fg: FG_DARK },
  { id: "esmeralda", name: "Esmeralda", color: "oklch(0.70 0.15 160)", fg: FG_DARK },
  { id: "branco", name: "Branco", color: "oklch(0.92 0 0)", fg: FG_DARK },
];

export const ACCENT_IDS = ACCENTS.map((a) => a.id);
export const DEFAULT_ACCENT: AccentId = "cobre";
export const ACCENT_STORAGE_KEY = "crm-accent";

// Seta/remove data-accent no <html>. Passe "" para remover (temas não-preto).
export function applyAccent(id: string) {
  if (typeof document === "undefined") return;
  const el = document.documentElement;
  if (!id) el.removeAttribute("data-accent");
  else el.setAttribute("data-accent", id);
}
