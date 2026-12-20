// WhatsApp por pessoa (modelo do CRM Solvenza): cada número tem uma titular; outras pessoas podem ser
// vinculadas (número compartilhado). Cada número da pessoa vira uma caixa própria no menu dela.
import { crm, type WaCanal } from './crmClient';

export type WaCanalPessoa = WaCanal & {
  dono_id: string | null;
  vinculada: boolean;          // número de outra titular que esta pessoa usa
  vinculados: string[];        // quem mais usa o número (além da titular)
  compartilhado: boolean;
  conversas: number;
  nav_label: string | null;    // nome do botão no menu (desta pessoa)
  assinatura: string | null;
  assinatura_ativa: boolean | null;
};

const ROMANO = ['', ' II', ' III', ' IV', ' V', ' VI', ' VII', ' VIII', ' IX', ' X'];
/** Nome do botão no menu: o que a pessoa deu, ou "Conversas", "Conversas II"… */
export const rotuloCaixa = (navLabel: string | null | undefined, i: number) => navLabel?.trim() || `Conversas${ROMANO[i] ?? ` ${i + 1}`}`;

/** Nome curto do número: nome no menu (ou do canal) + final do telefone. */
export const nomeNumero = (c: Pick<WaCanalPessoa, 'nav_label' | 'nome' | 'telefone'>) =>
  `${c.nav_label?.trim() || c.nome}${c.telefone ? ` · ${c.telefone.slice(-4)}` : ' · sem número'}`;

export type Caixa = { id: string; rotulo: string; vinculada: boolean };

/** Caixas de conversa da pessoa logada: os números dela (titular) + os compartilhados, na ordem de criação. */
export const carregarMinhasCaixas = async (uid: string): Promise<Caixa[]> => {
  const [{ data: meus }, { data: links }] = await Promise.all([
    crm.from('wa_canais').select('id, created_at').eq('dono_id', uid).in('tipo', ['evolution', 'meta']).order('created_at'),
    crm.from('wa_canal_pessoas').select('canal_id, vinculado, nav_label').eq('user_id', uid),
  ]);
  const ls = (links ?? []) as { canal_id: string; vinculado: boolean; nav_label: string | null }[];
  const vincIds = ls.filter((l) => l.vinculado).map((l) => l.canal_id);
  const { data: vinc } = vincIds.length
    ? await crm.from('wa_canais').select('id, created_at').in('id', vincIds).order('created_at')
    : { data: [] };
  const lista = [
    ...((meus ?? []) as { id: string }[]).map((c) => ({ id: c.id, vinculada: false })),
    ...((vinc ?? []) as { id: string }[]).map((c) => ({ id: c.id, vinculada: true })),
  ];
  return lista.map((c, i) => ({ ...c, rotulo: rotuloCaixa(ls.find((l) => l.canal_id === c.id)?.nav_label, i) }));
};

/** Não lidas por número (só conversas não arquivadas). */
export const naoLidasPorCanal = async (ids: string[]): Promise<Record<string, number>> => {
  if (!ids.length) return {};
  const { data } = await crm.from('wa_conversas').select('canal_id, nao_lidas').in('canal_id', ids).gt('nao_lidas', 0).eq('arquivada', false);
  const r: Record<string, number> = {};
  for (const c of (data ?? []) as { canal_id: string; nao_lidas: number }[]) r[c.canal_id] = (r[c.canal_id] ?? 0) + c.nao_lidas;
  return r;
};
