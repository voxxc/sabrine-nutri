// Dados de exemplo (anúncios inventados) para ver Meta Ads, Google Ads e Dashboard preenchidos antes de haver conta.
// Liga/desliga por navegador. Ligado, estas telas leem SÓ os dados inventados (./dados) e nada é gravado no servidor;
// desligado, este arquivo não interfere em nada. Tudo que é inventado tem id começando por "demo-".
import { np } from '@/terapia/npClient';

const CHAVE = 'crm-dados-exemplo';
export const demoLigado = (() => { try { return localStorage.getItem(CHAVE) === '1'; } catch { return false; } })();
/** Troca e recarrega a página: assim nenhum número de um lado sobra na tela do outro. */
export const trocarDemo = (ligar: boolean) => {
  try { if (ligar) localStorage.setItem(CHAVE, '1'); else localStorage.removeItem(CHAVE); } catch { /* sem storage */ }
  const p = new URLSearchParams(window.location.search);
  if (p.get('ficha')?.startsWith('demo-')) p.delete('ficha');
  const q = p.toString();
  window.location.replace(`${window.location.pathname}${q ? `?${q}` : ''}`);
};

/** Telas que mostram os dados de exemplo (as outras continuam com os dados de verdade). */
export const telaDeAnuncio = (caminho = window.location.pathname) => /^\/crm\/?$|^\/crm\/(meta-ads|google-ads)(\/|$)/.test(caminho);

export type Op = [metodo: string, args: unknown[]];
const temDemo = (v: unknown) => { try { return (JSON.stringify(v) ?? '').includes('demo-'); } catch { return false; } };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-/i;
/** A consulta aponta para um registro de verdade (ex.: ficha real aberta pelo link)? */
const apontaReal = (ops: Op[]) => ops.some(([m, a]) => (m === 'eq' && (a[0] === 'id' || a[0] === 'contato_id') && UUID.test(String(a[1])))
  || ((m === 'insert' || m === 'upsert') && UUID.test(String((a[0] as { contato_id?: string } | undefined)?.contato_id ?? ''))));
const DO_EXEMPLO = /^(gads_|meta_|crm_(contatos|consultas|custos)$)/;
const paraDemo = (tabela: string, ops: Op[]) => ops.some(([, a]) => temDemo(a)) || (telaDeAnuncio() && DO_EXEMPLO.test(tabela) && !apontaReal(ops));

const NADA = { message: 'Isto é um dado de exemplo: nada é gravado.' };

/** Consulta anotada: só na hora de executar decide se vai para o banco ou para os dados de exemplo. */
const anotar = (tabela: string, ops: Op[]): unknown => new Proxy({}, {
  get: (_t, k) => {
    if (typeof k !== 'string') return undefined;
    if (k === 'then') {
      const executar = async () => {
        if (paraDemo(tabela, ops)) return (await import('./dados')).consultar(tabela, ops);
        let q = np.from(tabela);
        for (const [m, a] of ops) q = q[m](...a);
        return await q;
      };
      return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => executar().then(ok, ko);
    }
    return (...args: unknown[]) => anotar(tabela, [...ops, [k, args]]);
  },
});

/** O cliente do CRM com os dados de exemplo ligados. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const clienteComDemo = (): any => new Proxy(np, {
  get(alvo, k) {
    if (k === 'from') return (tabela: string) => anotar(tabela, []);
    if (k === 'rpc') return (nome: string, args: unknown) => (temDemo(args) ? Promise.resolve({ data: null, error: NADA }) : alvo.rpc(nome, args));
    if (k === 'storage') {
      return { from: (b: string) => {
        const s = alvo.storage.from(b);
        return new Proxy(s, { get: (st, m) => (...a: unknown[]) => (temDemo(a) ? Promise.resolve({ data: null, error: NADA }) : st[m](...a)) });
      } };
    }
    const v = alvo[k];
    return typeof v === 'function' ? v.bind(alvo) : v;
  },
});

/** Resposta de exemplo para uma função do servidor (ou null: a chamada é de verdade). */
export const funcaoDemo = async (nome: string, body: Record<string, unknown>): Promise<{ data?: unknown; error?: string } | null> => {
  if (!demoLigado) return null;
  if (!temDemo(body) && !(telaDeAnuncio() && /^(meta-ads|google-ads|meta-leads)$/.test(nome))) return null;
  return (await import('./dados')).funcao(nome, body);
};
