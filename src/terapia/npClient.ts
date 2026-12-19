// Cliente do NeuroPaladar (neuropaladar.vouti.com.br).
// Reusa o Supabase Auth + banco PRINCIPAL do Vouti; as tabelas np_* não estão no types.ts
// gerado, então usamos o cliente sem tipagem só nestas consultas. O isolamento é por RLS.
import { supabase } from '@/lib/supabase';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
/** "Ver como" (admin vendo a tela de uma família): enquanto ativo, nada é gravado. */
export const somenteLeitura = { ativo: false };
const AVISO_VER_COMO = { message: 'Modo "ver como": só visualização, nada foi salvo.', code: 'VER_COMO' };
const bloqueado = (): any => {
  const res = { data: null, error: AVISO_VER_COMO, count: null };
  const p: any = new Proxy(function () { /* encadeável */ }, {
    get: (_t, k) => (k === 'then' ? (ok: any, ko: any) => Promise.resolve(res).then(ok, ko) : p),
    apply: () => p,
  });
  return p;
};
const ESCRITA = new Set(['insert', 'update', 'upsert', 'delete']);
export const np: any = new Proxy(supabase as any, {
  get(alvo, chave) {
    if (chave === 'from') {
      return (tabela: string) => {
        const b = alvo.from(tabela);
        return new Proxy(b, {
          get(bt, bk) {
            if (somenteLeitura.ativo && typeof bk === 'string' && ESCRITA.has(bk)) return () => bloqueado();
            const v = bt[bk];
            return typeof v === 'function' ? v.bind(bt) : v;
          },
        });
      };
    }
    if (chave === 'storage' && somenteLeitura.ativo) {
      return { from: (bucket: string) => {
        const b = alvo.storage.from(bucket);
        return new Proxy(b, { get: (bt: any, bk) => (['upload', 'update', 'remove', 'move', 'copy'].includes(String(bk))
          ? async () => ({ data: null, error: AVISO_VER_COMO }) : (typeof bt[bk] === 'function' ? bt[bk].bind(bt) : bt[bk])) });
      } };
    }
    const v = alvo[chave];
    return typeof v === 'function' ? v.bind(alvo) : v;
  },
});

export type NpPapel = 'admin' | 'equipe' | 'profissional' | 'atendente' | 'familia';

export type NpPerfil = {
  user_id: string;
  papel: NpPapel;
  nome: string;
  email: string | null;
  telefone: string | null;
  registro_profissional: string | null;
  status: 'ativo' | 'bloqueado';
  aceite_termo_em: string | null;
  created_at: string;
};

export const PAPEL_ROTULO: Record<NpPapel, string> = {
  admin: 'Administração',
  equipe: 'Equipe de conteúdo',
  profissional: 'Nutricionista',
  atendente: 'Atendente',
  familia: 'Família',
};

// Escada de aproximação padrão (a mesma que está no banco, np_degraus sem profissional).
export const DEGRAUS = [
  { n: 1, nome: 'Olhar', desc: 'Aceitou o alimento no mesmo ambiente, sem pedir para tirar.' },
  { n: 2, nome: 'Tocar', desc: 'Pegou, apertou ou empurrou o alimento com a mão ou o talher.' },
  { n: 3, nome: 'Cheirar', desc: 'Levou perto do nariz e sentiu o cheiro.' },
  { n: 4, nome: 'Lamber', desc: 'Encostou nos lábios ou deu uma lambida.' },
  { n: 5, nome: 'Provar', desc: 'Colocou na boca, mesmo que tenha tirado em seguida.' },
  { n: 6, nome: 'Mastigar', desc: 'Mordeu e mastigou um pedaço.' },
  { n: 7, nome: 'Comer', desc: 'Comeu a porção oferecida.' },
];

export const nomeDegrau = (n: number | null | undefined) => DEGRAUS.find((d) => d.n === n)?.nome ?? '';

// ------------------------------------------------------------------ fase 2: pacientes, missões, registros
export type NpPaciente = {
  id: string;
  profissional_id: string;
  nome: string;
  nascimento: string | null;
  alergias: string[];
  observacoes: string | null;
  ativo: boolean;
  created_at: string;
};

export type NpSituacao = 'seguro' | 'aquecimento' | 'recusa';
export type NpAlimento = {
  id: string;
  paciente_id: string;
  nome: string;
  situacao: NpSituacao;
  degrau: number;
  vezes_comeu: number;
  observacao: string | null;
  seguro_em: string | null;
  created_at: string;
};
export const SITUACAO_ROTULO: Record<NpSituacao, string> = {
  seguro: 'Seguro',
  aquecimento: 'Em aquecimento',
  recusa: 'Ainda não',
};

