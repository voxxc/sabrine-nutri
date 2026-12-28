-- Treino da IA de atendimento (27/12/2026)
-- 1) ia_treino_consultas: consultas que a IA marca no Simulador. Ficam FORA de crm_consultas de propósito:
--    não criam paciente, não entram no Dashboard e não ocupam horário para as famílias de verdade.
--    A Agenda só as desenha por cima, com a etiqueta "Teste". Quem grava é a função ia-atendente.
-- 2) ia_licoes: "essa resposta ficou ruim, o certo era assim". A IA segue no simulador e no atendimento de verdade.

create table if not exists public.ia_treino_consultas (
  id uuid primary key default gen_random_uuid(),
  sessao uuid not null,
  crianca_nome text,
  inicio timestamptz not null,
  duracao_min int not null default 60 check (duracao_min between 10 and 480),
  tipo text not null default 'primeira' check (tipo in ('primeira', 'retorno', 'avaliacao', 'outra')),
  status text not null default 'agendada' check (status in ('agendada', 'cancelada')),
  confirmada_em timestamptz,
  confirmacao_enviada_em timestamptz,
  criado_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists ia_treino_consultas_inicio on public.ia_treino_consultas (inicio);
create index if not exists ia_treino_consultas_sessao on public.ia_treino_consultas (sessao);
alter table public.ia_treino_consultas enable row level security;
revoke all on public.ia_treino_consultas from anon;
drop policy if exists ia_treino_ler on public.ia_treino_consultas;
create policy ia_treino_ler on public.ia_treino_consultas for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists ia_treino_apagar on public.ia_treino_consultas;
create policy ia_treino_apagar on public.ia_treino_consultas for delete to authenticated using (public.crm_pode(auth.uid()));

create table if not exists public.ia_licoes (
  id uuid primary key default gen_random_uuid(),
  pergunta text not null check (length(pergunta) between 1 and 1500),
  resposta_ruim text check (length(resposta_ruim) <= 1500),
  certo text not null check (length(certo) between 1 and 2000),
  ativa boolean not null default true,
  criado_por uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.ia_licoes enable row level security;
revoke all on public.ia_licoes from anon;
drop policy if exists ia_licoes_ler on public.ia_licoes;
create policy ia_licoes_ler on public.ia_licoes for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists ia_licoes_escrever on public.ia_licoes;
create policy ia_licoes_escrever on public.ia_licoes for all to authenticated
  using (public.np_e_admin(auth.uid())) with check (public.np_e_admin(auth.uid()));

revoke all on public.ia_treino_consultas, public.ia_licoes from authenticated;
grant select, delete on public.ia_treino_consultas to authenticated;
grant select, insert, update, delete on public.ia_licoes to authenticated;
grant all on public.ia_treino_consultas, public.ia_licoes to service_role;
