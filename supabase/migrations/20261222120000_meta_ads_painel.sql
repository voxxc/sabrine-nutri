-- CRM da Sabrine Nutri · Meta Ads completo, no modelo do CRM Solvenza (22/12/2026)
-- Abas: Visão geral, Campanhas, Criativos, Públicos, Análise IA, Leads, GTM.
-- Filtros compartilhados: conta (conexão da Meta), período e campanha.

-- Cache das leituras da Graph API (só a função meta-ads, service role).
-- Várias pessoas com a tela aberta não multiplicam as chamadas; se a Meta limitar a cota,
-- a tela mostra a última resposta guardada.
create table if not exists public.meta_api_cache (
  chave text primary key,
  payload jsonb not null,
  buscado_em timestamptz not null default now(),
  atualizando_ate timestamptz
);
alter table public.meta_api_cache enable row level security;
revoke all on public.meta_api_cache from anon, authenticated;

-- Análises da IA (aba Análise IA) — histórico.
create table if not exists public.meta_analises (
  id uuid primary key default gen_random_uuid(),
  conexao_id uuid references public.meta_conexoes(id) on delete set null,
  periodo text,
  campanha_id text,
  campanha_nome text,
  texto text not null,
  autor text,
  criado_por uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists meta_analises_recentes on public.meta_analises (created_at desc);
alter table public.meta_analises enable row level security;
drop policy if exists meta_analises_ler on public.meta_analises;
create policy meta_analises_ler on public.meta_analises for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists meta_analises_apagar on public.meta_analises;
create policy meta_analises_apagar on public.meta_analises for delete to authenticated
  using (public.crm_pode(auth.uid()) and (criado_por = auth.uid() or public.np_e_admin(auth.uid())));
grant select, delete on public.meta_analises to authenticated;
-- quem grava é a função (service role), junto com a análise

-- GA4 (aba GTM): JSON {property_id, client_email, private_key} guardado como chave do CRM.
alter table public.crm_chaves drop constraint if exists crm_chaves_nome_check;
alter table public.crm_chaves add constraint crm_chaves_nome_check
  check (nome in ('deepgram', 'openai', 'gemini', 'deepseek', 'resend', 'ga4'));
