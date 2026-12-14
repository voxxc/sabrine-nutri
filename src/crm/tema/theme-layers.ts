// Aparência por CAMADAS (4º eixo, independente do tema de cores, do modo e do estilo):
//  • Sidebar: cor própria, que não depende do claro/escuro do conteúdo.
//  • Fundo do conteúdo: superfícies (fundo, cards, bordas). Quando não é "auto", ele
//    mesmo decide claro/escuro (ver syncDark em ui-mode.ts).
//  • Personalizado (fase 2): sidebar/fundo/destaque em QUALQUER cor (hex). O resto
//    (texto, hover, borda, card…) é derivado aqui e aplicado como variáveis INLINE no
//    <html> (inline vence qualquer regra do styles.css). Os valores derivados ficam
//    salvos junto (`vars`) para o script anti-flash do __root.tsx aplicar sem calcular.
// Aplicado como data-attributes no <html> (data-sidebar-tone / data-fundo); as cores
// dos tons prontos vivem em styles.css. "tema"/"auto" = comportamento antigo (sem atributo).
// Sidebar clara + conteúdo escuro: <html data-sidebar-light> isola a sidebar das
// variantes dark: (ver @custom-variant dark em styles.css).
import { syncDark } from "./ui-mode";
import type { ThemeId } from "./themes";
import type { UiMode } from "./ui-mode";

export type SidebarTone = "tema" | "clara" | "creme" | "marinho" | "grafite" | "preta" | "integrada" | "vidro" | "custom";
export type ContentTone = "auto" | "creme" | "claro" | "cinza" | "grafite" | "preto" | "custom";
/** Cores escolhidas no Personalizado (hex #rrggbb). Cada uma é opcional. */
export type CustomColors = { sidebar?: string; fundo?: string; destaque?: string };
export type Layers = {
  sidebar: SidebarTone; fundo: ContentTone; custom?: CustomColors;
  /** derivados (calculados em normLayers; usados pelo anti-flash) */
  vars?: Record<string, string>; sidebarLight?: boolean; fundoDark?: boolean;
};

export const DEFAULT_LAYERS: Layers = { sidebar: "tema", fundo: "auto" };
/** Aparência inicial de quem ainda não escolheu nada (padrão da casa desde 2026-11-25).
 *  DEFAULT_LAYERS continua sendo o "neutro" das rotas públicas e do Solvenza clássico. */
export const INITIAL_LAYERS: Layers = { sidebar: "vidro", fundo: "creme" }; // Sabrine Nutri: vidro verde do tema NeuroPaladar
export const LAYERS_STORAGE_KEY = "crm-layers";

export const SIDEBAR_TONES: { id: Exclude<SidebarTone, "custom">; name: string; swatch: string; light: boolean }[] = [
  { id: "tema", name: "Do tema", swatch: "var(--sidebar)", light: false },
  { id: "clara", name: "Clara", swatch: "oklch(0.99 0 0)", light: true },
  { id: "creme", name: "Creme", swatch: "oklch(0.965 0.016 80)", light: true },
  { id: "marinho", name: "Marinho", swatch: "oklch(0.26 0.06 260)", light: false },
  { id: "grafite", name: "Grafite", swatch: "oklch(0.235 0.006 260)", light: false },
  { id: "preta", name: "Preta", swatch: "oklch(0.1 0 0)", light: false },
  // Integrada: a sidebar é o próprio fundo (um tom abaixo) e o conteúdo vira um painel.
  // light:false de propósito — ela segue o claro/escuro do conteúdo, então NÃO pode
  // isolar-se das variantes dark: (data-sidebar-light). Cores em styles.css.
  { id: "integrada", name: "Integrada ao fundo", swatch: "color-mix(in oklch, var(--background) 94%, black)", light: false },
  // Vidro: sidebar flutuante translúcida (blur) sobre um fundo com luz suave do destaque;
  // cabeçalho também vira vidro. Segue o claro/escuro do conteúdo (light:false). CSS em styles.css.
  { id: "vidro", name: "Vidro flutuante", swatch: "color-mix(in oklch, var(--card) 70%, var(--primary) 8%)", light: false },
];

/** dark: true = conteúdo escuro; false = claro; null = segue o Modo de exibição. */
export const CONTENT_TONES: { id: Exclude<ContentTone, "custom">; name: string; swatch: string; dark: boolean | null }[] = [
  { id: "auto", name: "Do modo (claro/escuro)", swatch: "var(--background)", dark: null },
  { id: "creme", name: "Creme", swatch: "oklch(0.98 0.008 80)", dark: false },
  { id: "claro", name: "Branco", swatch: "oklch(0.99 0 0)", dark: false },
  { id: "cinza", name: "Cinza", swatch: "oklch(0.95 0.004 260)", dark: false },
  { id: "grafite", name: "Escuro (grafite)", swatch: "oklch(0.2 0.005 260)", dark: true },
  { id: "preto", name: "Preto 100%", swatch: "oklch(0 0 0)", dark: true },
];

