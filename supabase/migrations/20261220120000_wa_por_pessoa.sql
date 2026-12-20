-- WhatsApp por pessoa (modelo do CRM Solvenza, adaptado):
--  * cada número (wa_canais) pode ter um DONO (titular): as conversas dele viram uma caixa própria no menu dele
--    e os contatos novos que chegam por ele entram com esse dono como responsável;
--  * uma pessoa pode ter vários números (várias instâncias);
--  * número compartilhado: outra pessoa é VINCULADA ao número (vê e responde; não gera QR nem desconecta);
--  * configuração por pessoa + número (wa_canal_pessoas): nome do botão no menu e assinatura "*Nome:*" nas mensagens enviadas.
-- Canais sem dono continuam como hoje (caixa geral "Conversas").

alter table public.wa_canais
  add column if not exists dono_id uuid references auth.users(id) on delete set null;
create index if not exists wa_canais_dono on public.wa_canais (dono_id) where dono_id is not null;

create table if not exists public.wa_canal_pessoas (
  canal_id uuid not null references public.wa_canais(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  vinculado boolean not null default false,          -- true = usa número de outra titular (compartilhado)
  nav_label text check (nav_label is null or length(trim(nav_label)) between 1 and 40),
  assinatura text check (assinatura is null or length(trim(assinatura)) between 1 and 60),
  assinatura_ativa boolean,                         -- null = padrão (ligada se o número é compartilhado)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (canal_id, user_id)
);
create index if not exists wa_canal_pessoas_user on public.wa_canal_pessoas (user_id);

alter table public.wa_canal_pessoas enable row level security;
revoke all on public.wa_canal_pessoas from anon;
revoke insert, update, delete, truncate, references, trigger on public.wa_canal_pessoas from authenticated;
grant select on public.wa_canal_pessoas to authenticated;
drop policy if exists wa_canal_pessoas_ler on public.wa_canal_pessoas;
create policy wa_canal_pessoas_ler on public.wa_canal_pessoas for select to authenticated using (public.crm_pode(auth.uid()));
-- gravação só pela função wa-canais (service role), que confere quem pode o quê.

drop trigger if exists wa_canal_pessoas_updated_at on public.wa_canal_pessoas;
create trigger wa_canal_pessoas_updated_at before update on public.wa_canal_pessoas
  for each row execute function public.update_updated_at_column();
