-- Follow-up = mensagem programada (como no CRM Solvenza): a equipe escreve agora e o sistema manda no horário.
-- Quem envia é a rotina ia-rotinas (cron da VPS a cada 5 min), pelo número da conversa (WhatsApp por QR).
create table if not exists public.wa_programadas (
  id uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references public.wa_conversas(id) on delete cascade,
  contato_id uuid references public.crm_contatos(id) on delete set null,
  texto text not null check (length(trim(texto)) between 1 and 4000),
  enviar_em timestamptz not null,
  status text not null default 'pendente' check (status in ('pendente', 'enviada', 'cancelada', 'erro')),
  erro text,
  enviada_em timestamptz,
  criado_por uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists wa_programadas_pendentes on public.wa_programadas (enviar_em) where status = 'pendente';
create index if not exists wa_programadas_conversa on public.wa_programadas (conversa_id, enviar_em desc);

alter table public.wa_programadas enable row level security;
revoke all on public.wa_programadas from anon;
grant select, insert, update on public.wa_programadas to authenticated;
drop policy if exists wa_programadas_ler on public.wa_programadas;
create policy wa_programadas_ler on public.wa_programadas for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists wa_programadas_criar on public.wa_programadas;
create policy wa_programadas_criar on public.wa_programadas for insert to authenticated
  with check (public.crm_pode(auth.uid()) and criado_por = auth.uid() and status = 'pendente');
-- a equipe só cancela (o envio é da rotina, com a service role)
drop policy if exists wa_programadas_cancelar on public.wa_programadas;
create policy wa_programadas_cancelar on public.wa_programadas for update to authenticated
  using (public.crm_pode(auth.uid()) and status = 'pendente') with check (status = 'cancelada');
