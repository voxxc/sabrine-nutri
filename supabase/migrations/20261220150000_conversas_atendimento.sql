-- Conversas no modelo do inbox do CRM Solvenza (adaptado à clínica).
-- Só ACRESCENTA colunas e uma tabela; nada é apagado.
--  * responsável da conversa (sem responsável = aba "Entrada"; responder ou "Assumir" passa para quem respondeu)
--  * aberta / resolvida, transferida (aba "Transferidos" até a pessoa responder)
--  * fixar (até 3), favoritar, silenciar, etiquetas
--  * autoria da mensagem: CRM, celular, IA

alter table public.wa_conversas
  add column if not exists responsavel_id uuid references auth.users(id) on delete set null,
  add column if not exists situacao text not null default 'aberta',
  add column if not exists transferida_em timestamptz,
  add column if not exists transferida_por uuid references auth.users(id) on delete set null,
  add column if not exists fixada_em timestamptz,
  add column if not exists favorita boolean not null default false,
  add column if not exists silenciada_ate timestamptz,
  add column if not exists etiquetas text[] not null default '{}';

do $$ begin
  alter table public.wa_conversas add constraint wa_conversas_situacao_check check (situacao in ('aberta', 'resolvida'));
exception when duplicate_object then null; end $$;

create index if not exists wa_conversas_responsavel on public.wa_conversas (responsavel_id);

-- Conversas que já existem entram com a titular do número como responsável (número sem titular = Entrada).
update public.wa_conversas v set responsavel_id = c.dono_id
  from public.wa_canais c
 where c.id = v.canal_id and v.responsavel_id is null and c.dono_id is not null
   and not exists (select 1 from public.wa_canal_pessoas p where p.canal_id = c.id and p.vinculado);

alter table public.wa_mensagens add column if not exists origem text;
do $$ begin
  alter table public.wa_mensagens add constraint wa_mensagens_origem_check check (origem is null or origem in ('crm', 'celular', 'ia'));
exception when duplicate_object then null; end $$;
update public.wa_mensagens set origem = case when enviado_por is not null then 'crm' else 'celular' end
 where direcao = 'saida' and origem is null;

-- Histórico de transferências (aba Transferidos › Histórico).
create table if not exists public.wa_transferencias (
  id uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references public.wa_conversas(id) on delete cascade,
  de_id uuid references auth.users(id) on delete set null,
  para_id uuid references auth.users(id) on delete set null,
  nome text,
  created_at timestamptz not null default now()
);
create index if not exists wa_transferencias_data on public.wa_transferencias (created_at desc);
alter table public.wa_transferencias enable row level security;
revoke all on public.wa_transferencias from anon;
revoke update, delete, truncate, references, trigger on public.wa_transferencias from authenticated;
grant select, insert on public.wa_transferencias to authenticated;
drop policy if exists wa_transferencias_ler on public.wa_transferencias;
create policy wa_transferencias_ler on public.wa_transferencias for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists wa_transferencias_gravar on public.wa_transferencias;
create policy wa_transferencias_gravar on public.wa_transferencias for insert to authenticated
  with check (public.crm_pode(auth.uid()) and de_id = auth.uid());
