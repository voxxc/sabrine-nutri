// Temas de cor da interface. O padrão é "solvenza" (sem data-theme no <html>).
// Copiado do CRM Solvenza. Valores só para PREVIEW; as cores reais vivem em crm-temas.css.
export type ThemeId =
  | "neuropaladar" | "solvenza" | "floresta" | "oceano" | "vinho"
  | "ametista" | "grafite" | "esmeralda" | "pordosol"
  | "onix" | "carbono" | "meianoite" | "preto" | "firecrawl" | "shadcn" | "cohere";

export type ThemeDef = {
  id: ThemeId;
  name: string;
  /** cores aproximadas p/ o swatch: [sidebar/primary, accent] */
  swatch: [string, string];
};

export const THEMES: ThemeDef[] = [
  { id: "neuropaladar", name: "NeuroPaladar (padrão)", swatch: ["#3A4431", "#B9C4A4"] },
  { id: "solvenza", name: "Solvenza", swatch: ["oklch(0.26 0.06 260)", "oklch(0.62 0.13 40)"] },
  { id: "floresta", name: "Floresta", swatch: ["oklch(0.30 0.06 150)", "oklch(0.62 0.14 150)"] },
  { id: "oceano", name: "Oceano", swatch: ["oklch(0.30 0.07 240)", "oklch(0.62 0.13 230)"] },
  { id: "vinho", name: "Vinho", swatch: ["oklch(0.30 0.09 18)", "oklch(0.60 0.16 12)"] },
  { id: "ametista", name: "Ametista", swatch: ["oklch(0.31 0.09 300)", "oklch(0.58 0.15 300)"] },
  { id: "grafite", name: "Grafite", swatch: ["oklch(0.32 0.015 260)", "oklch(0.66 0.13 75)"] },
  { id: "esmeralda", name: "Esmeralda", swatch: ["oklch(0.30 0.06 175)", "oklch(0.62 0.13 168)"] },
  { id: "pordosol", name: "Pôr do sol", swatch: ["oklch(0.31 0.08 275)", "oklch(0.64 0.16 55)"] },
  { id: "onix", name: "Ônix", swatch: ["oklch(0.18 0.004 260)", "oklch(0.72 0.12 85)"] },
  { id: "carbono", name: "Carbono", swatch: ["oklch(0.18 0.004 260)", "oklch(0.57 0.20 25)"] },
  { id: "meianoite", name: "Meia-noite", swatch: ["oklch(0.18 0.004 260)", "oklch(0.62 0.15 240)"] },
  { id: "preto", name: "Preto (OLED)", swatch: ["oklch(0 0 0)", "oklch(0.16 0 0)"] },
  { id: "firecrawl", name: "Firecrawl", swatch: ["oklch(0.26 0.006 60)", "oklch(0.67 0.20 42)"] },
  { id: "shadcn", name: "shadcn/ui", swatch: ["oklch(0.205 0 0)", "oklch(0.92 0 0)"] },
  { id: "cohere", name: "Cohere", swatch: ["oklch(0.319 0.058 178.9)", "oklch(0.725 0.172 33.9)"] },
];

export const THEME_IDS = THEMES.map((t) => t.id);
export const DEFAULT_THEME: ThemeId = "neuropaladar";
export const THEME_STORAGE_KEY = "crm-theme";

/** Aplica o tema no <html> (data-theme). "solvenza" remove o atributo. */
export function applyTheme(id: string) {
  if (typeof document === "undefined") return;
  const el = document.documentElement;
  if (!id || id === "solvenza") el.removeAttribute("data-theme");
  else el.setAttribute("data-theme", id);
}
