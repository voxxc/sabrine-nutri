-- CRM da Sabrine Nutri · consultas e custos do Dashboard (15/12/2026)
-- Consultas = as "reuniões" do CRM Solvenza, mas com a nutricionista (Sabrine ou outra profissional da equipe).
-- Uma consulta tem UMA situação: agendada (futura ou "sem status" se já passou), realizada, faltou, cancelada.

create table if not exists public.crm_consultas (
  id uuid primary key default gen_random_uuid(),
  contato_id uuid not null references public.crm_contatos(id) on delete cascade,
  profissional_id uuid references auth.users(id) on delete set null,
  inicio timestamptz not null,
  duracao_min int not null default 60 check (duracao_min between 10 and 480),
  tipo text not null default 'primeira' check (tipo in ('primeira', 'retorno', 'avaliacao', 'outra')),
  status text not null default 'agendada' check (status in ('agendada', 'realizada', 'faltou', 'cancelada')),
  observacao text,
  criado_por uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_consultas_inicio on public.crm_consultas (inicio);
create index if not exists crm_consultas_contato on public.crm_consultas (contato_id);
drop trigger if exists crm_consultas_updated_at on public.crm_consultas;
create trigger crm_consultas_updated_at before update on public.crm_consultas
  for each row execute function public.update_updated_at_column();

alter table public.crm_consultas enable row level security;
drop policy if exists crm_consultas_ler on public.crm_consultas;
create policy crm_consultas_ler on public.crm_consultas for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists crm_consultas_criar on public.crm_consultas;
create policy crm_consultas_criar on public.crm_consultas for insert to authenticated with check (public.crm_pode(auth.uid()));
drop policy if exists crm_consultas_editar on public.crm_consultas;
create policy crm_consultas_editar on public.crm_consultas for update to authenticated using (public.crm_pode(auth.uid())) with check (public.crm_pode(auth.uid()));
drop policy if exists crm_consultas_apagar on public.crm_consultas;
create policy crm_consultas_apagar on public.crm_consultas for delete to authenticated using (public.crm_pode(auth.uid()));

-- histórico do contato: consulta marcada e mudança de situação
create or replace function public.crm_consulta_historico() returns trigger
language plpgsql security definer set search_path = public as $$
declare _txt text; _quando text;
begin
  _quando := to_char(new.inicio at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI');
  if tg_op = 'INSERT' then
    _txt := 'Consulta agendada para ' || _quando;
  elsif new.status is distinct from old.status then
    _txt := 'Consulta de ' || _quando || ': ' || case new.status when 'realizada' then 'realizada' when 'faltou' then 'não compareceu'
      when 'cancelada' then 'cancelada' else 'voltou para agendada' end;
  elsif new.inicio is distinct from old.inicio then
    _txt := 'Consulta remarcada para ' || _quando;
  else return new; end if;
  insert into public.crm_eventos (contato_id, tipo, texto, dados, autor_id)
  values (new.contato_id, 'consulta', _txt, jsonb_build_object('consulta_id', new.id, 'status', new.status), auth.uid());
  return new;
end $$;
drop trigger if exists crm_consultas_historico on public.crm_consultas;
create trigger crm_consultas_historico after insert or update on public.crm_consultas
  for each row execute function public.crm_consulta_historico();

-- custos fixos do "Investido" (gestor de tráfego, social media…): valor por mês, com início/fim
create table if not exists public.crm_custos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 60),
  valor_mensal numeric(12, 2) not null check (valor_mensal >= 0),
  inicio date not null default date_trunc('month', now())::date,
  fim date,
  created_at timestamptz not null default now()
);
alter table public.crm_custos enable row level security;
drop policy if exists crm_custos_ler on public.crm_custos;
create policy crm_custos_ler on public.crm_custos for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists crm_custos_admin on public.crm_custos;
create policy crm_custos_admin on public.crm_custos for all to authenticated using (public.np_e_admin(auth.uid())) with check (public.np_e_admin(auth.uid()));

-- olhinho do Dashboard (esconder valores em R$), por pessoa
alter table public.crm_preferencias add column if not exists ocultar_valores boolean not null default false;
