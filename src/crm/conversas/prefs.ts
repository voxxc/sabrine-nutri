// Preferências da conversa por USUÁRIO (menu do botão direito, 31/12/2026, trazido do Vouti CRM):
// arquivar, fixar, favoritar, marcar como não lida, silenciar, limpar e apagar.
// Store único no módulo (lista e conversa leem o mesmo estado); UI otimista: muda na hora e grava em seguida.
// Limpar/apagar NÃO apagam mensagem: só escondem da tela de quem pediu o que veio antes da hora marcada.
import { useEffect, useSyncExternalStore } from 'react';
import { crm } from '../crmClient';

export type ConversaPrefs = {
  arquivada?: boolean;
  fixada?: boolean;
  favorita?: boolean;
  nao_lida?: boolean;
  silenciada_ate?: string | null;
  limpa_em?: string | null;
  apagada_em?: string | null;
};
type Mapa = Record<string, ConversaPrefs>;

let dono: string | null = null;
let mapa: Mapa = {};
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

const carregar = async () => {
  const { data } = await crm.from('wa_conversa_prefs').select('conversa_id, arquivada, fixada, favorita, nao_lida, silenciada_ate, limpa_em, apagada_em');
  const novo: Mapa = {};
  ((data ?? []) as (ConversaPrefs & { conversa_id: string })[]).forEach(({ conversa_id, ...resto }) => { novo[conversa_id] = resto; });
  mapa = novo;
  avisar();
};

/** Silêncio ainda vale? ("Sempre" = ano 9999). */
export const estaSilenciada = (p?: ConversaPrefs) => !!p?.silenciada_ate && new Date(p.silenciada_ate).getTime() > Date.now();
export const SEMPRE = '9999-12-31T00:00:00.000Z';

export const salvarPrefs = async (conversaId: string, patch: ConversaPrefs) => {
  const antes = mapa[conversaId];
  mapa = { ...mapa, [conversaId]: { ...antes, ...patch } };
  avisar();
  const { data: u } = await crm.auth.getUser();
  const { error } = await crm.from('wa_conversa_prefs').upsert(
    { user_id: u.user?.id, conversa_id: conversaId, ...patch, updated_at: new Date().toISOString() },
    { onConflict: 'user_id,conversa_id' },
  );
  if (error) {
    mapa = { ...mapa, [conversaId]: antes ?? {} };
    avisar();
    throw error;
  }
};

export const useConversaPrefs = (uid?: string | null): Mapa => {
  useEffect(() => {
    if (!uid || uid === dono) return;
    dono = uid;
    mapa = {};
    avisar();
    void carregar();
  }, [uid]);
  return useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, () => mapa);
};

/** Para quem não é componente (contagem de não lidas no menu). */
export const prefsAtuais = () => mapa;