export type NpMissao = {
  id: string;
  paciente_id: string;
  profissional_id: string;
  titulo: string;
  objetivo: string | null;
  inicio: string | null;
  fim: string | null;
  status: 'rascunho' | 'enviado' | 'arquivado';
  enviado_em: string | null;
  alimento_id: string | null;
  degrau_meta: number | null;
  orientacao: string | null;
  o_que_dizer: string | null;
  created_at: string;
};

export type NpHumor = 'tranquilo' | 'curioso' | 'agitado' | 'recusou';
export const HUMORES: { v: NpHumor; rot: string }[] = [
  { v: 'tranquilo', rot: 'Tranquilo' },
  { v: 'curioso', rot: 'Curioso' },
  { v: 'agitado', rot: 'Agitado' },
  { v: 'recusou', rot: 'Não quis chegar perto' },
];
export const humorRotulo = (h: string | null) => HUMORES.find((x) => x.v === h)?.rot ?? '';

export type NpRegistro = {
  id: string;
  paciente_id: string;
  plano_id: string | null;
  autor_id: string;
  data: string;
  degrau: number | null;
  alimento: string | null;
  humor: NpHumor | null;
  comentario: string | null;
  foto_path: string | null;
  video_path: string | null;
  created_at: string;
};

export type NpTipoConteudo = 'estrategia' | 'receita' | 'video' | 'mesa' | 'atividade';
export const TIPO_ROTULO: Record<NpTipoConteudo, string> = {
  estrategia: 'Estratégia',
  receita: 'Receita',
  video: 'Vídeo',
  mesa: 'Guia de mesa',
  atividade: 'Brincadeira',
};
export type NpConteudo = {
  id: string;
  tipo: NpTipoConteudo;
  titulo: string;
  resumo: string | null;
  corpo: string | null;
  capa_path: string | null;
  video_path: string | null;
  faixa_min_meses: number | null;
  faixa_max_meses: number | null;
  degrau_sugerido: number | null;
  passos_adulto: string | null;
  passos_crianca: string | null;
  o_que_dizer: string | null;
  evitar: string | null;
  categoria_id: string | null;
  publicado: boolean;
  exemplo: boolean;
  updated_at: string;
};
export const CONTEUDO_CAMPOS =
  'id, tipo, titulo, resumo, corpo, capa_path, video_path, faixa_min_meses, faixa_max_meses, degrau_sugerido, passos_adulto, passos_crianca, o_que_dizer, evitar, categoria_id, publicado, exemplo, updated_at';

export type NpCategoria = { id: string; tipo: NpTipoConteudo; nome: string; ordem: number };

export const faixaEtaria = (min: number | null, max: number | null) => {
  const f = (m: number) => (m < 24 ? `${m} meses` : `${Math.floor(m / 12)} anos`);
  if (min == null && max == null) return '';
  if (min != null && max != null) return `${f(min)} a ${f(max)}`;
  return min != null ? `a partir de ${f(min)}` : `até ${f(max!)}`;
};

/** Texto com um item por linha → lista (ignora linhas vazias). */
export const linhas = (s: string | null | undefined) => (s ?? '').split('\n').map((l) => l.trim()).filter(Boolean);

export const idade = (nasc: string | null) => {
  if (!nasc) return '';
  const n = new Date(`${nasc}T12:00:00`);
  const hoje = new Date();
  let meses = (hoje.getFullYear() - n.getFullYear()) * 12 + (hoje.getMonth() - n.getMonth());
  if (hoje.getDate() < n.getDate()) meses -= 1;
  if (meses < 0) return '';
  if (meses < 24) return `${meses} ${meses === 1 ? 'mês' : 'meses'}`;
  const anos = Math.floor(meses / 12);
  return `${anos} ${anos === 1 ? 'ano' : 'anos'}`;
};

export const primeiroNome = (s: string) => s.trim().split(/\s+/)[0] ?? '';

/** Data local AAAA-MM-DD (o input type=date e a coluna date usam este formato). */
export const hojeISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const dataCurta = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
};
export const dataLonga = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
export const diasDesde = (iso: string | null) => {
  if (!iso) return null;
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  return Math.floor((Date.now() - d.getTime()) / 86400000);
};

// Arquivos do bucket privado np-midia: link assinado de 1 hora, com cache em memória.
const cacheUrl = new Map<string, { url: string; ate: number }>();
export async function urlsAssinadas(caminhos: (string | null | undefined)[]): Promise<Record<string, string>> {
  const agora = Date.now();
  const out: Record<string, string> = {};
  const faltam: string[] = [];
  for (const c of new Set(caminhos.filter(Boolean) as string[])) {
    const hit = cacheUrl.get(c);
    if (hit && hit.ate > agora) out[c] = hit.url;
    else faltam.push(c);
  }
  if (faltam.length) {
    const { data } = await np.storage.from('np-midia').createSignedUrls(faltam, 3600);
    for (const r of (data ?? []) as { path: string | null; signedUrl: string | null }[]) {
      if (r.path && r.signedUrl) {
        out[r.path] = r.signedUrl;
        cacheUrl.set(r.path, { url: r.signedUrl, ate: agora + 50 * 60 * 1000 });
      }
    }
  }
  return out;
}

