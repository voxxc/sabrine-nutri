// Estilo visual da interface (preferência do usuário) — 2º eixo, independente
// do tema de COR (ver src/lib/themes.ts). O padrão é "ramp"; "classico" = sem data-style.
// As mudanças reais (cantos/sombras/bordas) vivem em src/styles.css.
export type StyleId = "classico" | "ramp" | "cohere" | "suave" | "minimalista" | "elevado";

export type StyleDef = {
  id: StyleId;
  name: string;
  desc: string;
  /** Prévia (mock): raio dos cantos + sombra CSS. */
  preview: { radius: string; shadow: string; border?: string };
};

export const STYLES: StyleDef[] = [
  {
    id: "classico",
    name: "Clássico",
    desc: "O visual de antes.",
    preview: { radius: "0.375rem", shadow: "0 1px 2px 0 rgb(0 0 0 / 0.06)" },
  },
  {
    id: "ramp",
    name: "Ramp",
    desc: "Letra leve, números em destaque. (padrão)",
    preview: { radius: "0.75rem", shadow: "none", border: "1px solid rgb(24 34 58 / 0.10)" },
  },
  {
    id: "cohere",
    name: "Cohere",
    desc: "Editorial, botões em pílula, animações leves.",
    preview: { radius: "0.875rem", shadow: "none", border: "1px solid rgb(23 23 28 / 0.14)" },
  },
  {
    id: "suave",
    name: "Suave",
    desc: "Cantos redondos e leve.",
    preview: { radius: "0.85rem", shadow: "0 4px 14px -4px rgb(0 0 0 / 0.12)" },
  },
  {
    id: "minimalista",
    name: "Minimalista",
    desc: "Plano e limpo.",
    preview: { radius: "0.25rem", shadow: "none", border: "1px solid rgb(0 0 0 / 0.08)" },
  },
  {
    id: "elevado",
    name: "Elevado",
    desc: "Cartões com profundidade.",
    preview: { radius: "0.625rem", shadow: "0 10px 24px -8px rgb(0 0 0 / 0.22)" },
  },
];

export const STYLE_IDS = STYLES.map((s) => s.id);
export const DEFAULT_STYLE: StyleId = "ramp";
/** Visual das rotas públicas (landing/login): sempre o base, sem data-style. */
export const PUBLIC_STYLE: StyleId = "classico";
export const STYLE_STORAGE_KEY = "crm-style";

/** Aplica o estilo no <html> (data-style). "classico" remove o atributo. */
export function applyStyle(id: string) {
  if (typeof document === "undefined") return;
  const el = document.documentElement;
  if (!id || id === "classico") el.removeAttribute("data-style");
  else el.setAttribute("data-style", id);
}
