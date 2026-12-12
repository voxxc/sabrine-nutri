-- NeuroPaladar · plano individual da família, vídeo no registro e pontos (04/12).

-- 1) vídeo no registro (o iPhone grava .mov; alguns Android mandam webm/3gp)
alter table public.np_registros add column if not exists video_path text;
update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp']
 where id = 'np-midia';

-- 2) "Fizemos hoje": atividade do plano individual realizada pela família
create table if not exists public.np_realizacoes (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.np_pacientes(id) on delete cascade,
  conteudo_id uuid not null references public.np_conteudos(id) on delete cascade,
  autor_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  data date not null default current_date,
  comentario text check (length(comentario) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists np_realizacoes_pac_idx on public.np_realizacoes (paciente_id, data desc);
alter table public.np_realizacoes enable row level security;

drop policy if exists np_realizacoes_select on public.np_realizacoes;
create policy np_realizacoes_select on public.np_realizacoes for select to authenticated
  using (public.np_pode_ver_paciente(paciente_id, auth.uid()));
drop policy if exists np_realizacoes_insert on public.np_realizacoes;
create policy np_realizacoes_insert on public.np_realizacoes for insert to authenticated
  with check (autor_id = auth.uid()
    and public.np_pode_ver_paciente(paciente_id, auth.uid())
    and public.np_pode_ver_conteudo(conteudo_id, auth.uid()));
-- desfazer: só o próprio autor e só no mesmo dia
drop policy if exists np_realizacoes_delete on public.np_realizacoes;
create policy np_realizacoes_delete on public.np_realizacoes for delete to authenticated
  using (autor_id = auth.uid() and created_at > now() - interval '1 day');
grant select, insert, delete on public.np_realizacoes to authenticated;

-- 3) pontos da criança (calculados, nada guardado): registro 10, com foto/vídeo +5,
--    atividade do plano 5, meta da missão atingida 30, alimento que virou seguro 50.
create or replace function public.np_pontos(_paciente uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with c as (
    select
      (select count(*) from np_registros where paciente_id = _paciente) as registros,
      (select count(*) from np_registros where paciente_id = _paciente and (foto_path is not null or video_path is not null)) as com_midia,
      (select count(*) from np_realizacoes where paciente_id = _paciente) as atividades,
      (select count(*) from np_alimentos where paciente_id = _paciente and situacao = 'seguro' and vezes_comeu >= 3) as seguros,
      (select count(*) from np_planos p join np_alimentos a on a.id = p.alimento_id
         where p.paciente_id = _paciente and p.degrau_meta is not null and a.degrau >= p.degrau_meta) as metas,
      (select count(*) from np_registros where paciente_id = _paciente and data >= current_date - 6) as reg_semana,
      (select count(*) from np_registros where paciente_id = _paciente and data >= current_date - 6 and (foto_path is not null or video_path is not null)) as midia_semana,
      (select count(*) from np_realizacoes where paciente_id = _paciente and data >= current_date - 6) as ativ_semana
  )
  select case when not public.np_pode_ver_paciente(_paciente, auth.uid()) then null else jsonb_build_object(
    'registros', registros, 'com_midia', com_midia, 'atividades', atividades, 'seguros', seguros, 'metas', metas,
    'total', registros * 10 + com_midia * 5 + atividades * 5 + metas * 30 + seguros * 50,
    'semana', reg_semana * 10 + midia_semana * 5 + ativ_semana * 5
  ) end from c
$$;
revoke all on function public.np_pontos(uuid) from public;
grant execute on function public.np_pontos(uuid) to authenticated;