/** Reduz a foto do celular (até 1280 px, JPEG) antes de enviar. */
export async function reduzirFoto(arq: File, lado = 1280): Promise<Blob> {
  const url = URL.createObjectURL(arq);
  try {
    const img = await new Promise<HTMLImageElement>((ok, falha) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => falha(new Error('Não foi possível abrir a foto.'));
      i.src = url;
    });
    const k = Math.min(1, lado / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((ok, falha) => c.toBlob((b) => (b ? ok(b) : falha(new Error('Não foi possível preparar a foto.'))), 'image/jpeg', 0.82));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const copiarTexto = async (t: string) => {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    return false;
  }
};

/** Chama a função np-contas e devolve a mensagem de erro legível quando falha. */
export async function npContas<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('np-contas', { body });
  if (error) {
    // o supabase-js esconde o JSON do erro 400; tenta recuperar a mensagem
    const ctx = (error as { context?: Response }).context;
    let msg = error.message;
    try {
      if (ctx) msg = (await ctx.json()).error ?? msg;
    } catch {
      /* mantém a mensagem original */
    }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data as T;
}

export const gerarSenha = () => {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
};

const FONTES = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500;1,600&family=Figtree:wght@400;500;600;700&display=swap';
/** Carrega Cormorant Garamond + Figtree só nas páginas do NeuroPaladar. */
export const carregarFontes = () => {
  if (document.querySelector(`link[href="${FONTES}"]`)) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = FONTES;
  document.head.appendChild(l);
};

// Modo calmo (área da família): desliga animações. Guardado só neste aparelho.
const CHAVE_CALMO = 'np_modo_calmo';
export const lerModoCalmo = () => {
  try { return localStorage.getItem(CHAVE_CALMO) === '1'; } catch { return false; }
};
export const salvarModoCalmo = (v: boolean) => {
  try { localStorage.setItem(CHAVE_CALMO, v ? '1' : '0'); } catch { /* sem armazenamento: só nesta visita */ }
};

// ------------------------------------------------------------------ vídeo do registro
export const VIDEO_MAX_MB = 50;
const VIDEO_TIPOS: Record<string, string> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/3gpp': '3gp' };
/** Tipo e extensão aceitos pelo bucket; o iPhone grava .mov e alguns Android mandam o tipo vazio. */
export const tipoDoVideo = (f: File): { tipo: string; ext: string } | null => {
  if (VIDEO_TIPOS[f.type]) return { tipo: f.type, ext: VIDEO_TIPOS[f.type] };
  const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
  const achado = Object.entries(VIDEO_TIPOS).find(([, e]) => e === ext || (ext === 'm4v' && e === 'mp4'));
  return achado ? { tipo: achado[0], ext: achado[1] } : null;
};
export const megas = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;

// ------------------------------------------------------------------ pontos (calculados no banco: np_pontos)
export type NpPontos = { total: number; semana: number; registros: number; com_midia: number; atividades: number; seguros: number; metas: number };
export const PONTOS_REGRAS = [
  { pts: 10, rot: 'cada registro da missão' },
  { pts: 5, rot: 'registro com foto ou vídeo' },
  { pts: 5, rot: 'cada atividade do plano feita' },
  { pts: 30, rot: 'meta da missão atingida' },
  { pts: 50, rot: 'alimento que virou seguro' },
];
export const NIVEIS = [
  { min: 0, nome: 'Semente' }, { min: 50, nome: 'Broto' }, { min: 150, nome: 'Muda' },
  { min: 300, nome: 'Plantinha' }, { min: 600, nome: 'Árvore' }, { min: 1000, nome: 'Pomar' },
];
export const nivelDe = (pts: number) => {
  let i = 0;
  NIVEIS.forEach((n, k) => { if (pts >= n.min) i = k; });
  const prox = NIVEIS[i + 1] ?? null;
  const pct = prox ? Math.round(((pts - NIVEIS[i].min) / (prox.min - NIVEIS[i].min)) * 100) : 100;
  return { nome: NIVEIS[i].nome, prox, falta: prox ? prox.min - pts : 0, pct };
};
export async function carregarPontos(paciente: string): Promise<NpPontos | null> {
  const { data } = await np.rpc('np_pontos', { _paciente: paciente });
  return (data as NpPontos | null) ?? null;
}
