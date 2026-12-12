import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { np, type NpPerfil } from './npClient';

type Ctx = {
  user: User | null;
  session: Session | null;
  perfil: NpPerfil | null;
  loading: boolean;
  ehAdmin: boolean;
  ehEquipe: boolean;
  ehProfissional: boolean;
  ehFamilia: boolean;
  signIn: (email: string, senha: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  recarregar: () => Promise<void>;
};

const NpAuthContext = createContext<Ctx | undefined>(undefined);

export const NpAuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [perfil, setPerfil] = useState<NpPerfil | null>(null);
  const [loading, setLoading] = useState(true);

  const carregarPerfil = useCallback(async (uid: string) => {
    const { data } = await np.from('np_perfis').select('*').eq('user_id', uid).maybeSingle();
    setPerfil((data as NpPerfil | null) ?? null);
    setLoading(false);
  }, []);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      setUser(s?.user ?? null);
      if (s?.user) setTimeout(() => void carregarPerfil(s.user.id), 0);
      else {
        setPerfil(null);
        setLoading(false);
      }
    });
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      setSession(s);
      setUser(s?.user ?? null);
      if (s?.user) void carregarPerfil(s.user.id);
      else setLoading(false);
    });
    return () => subscription.unsubscribe();
  }, [carregarPerfil]);

  const signIn = async (email: string, senha: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha });
    if (error) return { error: 'E-mail ou senha incorretos.' };
    // acesso só para quem tem perfil ativo no NeuroPaladar (as contas são de todo o Vouti)
    const { data: p } = await np.from('np_perfis').select('*').eq('user_id', data.user.id).maybeSingle();
    if (!p) {
      await supabase.auth.signOut({ scope: 'local' });
      return { error: 'Esta conta não tem acesso ao NeuroPaladar. Use o link de convite que a nutricionista enviou.' };
    }
    if ((p as NpPerfil).status === 'bloqueado') {
      await supabase.auth.signOut({ scope: 'local' });
      return { error: 'Este acesso está bloqueado. Fale com a sua nutricionista.' };
    }
    setPerfil(p as NpPerfil);
    return { error: null };
  };

  const signOut = async () => {
    await supabase.auth.signOut({ scope: 'local' });
    setPerfil(null);
  };

  const recarregar = async () => {
    if (user) await carregarPerfil(user.id);
  };

  const papel = perfil?.status === 'ativo' ? perfil.papel : null;
  return (
    <NpAuthContext.Provider
      value={{
        user,
        session,
        perfil,
        loading,
        ehAdmin: papel === 'admin',
        ehEquipe: papel === 'admin' || papel === 'equipe',
        ehProfissional: papel === 'admin' || papel === 'profissional',
        ehFamilia: papel === 'familia',
        signIn,
        signOut,
        recarregar,
      }}
    >
      {children}
    </NpAuthContext.Provider>
  );
};

export const useNpAuth = () => {
  const ctx = useContext(NpAuthContext);
  if (!ctx) throw new Error('useNpAuth fora do NpAuthProvider');
  return ctx;
};