export type Preset = {
  id: string; name: string; desc: string; layers: Layers;
  /** além das camadas, o preset pode fixar tema/modo (ex.: Solvenza clássico) */
  theme?: ThemeId; mode?: UiMode;
  /** cores da miniatura: [sidebar, conteúdo, card, destaque] */
  preview: [string, string, string, string];
};

export const PRESETS: Preset[] = [
  { id: "neuropaladar-vidro", name: "NeuroPaladar vidro", desc: "Menu de vidro verde flutuante sobre creme (padrão da Sabrine).", layers: { sidebar: "vidro", fundo: "creme" }, theme: "neuropaladar", mode: "light",
    preview: ["#4C5940", "#F3F0E2", "#FFFDF7", "#B9C4A4"] },
  { id: "neuropaladar", name: "NeuroPaladar", desc: "Sidebar verde-escura lisa + conteúdo creme.", layers: { sidebar: "tema", fundo: "creme" }, theme: "neuropaladar", mode: "light",
    preview: ["#3A4431", "#FAF7EE", "#FFFDF7", "#B9C4A4"] },
  { id: "classico", name: "Solvenza clássico", desc: "Sidebar marinho + conteúdo creme (o original).", layers: DEFAULT_LAYERS, theme: "solvenza", mode: "light",
    preview: ["oklch(0.26 0.06 260)", "oklch(0.98 0.008 80)", "oklch(1 0 0)", "oklch(0.62 0.13 40)"] },
  { id: "clara-preto", name: "Sidebar clara + conteúdo preto", desc: "Menu branco, área de trabalho preta 100%.", layers: { sidebar: "clara", fundo: "preto" },
    preview: ["oklch(0.99 0 0)", "oklch(0 0 0)", "oklch(0.17 0 0)", "oklch(0.62 0.13 40)"] },
  { id: "tudo-claro", name: "Tudo claro", desc: "Sidebar branca + conteúdo branco.", layers: { sidebar: "clara", fundo: "claro" },
    preview: ["oklch(0.99 0 0)", "oklch(0.99 0 0)", "oklch(1 0 0)", "oklch(0.62 0.13 40)"] },
  { id: "tudo-preto", name: "Tudo preto", desc: "Sidebar e conteúdo pretos (OLED).", layers: { sidebar: "preta", fundo: "preto" },
    preview: ["oklch(0.1 0 0)", "oklch(0 0 0)", "oklch(0.17 0 0)", "oklch(0.62 0.13 40)"] },
  { id: "executivo", name: "Executivo", desc: "Sidebar marinho + conteúdo grafite escuro.", layers: { sidebar: "marinho", fundo: "grafite" },
    preview: ["oklch(0.26 0.06 260)", "oklch(0.2 0.005 260)", "oklch(0.245 0.005 260)", "oklch(0.62 0.13 40)"] },
  { id: "papel", name: "Papel", desc: "Sidebar creme + conteúdo branco.", layers: { sidebar: "creme", fundo: "claro" },
    preview: ["oklch(0.965 0.016 80)", "oklch(0.99 0 0)", "oklch(1 0 0)", "oklch(0.62 0.13 40)"] },
  { id: "invertido", name: "Contraste invertido", desc: "Sidebar preta + conteúdo branco.", layers: { sidebar: "preta", fundo: "claro" },
    preview: ["oklch(0.1 0 0)", "oklch(0.99 0 0)", "oklch(1 0 0)", "oklch(0.62 0.13 40)"] },
  { id: "integrado", name: "Integrado", desc: "Menu disfarçado no fundo creme; conteúdo num painel.", layers: { sidebar: "integrada", fundo: "creme" },
    preview: ["oklch(0.95 0.01 80)", "oklch(0.98 0.008 80)", "oklch(1 0 0)", "oklch(0.62 0.13 40)"] },
  { id: "vidro", name: "Vidro", desc: "Menu e topo flutuantes, translúcidos, sobre luz suave.", layers: { sidebar: "vidro", fundo: "creme" },
    preview: ["oklch(0.985 0.012 60)", "oklch(0.96 0.025 55)", "oklch(1 0 0)", "oklch(0.62 0.13 40)"] },
];

/** Combinação salva pelo usuário (fase 3: "Minhas combinações"), em profiles.theme_combos. */
export type SavedCombo = { id: string; name: string; layers: Layers; theme?: ThemeId; mode?: UiMode };

