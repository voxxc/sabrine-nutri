-- CRM da Sabrine Nutri · Google Ads no modelo do CRM Solvenza (22/12/2026)
-- A função google-ads conecta pela tela de login do Google (OAuth, cliente do projeto do Google Cloud
-- da clínica), sincroniza de hora em hora e grava aqui. As telas leem só destas tabelas, nunca da API ao vivo.

-- Segredos e estado da conexão (Client ID/Secret, conta, refresh token, último sync). Só a função lê.
create table if not exists public.gads_segredos (
  nome text primary key,
  valor text not null,
  updated_at timestamptz not null default now()
);
alter table public.gads_segredos enable row level security;
revoke all on public.gads_segredos from anon, authenticated;

create table if not exists public.gads_campanhas (
  customer_id text not null, campaign_id text not null,
  name text, status text, channel text,
  hidden boolean not null default false,        -- oculta pela equipe: sai de todos os números
  updated_at timestamptz not null default now(),
  primary key (customer_id, campaign_id)
);
create table if not exists public.gads_diario (
  customer_id text not null, campaign_id text not null, campaign_name text, date date not null,
  cost numeric(12, 2) not null default 0, impressions bigint not null default 0, clicks bigint not null default 0, conversions numeric(12, 2) not null default 0,
  synced_at timestamptz not null default now(),
  primary key (customer_id, campaign_id, date)
);
create table if not exists public.gads_grupos (
  customer_id text not null, ad_group_id text not null, campaign_id text not null,
  name text, status text, type text, cpc_bid numeric(12, 2),
  updated_at timestamptz not null default now(),
  primary key (customer_id, ad_group_id)
);
create table if not exists public.gads_anuncios (
  customer_id text not null, ad_group_id text not null, ad_id text not null, campaign_id text not null,
  type text, name text, final_urls jsonb not null default '[]', headlines jsonb not null default '[]', descriptions jsonb not null default '[]',
  path1 text, path2 text, status text, ad_strength text, approval_status text, review_status text,
  policy_topics jsonb not null default '[]', primary_status text, primary_reasons jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  primary key (customer_id, ad_group_id, ad_id)
);
create table if not exists public.gads_anuncios_dia (
  customer_id text not null, campaign_id text not null, ad_group_id text not null, ad_id text not null, date date not null,
  cost numeric(12, 2) not null default 0, impressions bigint not null default 0, clicks bigint not null default 0, conversions numeric(12, 2) not null default 0,
  primary key (customer_id, ad_group_id, ad_id, date)
);
create table if not exists public.gads_palavras (
  customer_id text not null, ad_group_id text not null, criterion_id text not null, campaign_id text not null,
  text text, match_type text, negative boolean not null default false, status text, approval_status text,
  quality_score int, first_page_cpc numeric(12, 2), primary_status text, primary_reasons jsonb not null default '[]',
  updated_at timestamptz not null default now(),
  primary key (customer_id, ad_group_id, criterion_id)
);
create table if not exists public.gads_palavras_dia (
  customer_id text not null, campaign_id text not null, ad_group_id text not null, criterion_id text not null, date date not null,
  cost numeric(12, 2) not null default 0, impressions bigint not null default 0, clicks bigint not null default 0, conversions numeric(12, 2) not null default 0,
  primary key (customer_id, ad_group_id, criterion_id, date)
);
create table if not exists public.gads_termos (
  customer_id text not null, campaign_id text not null, ad_group_id text not null, search_term text not null, status text, date date not null,
  cost numeric(12, 2) not null default 0, impressions bigint not null default 0, clicks bigint not null default 0, conversions numeric(12, 2) not null default 0,
  primary key (customer_id, ad_group_id, search_term, date)
);
create table if not exists public.gads_dispositivos (
  customer_id text not null, campaign_id text not null, device text not null, date date not null,
  cost numeric(12, 2) not null default 0, impressions bigint not null default 0, clicks bigint not null default 0, conversions numeric(12, 2) not null default 0,
  primary key (customer_id, campaign_id, device, date)
);
create table if not exists public.gads_conversoes (
  customer_id text not null, conversion_action_id text not null,
  name text, status text, type text, category text, primary_for_goal boolean,
  updated_at timestamptz not null default now(),
  primary key (customer_id, conversion_action_id)
);
create table if not exists public.gads_recursos (
  customer_id text not null, level text not null check (level in ('account', 'campaign', 'ad_group')), owner_id text not null, asset_id text not null,
  campaign_id text, type text not null, text text, desc1 text, desc2 text, final_url text, status text,
  updated_at timestamptz not null default now(),
  primary key (customer_id, level, owner_id, asset_id)
);

-- RLS: a equipe do CRM lê (menos atendente, como o Meta Ads); só a administração oculta campanha.
do $$
declare t text;
begin
  foreach t in array array['gads_campanhas','gads_diario','gads_grupos','gads_anuncios','gads_anuncios_dia','gads_palavras','gads_palavras_dia','gads_termos','gads_dispositivos','gads_conversoes','gads_recursos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_ler', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.crm_pode(auth.uid()) and coalesce((select papel from public.np_perfis where user_id = auth.uid()), '''') <> ''atendente'')', t || '_ler', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
drop policy if exists gads_campanhas_ocultar on public.gads_campanhas;
create policy gads_campanhas_ocultar on public.gads_campanhas for update to authenticated
  using (public.np_e_admin(auth.uid())) with check (public.np_e_admin(auth.uid()));
revoke update on public.gads_campanhas from authenticated;
grant update (hidden) on public.gads_campanhas to authenticated;
