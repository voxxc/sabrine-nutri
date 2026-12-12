import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
  throw new Error('Faltam VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY no .env (veja .env.example).');
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { storage: localStorage, persistSession: true, autoRefreshToken: true },
});

// Sair só desta conexão: o signOut() padrão do supabase-js é 'global' e derruba o login
// em todos os aparelhos. Quem quiser derrubar tudo passa { scope: 'global' }.
const signOutOriginal = supabase.auth.signOut.bind(supabase.auth);
supabase.auth.signOut = (opcoes) => signOutOriginal({ scope: 'local', ...opcoes });
