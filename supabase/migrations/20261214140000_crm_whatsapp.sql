-- CRM da Sabrine Nutri · WhatsApp (14/12/2026)
-- Dois tipos de canal, configurados pela tela Configurações › WhatsApp (só admin):
--   * evolution: número conectado por QR code (Evolution API própria da Sabrine, na VPS)
--   * meta:      API oficial (WhatsApp Cloud API) — App ID/Secret, token do usuário do sistema, IDs
-- Mensagens entram pelos webhooks (edge functions wa-webhook-evolution / wa-webhook-meta) e saem por
-- wa-enviar. O navegador só LÊ; quem grava conversa/mensagem é a função (service role).

-- ======================================================================= canais
create table if not exists public.wa_canais (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('evolution', 'meta')),
  nome text not null check (length(trim(nome)) between 1 and 60),
  status text not null default 'desconectado' check (status in ('desconectado', 'aguardando_qr', 'conectado', 'erro')),
  telefone text,                       -- número conectado (só dígitos)
  instancia text unique,               -- nome da instância na Evolution
  qrcode text,                         -- data URL do QR (evolution)
  meta_app_id text,
  meta_waba_id text,
  meta_phone_number_id text unique,
  meta_verify_token text not null default encode(extensions.gen_random_bytes(18), 'hex'),
  criar_contato boolean not null default true,   -- número novo que escreve vira contato no funil padrão
  padrao boolean not null default false,
  ultimo_erro text,
  verificado_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists wa_canais_um_padrao on public.wa_canais (padrao) where padrao;
drop trigger if exists wa_canais_updated_at on public.wa_canais;
create trigger wa_canais_updated_at before update on public.wa_canais
  for each row execute function public.update_updated_at_column();

-- segredos (App Secret e token da Meta). Ninguém lê pelo navegador: só a função (service role).
create table if not exists public.wa_segredos (
  canal_id uuid primary key references public.wa_canais(id) on delete cascade,
  meta_app_secret text,
  meta_token text,
  updated_at timestamptz not null default now()
);

-- ======================================================================= conversas e mensagens
create table if not exists public.wa_conversas (
  id uuid primary key default gen_random_uuid(),
  canal_id uuid not null references public.wa_canais(id) on delete cascade,
  telefone text not null,                                              -- só dígitos, com DDI
  chave text generated always as (right(regexp_replace(telefone, '\D', '', 'g'), 8)) stored,  -- tolera o 9º dígito
  nome text,                                                           -- nome do perfil do WhatsApp
  contato_id uuid references public.crm_contatos(id) on delete set null,
  ultima_mensagem text,
  ultima_em timestamptz,
  ultima_entrada_em timestamptz,                                       -- janela de 24 h da API oficial
  nao_lidas int not null default 0,
  arquivada boolean not null default false,
  created_at timestamptz not null default now(),
  unique (canal_id, chave)
);
create index if not exists wa_conversas_lista on public.wa_conversas (arquivada, ultima_em desc nulls last);
create index if not exists wa_conversas_contato on public.wa_conversas (contato_id);

create table if not exists public.wa_mensagens (
  id uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references public.wa_conversas(id) on delete cascade,
  canal_id uuid not null references public.wa_canais(id) on delete cascade,
  direcao text not null check (direcao in ('entrada', 'saida')),
  tipo text not null default 'texto' check (tipo in ('texto', 'imagem', 'audio', 'video', 'documento', 'figurinha', 'localizacao', 'contato', 'reacao', 'outro')),
  texto text,
  midia_path text,                      -- bucket wa-midia
  midia_mime text,
  midia_nome text,
  status text not null default 'enviada' check (status in ('pendente', 'enviada', 'entregue', 'lida', 'erro', 'recebida')),
  erro text,
  externo_id text,                      -- id da mensagem no WhatsApp
  enviado_por uuid references auth.users(id) on delete set null,
  criado_em_whatsapp timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists wa_mensagens_externo on public.wa_mensagens (canal_id, externo_id) where externo_id is not null;
create index if not exists wa_mensagens_conversa on public.wa_mensagens (conversa_id, created_at);

-- ======================================================================= RLS
alter table public.wa_canais enable row level security;
alter table public.wa_segredos enable row level security;
alter table public.wa_conversas enable row level security;
alter table public.wa_mensagens enable row level security;

drop policy if exists wa_canais_ler on public.wa_canais;
create policy wa_canais_ler on public.wa_canais for select to authenticated using (public.crm_pode(auth.uid()));
-- criar/configurar canal passa pela função wa-canais (valida e fala com Evolution/Meta);
-- pelo navegador o admin só ajusta nome, padrão e criar_contato
drop policy if exists wa_canais_admin on public.wa_canais;
create policy wa_canais_admin on public.wa_canais for update to authenticated
  using (public.np_e_admin(auth.uid())) with check (public.np_e_admin(auth.uid()));
revoke update on public.wa_canais from authenticated;
grant update (nome, padrao, criar_contato) on public.wa_canais to authenticated;

-- wa_segredos: sem policy = ninguém pelo navegador
revoke all on public.wa_segredos from anon, authenticated;

drop policy if exists wa_conversas_ler on public.wa_conversas;
create policy wa_conversas_ler on public.wa_conversas for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists wa_conversas_editar on public.wa_conversas;
create policy wa_conversas_editar on public.wa_conversas for update to authenticated
  using (public.crm_pode(auth.uid())) with check (public.crm_pode(auth.uid()));
revoke update on public.wa_conversas from authenticated;
grant update (contato_id, nao_lidas, arquivada) on public.wa_conversas to authenticated;

drop policy if exists wa_mensagens_ler on public.wa_mensagens;
create policy wa_mensagens_ler on public.wa_mensagens for select to authenticated using (public.crm_pode(auth.uid()));

-- ======================================================================= mídia
insert into storage.buckets (id, name, public, file_size_limit)
values ('wa-midia', 'wa-midia', false, 104857600)
on conflict (id) do nothing;

drop policy if exists wa_midia_ler on storage.objects;
create policy wa_midia_ler on storage.objects for select to authenticated
  using (bucket_id = 'wa-midia' and public.crm_pode(auth.uid()));

-- ======================================================================= histórico do contato
-- mensagem trocada com um contato do CRM conta como interação (sem poluir o histórico com cada mensagem:
-- só a 1ª de cada dia e direção entra como evento)
create or replace function public.wa_mensagem_no_historico() returns trigger
language plpgsql security definer set search_path = public as $$
declare _contato uuid;
begin
  select contato_id into _contato from public.wa_conversas where id = new.conversa_id;
  if _contato is null or new.tipo = 'reacao' then return new; end if;
  if exists (
    select 1 from public.wa_mensagens m
    where m.conversa_id = new.conversa_id and m.direcao = new.direcao and m.id <> new.id
      and m.created_at >= date_trunc('day', now())
  ) then return new; end if;
  insert into public.crm_eventos (contato_id, tipo, texto, dados, autor_id)
  values (_contato, 'whatsapp',
          case when new.direcao = 'entrada' then 'Mensagem recebida: ' else 'Mensagem enviada: ' end
            || coalesce(left(new.texto, 140), '[' || new.tipo || ']'),
          jsonb_build_object('mensagem_id', new.id, 'conversa_id', new.conversa_id), new.enviado_por);
  return new;
end $$;
drop trigger if exists wa_mensagens_historico on public.wa_mensagens;
create trigger wa_mensagens_historico after insert on public.wa_mensagens
  for each row execute function public.wa_mensagem_no_historico();
