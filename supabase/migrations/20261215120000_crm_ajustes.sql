-- CRM da Sabrine Nutri · ajustes do sistema (15/12/2026): IA & Transcrição, uso da API, e-mail (Resend).
-- Chaves de API ficam em crm_chaves: ninguém lê pelo navegador (só a função crm-ajustes, service role).

create table if not exists public.crm_ajustes (
  id boolean primary key default true check (id),          -- uma linha só
  stt_provedor text not null default 'deepgram' check (stt_provedor in ('deepgram', 'openai')),
  stt_modelo text not null default 'nova-3',
  stt_idioma text not null default 'pt-BR',
  ia_provedor text not null default 'gemini' check (ia_provedor in ('gemini', 'openai', 'deepseek')),
  ia_modelo text not null default 'gemini-2.5-flash',
  email_remetente text,
  email_nome text default 'Sabrine Nutri',
  updated_at timestamptz not null default now()
);
insert into public.crm_ajustes (id) values (true) on conflict do nothing;
drop trigger if exists crm_ajustes_updated_at on public.crm_ajustes;
create trigger crm_ajustes_updated_at before update on public.crm_ajustes
  for each row execute function public.update_updated_at_column();

create table if not exists public.crm_chaves (
  nome text primary key check (nome in ('deepgram', 'openai', 'gemini', 'deepseek', 'resend')),
  valor text not null,
  final text generated always as (right(valor, 4)) stored,
  testada_em timestamptz,
  teste_ok boolean,
  teste_msg text,
  updated_at timestamptz not null default now()
);

create table if not exists public.crm_ia_uso (
  id uuid primary key default gen_random_uuid(),
  provedor text not null,
  tipo text not null,            -- transcricao, resumo, sugestao…
  modelo text,
  tokens_entrada int,
  tokens_saida int,
  segundos_audio numeric(10, 1),
  custo_usd numeric(12, 6),
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists crm_ia_uso_data on public.crm_ia_uso (created_at desc);

alter table public.crm_ajustes enable row level security;
alter table public.crm_chaves enable row level security;
alter table public.crm_ia_uso enable row level security;

drop policy if exists crm_ajustes_ler on public.crm_ajustes;
create policy crm_ajustes_ler on public.crm_ajustes for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists crm_ajustes_admin on public.crm_ajustes;
create policy crm_ajustes_admin on public.crm_ajustes for update to authenticated
  using (public.np_e_admin(auth.uid())) with check (public.np_e_admin(auth.uid()));

revoke all on public.crm_chaves from anon, authenticated;

drop policy if exists crm_ia_uso_ler on public.crm_ia_uso;
create policy crm_ia_uso_ler on public.crm_ia_uso for select to authenticated using (public.np_e_admin(auth.uid()));
