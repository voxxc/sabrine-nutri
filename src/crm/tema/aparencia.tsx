// Aparência do CRM (igual ao CRM Solvenza): tema de cores, destaque do Preto, camadas (sidebar/fundo/
// personalizado), estilo da interface e modo claro/escuro + "Minhas combinações" e dados do Meu perfil.
// Aplica atributos no <html> SÓ enquanto o CRM está aberto (o NeuroPaladar não é afetado) e salva por
// usuário em crm_preferencias (e no navegador, para abrir já com a aparência certa).
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { crm } from '../crmClient';
import { applyTheme, DEFAULT_THEME, THEME_IDS, type ThemeId } from './themes';
import { ACCENT_IDS, applyAccent, DEFAULT_ACCENT, type AccentId } from './accents';
import { applyStyle, DEFAULT_STYLE, STYLE_IDS, type StyleId } from './ui-styles';
import { applyMode, DEFAULT_MODE, type UiMode } from './ui-mode';
import { applyLayers, CUSTOM_VARS, INITIAL_LAYERS, normLayers, type Layers, type SavedCombo } from './theme-layers';

export type Prefs = { avatar_url: string | null; nascimento: string | null; contato_emergencia: string | null };
type Ctx = {
  tema: ThemeId; setTema: (t: ThemeId) => void;
  destaque: AccentId; setDestaque: (a: AccentId) => void;
  camadas: Layers; setCamadas: (l: Layers) => void;
  estilo: StyleId; setEstilo: (s: StyleId) => void;
  modo: UiMode; setModo: (m: UiMode) => void;
  combos: SavedCombo[]; setCombos: (c: SavedCombo[]) => Promise<boolean>;
  prefs: Prefs; salvarPrefs: (p: Partial<Prefs>) => Promise<boolean>;
};
const C = createContext<Ctx | null>(null);
export const useAparencia = () => {
  const c = useContext(C);
  if (!c) throw new Error('useAparencia fora do AparenciaProvider');
  return c;
};

const LS = 'crm-aparencia-v2'; // v2: padrão passou a ser o tema NeuroPaladar
type Salvo = { tema: ThemeId; destaque: AccentId; camadas: Layers; estilo: StyleId; modo: UiMode };
const lerLocal = (): Salvo => {
  try {
    const o = JSON.parse(localStorage.getItem(LS) ?? 'null');
    if (o) return { tema: o.tema, destaque: o.destaque, camadas: normLayers(o.camadas), estilo: o.estilo, modo: o.modo };
  } catch { /* sem nada salvo */ }
  return { tema: DEFAULT_THEME, destaque: DEFAULT_ACCENT, camadas: normLayers(INITIAL_LAYERS), estilo: DEFAULT_STYLE, modo: DEFAULT_MODE };
};

const limparHtml = () => {
  const el = document.documentElement;
  for (const a of ['data-theme', 'data-accent', 'data-sidebar-tone', 'data-fundo', 'data-sidebar-light', 'data-fundo-dark', 'data-style']) el.removeAttribute(a);
  el.classList.remove('dark');
  for (const v of CUSTOM_VARS) el.style.removeProperty(v);
};

export const AparenciaProvider = ({ userId, children }: { userId: string; children: ReactNode }) => {
  const ini = useRef(lerLocal()).current;
  const [tema, setTemaS] = useState<ThemeId>(ini.tema);
  const [destaque, setDestaqueS] = useState<AccentId>(ini.destaque);
  const [camadas, setCamadasS] = useState<Layers>(ini.camadas);
  const [estilo, setEstiloS] = useState<StyleId>(ini.estilo);
  const [modo, setModoS] = useState<UiMode>(ini.modo);
  const [combos, setCombosS] = useState<SavedCombo[]>([]);
  const [prefs, setPrefs] = useState<Prefs>({ avatar_url: null, nascimento: null, contato_emergencia: null });
  const carregado = useRef(false);
  const salvarTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // aplica no <html> (e tira tudo ao sair do CRM)
  useEffect(() => {
    applyTheme(tema);
    applyAccent(tema === 'preto' ? destaque : '');
    applyStyle(estilo);
    applyMode(modo);
    applyLayers(camadas); // depois do modo: o fundo pode forçar claro/escuro
    localStorage.setItem(LS, JSON.stringify({ tema, destaque, camadas: { sidebar: camadas.sidebar, fundo: camadas.fundo, custom: camadas.custom }, estilo, modo }));
  }, [tema, destaque, camadas, estilo, modo]);
  useEffect(() => () => limparHtml(), []);

  // carrega do banco
  useEffect(() => {
    void crm.from('crm_preferencias').select('*').eq('user_id', userId).maybeSingle().then(({ data }: { data: Record<string, unknown> | null }) => {
      if (data) {
        if (THEME_IDS.includes(data.tema as ThemeId)) setTemaS(data.tema as ThemeId);
        if (ACCENT_IDS.includes(data.destaque as AccentId)) setDestaqueS(data.destaque as AccentId);
        if (STYLE_IDS.includes(data.estilo as StyleId)) setEstiloS(data.estilo as StyleId);
        if (data.modo === 'light' || data.modo === 'dark') setModoS(data.modo);
        if (data.camadas) setCamadasS(normLayers(data.camadas));
        if (Array.isArray(data.combinacoes)) setCombosS((data.combinacoes as SavedCombo[]).filter((c) => c?.id && c?.layers));
        setPrefs({ avatar_url: (data.avatar_url as string) ?? null, nascimento: (data.nascimento as string) ?? null, contato_emergencia: (data.contato_emergencia as string) ?? null });
      }
      carregado.current = true;
    });
  }, [userId]);

  const gravar = useCallback(async (patch: Record<string, unknown>) => {
    const { error } = await crm.from('crm_preferencias').upsert({ user_id: userId, ...patch }, { onConflict: 'user_id' });
    return !error;
  }, [userId]);

  // aparência: salva no banco um instante depois da última mudança
  useEffect(() => {
    if (!carregado.current) return;
    if (salvarTimer.current) clearTimeout(salvarTimer.current);
    salvarTimer.current = setTimeout(() => {
      void gravar({ tema, destaque, estilo, modo, camadas: { sidebar: camadas.sidebar, fundo: camadas.fundo, custom: camadas.custom } });
    }, 600);
  }, [tema, destaque, camadas, estilo, modo, gravar]);

  const value: Ctx = {
    tema, setTema: setTemaS,
    destaque, setDestaque: setDestaqueS,
    camadas, setCamadas: (l) => setCamadasS(normLayers(l)),
    estilo, setEstilo: setEstiloS,
    modo, setModo: setModoS,
    combos,
    setCombos: async (c) => { setCombosS(c); return gravar({ combinacoes: c }); },
    prefs,
    salvarPrefs: async (p) => { setPrefs((x) => ({ ...x, ...p })); return gravar(p); },
  };
  return <C.Provider value={value}>{children}</C.Provider>;
};
