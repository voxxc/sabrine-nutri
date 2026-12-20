-- Atendimento por IA no WhatsApp (modelo do "Atendimento IA" do CRM Solvenza, adaptado).
-- Configuração POR NÚMERO (wa_canais) e POR PÚBLICO:
--   lead   = contato que está no funil do CRM;
--   outros = quem escreveu e não é contato do funil.
-- Regras (iguais às do Solvenza):
--   * desligado, ou sem persona e sem objetivo = a IA NÃO responde;
--   * lead: responde se o público estiver ligado aqui OU se a conversa estiver no modo IA;
--   * outros: só responde se a conversa estiver no modo IA (nunca automático);
--   * fora do horário (se não for 24 h): manda a mensagem de fora do horário uma vez.
-- O simulador (CRM › Simulador da IA) usa esta mesma configuração e não manda nada pelo WhatsApp.

create table if not exists public.wa_ia (
  canal_id uuid not null references public.wa_canais(id) on delete cascade,
  publico text not null check (publico in ('lead', 'outros')),
  ligada boolean not null default false,
  persona text not null default '',
  objetivo text not null default '',
  passar_humano text not null default '',
  fora_horario_msg text not null default '',
  sempre boolean not null default false,                 -- atender 24 h (ignora o horário)
  hora_ini text not null default '08:00' check (hora_ini ~ '^[0-2][0-9]:[0-5][0-9]$'),
  hora_fim text not null default '18:00' check (hora_fim ~ '^[0-2][0-9]:[0-5][0-9]$'),
  dias smallint[] not null default '{1,2,3,4,5}',        -- 0 = domingo … 6 = sábado
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (canal_id, publico)
);

alter table public.wa_ia enable row level security;
revoke all on public.wa_ia from anon;
grant select, insert, update, delete on public.wa_ia to authenticated;
drop policy if exists wa_ia_ler on public.wa_ia;
create policy wa_ia_ler on public.wa_ia for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists wa_ia_admin on public.wa_ia;
create policy wa_ia_admin on public.wa_ia for all to authenticated using (public.np_e_admin(auth.uid())) with check (public.np_e_admin(auth.uid()));

drop trigger if exists wa_ia_updated_at on public.wa_ia;
create trigger wa_ia_updated_at before update on public.wa_ia
  for each row execute function public.update_updated_at_column();

-- Interruptor por conversa (o "IA / Humano" da conversa): 'ia' = a IA atende esta conversa.
alter table public.wa_conversas
  add column if not exists modo text not null default 'humano' check (modo in ('humano', 'ia'));
