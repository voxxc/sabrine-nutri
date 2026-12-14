-- CRM da Sabrine Nutri · Lead Ads da Meta (14/12/2026)
-- Quem preenche o formulário de um anúncio (Facebook/Instagram) cai sozinho no funil:
--   tempo real: webhook "leadgen" da Página → função meta-leads-webhook
--   garantia:   botão "Sincronizar" (função meta-leads) busca os leads dos formulários pela API
-- Configuração em CRM › Configurações › Anúncios da Meta (só admin). Segredos nunca vão ao navegador.

create table if not exists public.meta_conexoes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 60),
  app_id text,
  page_id text not null unique,
  page_nome text,
  verify_token text not null default encode(extensions.gen_random_bytes(18), 'hex'),
  status text not null default 'desconectado' check (status in ('desconectado', 'conectado', 'erro')),
  ultimo_erro text,
  verificado_em timestamptz,
  ultima_sincronizacao timestamptz,
  -- para onde vai o lead
  funil_id uuid references public.crm_funis(id) on delete set null,
  etapa_id uuid references public.crm_etapas(id) on delete set null,
  responsavel_id uuid references auth.users(id) on delete set null,
  criar_tarefa boolean not null default true,   -- tarefa "responder o lead" para o responsável
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists meta_conexoes_updated_at on public.meta_conexoes;
create trigger meta_conexoes_updated_at before update on public.meta_conexoes
  for each row execute function public.update_updated_at_column();

create table if not exists public.meta_segredos (
  conexao_id uuid primary key references public.meta_conexoes(id) on delete cascade,
  app_secret text,
  token text,
  updated_at timestamptz not null default now()
);

create table if not exists public.meta_leads (
  id uuid primary key default gen_random_uuid(),
  conexao_id uuid references public.meta_conexoes(id) on delete set null,
  leadgen_id text not null unique,
  form_id text,
  form_nome text,
  ad_id text,
  ad_nome text,
  campanha_id text,
  campanha_nome text,
  respostas jsonb not null default '[]'::jsonb,   -- [{campo, valor}]
  nome text,
  telefone text,
  email text,
  contato_id uuid references public.crm_contatos(id) on delete set null,
  contato_novo boolean not null default false,
  recebido_por text not null default 'webhook' check (recebido_por in ('webhook', 'sincronizacao', 'teste')),
  erro text,
  criado_em_meta timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists meta_leads_recentes on public.meta_leads (created_at desc);
create index if not exists meta_leads_contato on public.meta_leads (contato_id);

-- histórico do contato ganha o tipo "lead"
alter table public.crm_eventos drop constraint if exists crm_eventos_tipo_check;
alter table public.crm_eventos add constraint crm_eventos_tipo_check
  check (tipo in ('criado', 'etapa', 'responsavel', 'nota', 'ligacao', 'whatsapp', 'email', 'consulta', 'paciente', 'tarefa', 'lead'));

-- RLS
alter table public.meta_conexoes enable row level security;
alter table public.meta_segredos enable row level security;
alter table public.meta_leads enable row level security;

drop policy if exists meta_conexoes_ler on public.meta_conexoes;
create policy meta_conexoes_ler on public.meta_conexoes for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists meta_conexoes_admin on public.meta_conexoes;
create policy meta_conexoes_admin on public.meta_conexoes for update to authenticated
  using (public.np_e_admin(auth.uid())) with check (public.np_e_admin(auth.uid()));
revoke update on public.meta_conexoes from authenticated;
grant update (nome, funil_id, etapa_id, responsavel_id, criar_tarefa) on public.meta_conexoes to authenticated;

revoke all on public.meta_segredos from anon, authenticated;

drop policy if exists meta_leads_ler on public.meta_leads;
create policy meta_leads_ler on public.meta_leads for select to authenticated using (public.crm_pode(auth.uid()));