const SIDEBAR_IDS = SIDEBAR_TONES.map((t) => t.id) as string[];
const CONTENT_IDS = CONTENT_TONES.map((t) => t.id) as string[];

// ---- cor: utilidades (hex sRGB) ----------------------------------------------------
export const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const hex = (v: unknown) => (isHex(v) ? v.toLowerCase() : undefined);
function rgb(h: string): [number, number, number] {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}
/** Luminância relativa (WCAG), 0 = preto, 1 = branco. */
export function luminance(h: string): number {
  const [r, g, b] = rgb(h).map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Contraste WCAG entre duas cores hex (1 = iguais, 21 = preto/branco). */
export function contrast(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
const mix = (c: string, pct: number, withColor: string) => `color-mix(in oklch, ${c} ${pct}%, ${withColor})`;

/** Todas as variáveis que o Personalizado pode escrever inline (para limpar antes de reaplicar). */
export const CUSTOM_VARS = [
  "--sidebar", "--sidebar-foreground", "--sidebar-accent", "--sidebar-accent-foreground", "--sidebar-border",
  "--background", "--card", "--popover", "--card-foreground", "--popover-foreground", "--secondary", "--muted",
  "--muted-foreground", "--border", "--input", "--chat-surface", "--chat-in", "--progress-track",
  "--primary", "--primary-foreground", "--ring", "--sidebar-primary", "--sidebar-primary-foreground",
  "--progress-fill", "--progress-glow",
];

/** Deriva as variáveis do Personalizado a partir das 3 cores escolhidas. */
export function buildCustom(l: Layers): { vars: Record<string, string>; sidebarLight: boolean; fundoDark: boolean | null } {
  const vars: Record<string, string> = {};
  const c = l.custom ?? {};
  let sidebarLight = SIDEBAR_TONES.find((t) => t.id === l.sidebar)?.light ?? false;
  let fundoDark: boolean | null = CONTENT_TONES.find((t) => t.id === l.fundo)?.dark ?? null;

  if (l.sidebar === "custom" && c.sidebar) {
    const S = c.sidebar;
    sidebarLight = luminance(S) > 0.4;
    Object.assign(vars, {
      "--sidebar": S,
      "--sidebar-foreground": sidebarLight ? "oklch(0.24 0.02 260)" : "oklch(0.97 0.003 260)",
      "--sidebar-accent": sidebarLight ? mix(S, 92, "black") : mix(S, 84, "white"),
      "--sidebar-accent-foreground": sidebarLight ? "oklch(0.2 0.02 260)" : "oklch(0.985 0 0)",
      "--sidebar-border": sidebarLight ? mix(S, 86, "black") : mix(S, 78, "white"),
    });
  }
  if (l.fundo === "custom" && c.fundo) {
    const F = c.fundo;
    fundoDark = luminance(F) < 0.3;
    if (fundoDark) {
      Object.assign(vars, {
        "--background": F,
        "--card": mix(F, 86, "white"), "--popover": mix(F, 86, "white"),
        "--card-foreground": "oklch(0.985 0 0)", "--popover-foreground": "oklch(0.985 0 0)",
        "--secondary": mix(F, 76, "white"), "--muted": mix(F, 78, "white"), "--muted-foreground": "oklch(0.76 0.01 260)",
        "--border": "oklch(1 0 0 / 13%)", "--input": "oklch(1 0 0 / 17%)",
        "--chat-surface": mix(F, 92, "black"), "--chat-in": mix(F, 74, "white"),
        "--progress-track": "oklch(1 0 0 / 0.14)",
      });
    } else {
      Object.assign(vars, {
        "--background": F,
        "--card": luminance(F) > 0.9 ? "oklch(1 0 0)" : mix(F, 45, "white"), "--popover": luminance(F) > 0.9 ? "oklch(1 0 0)" : mix(F, 45, "white"),
        "--secondary": mix(F, 94, "black"), "--muted": mix(F, 94, "black"),
        "--border": mix(F, 88, "black"), "--input": mix(F, 88, "black"),
        "--chat-surface": mix(F, 88, "oklch(0.9 0.04 120)"),
      });
    }
  }
  if (c.destaque) {
    const D = c.destaque;
    const fg = luminance(D) > 0.45 ? "oklch(0.15 0 0)" : "oklch(0.98 0 0)";
    Object.assign(vars, {
      "--primary": D, "--primary-foreground": fg, "--ring": D,
      "--sidebar-primary": D, "--sidebar-primary-foreground": fg,
      "--progress-fill": D, "--progress-glow": mix(D, 55, "transparent"),
    });
  }
  return { vars, sidebarLight, fundoDark };
}

export function normLayers(v: unknown): Layers {
  let o: Partial<Layers> = {};
  try { o = (typeof v === "string" ? JSON.parse(v) : v) ?? {}; } catch { o = {}; }
  const cin = (o.custom ?? {}) as CustomColors;
  const custom: CustomColors = {};
  if (hex(cin.sidebar)) custom.sidebar = hex(cin.sidebar);
  if (hex(cin.fundo)) custom.fundo = hex(cin.fundo);
  if (hex(cin.destaque)) custom.destaque = hex(cin.destaque);
  const l: Layers = {
    sidebar: (o.sidebar === "custom" ? (custom.sidebar ? "custom" : "tema") : SIDEBAR_IDS.includes(o.sidebar as string) ? o.sidebar : "tema") as SidebarTone,
    fundo: (o.fundo === "custom" ? (custom.fundo ? "custom" : "auto") : CONTENT_IDS.includes(o.fundo as string) ? o.fundo : "auto") as ContentTone,
  };
  if (Object.keys(custom).length) l.custom = custom;
  const b = buildCustom(l);
  if (Object.keys(b.vars).length) { l.vars = b.vars; l.sidebarLight = b.sidebarLight; l.fundoDark = b.fundoDark ?? undefined; }
  return l;
}

export const sameLayers = (a: Layers, b: Layers) =>
  a.sidebar === b.sidebar && a.fundo === b.fundo &&
  (a.custom?.sidebar ?? "") === (b.custom?.sidebar ?? "") && (a.custom?.fundo ?? "") === (b.custom?.fundo ?? "") &&
  (a.custom?.destaque ?? "") === (b.custom?.destaque ?? "");

/** Cores para a miniatura [sidebar, conteúdo, card, destaque] de qualquer combinação. */
export function previewOf(l: Layers): [string, string, string, string] {
  const c = l.custom ?? {};
  const sb = l.sidebar === "custom" && c.sidebar ? c.sidebar : (SIDEBAR_TONES.find((t) => t.id === l.sidebar)?.swatch ?? "var(--sidebar)");
  const tone = CONTENT_TONES.find((t) => t.id === l.fundo);
  let bg: string, card: string;
  if (l.fundo === "custom" && c.fundo) {
    bg = c.fundo; card = luminance(c.fundo) < 0.3 ? mix(c.fundo, 86, "white") : luminance(c.fundo) > 0.9 ? "oklch(1 0 0)" : mix(c.fundo, 45, "white");
  } else {
    bg = tone?.swatch ?? "var(--background)";
    card = l.fundo === "auto" ? "var(--card)" : tone?.dark ? (l.fundo === "preto" ? "oklch(0.17 0 0)" : "oklch(0.245 0.005 260)") : "oklch(1 0 0)";
  }
  return [sb, bg, card, c.destaque ?? "var(--primary)"];
}

/** Avisos de legibilidade do Personalizado (só quando dá para medir: cores hex). */
export function customWarnings(l: Layers): string[] {
  const c = l.custom ?? {};
  const out: string[] = [];
  const S = l.sidebar === "custom" ? c.sidebar : undefined;
  const F = l.fundo === "custom" ? c.fundo : undefined;
  const D = c.destaque;
  if (S && F && contrast(S, F) < 1.25) out.push("Sidebar e fundo ficaram quase da mesma cor — o menu não se destaca da área de trabalho.");
  if (D && F && contrast(D, F) < 2.5) out.push("O destaque some no fundo: botões e links ficam pouco visíveis.");
  if (D && S && contrast(D, S) < 2.5) out.push("O destaque some na sidebar: o item ativo do menu fica pouco visível.");
  return out;
}

/** Aplica no <html>. Deve rodar ANTES de syncDark (o fundo pode forçar claro/escuro). */
export function applyLayers(l: Layers) {
  if (typeof document === "undefined") return;
  const el = document.documentElement;
  const b = buildCustom(l);
  for (const v of CUSTOM_VARS) el.style.removeProperty(v);
  for (const [k, v] of Object.entries(b.vars)) el.style.setProperty(k, v);
  if (l.sidebar === "tema") el.removeAttribute("data-sidebar-tone"); else el.setAttribute("data-sidebar-tone", l.sidebar);
  if (l.fundo === "auto") el.removeAttribute("data-fundo"); else el.setAttribute("data-fundo", l.fundo);
  el.toggleAttribute("data-sidebar-light", b.sidebarLight);
  el.toggleAttribute("data-fundo-dark", l.fundo === "custom" && b.fundoDark === true);
  syncDark();
}
