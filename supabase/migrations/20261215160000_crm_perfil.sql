-- CRM da Sabrine Nutri · Meu perfil (15/12/2026), igual ao do CRM Solvenza:
-- dados pessoais (foto, nascimento, contato de emergência) e a aparência (tema de cores, destaque,
-- camadas da sidebar/fundo, personalizado, minhas combinações, estilo e modo claro/escuro).

create table if not exists public.crm_preferencias (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tema text not null default 'solvenza',
  destaque text not null default 'cobre',
  camadas jsonb,                                 -- {sidebar, fundo, custom}
  estilo text not null default 'ramp',
  modo text not null default 'light' check (modo in ('light', 'dark')),
  combinacoes jsonb not null default '[]'::jsonb,
  avatar_url text,
  nascimento date,
  contato_emergencia text,
  updated_at timestamptz not null default now()
);
drop trigger if exists crm_preferencias_updated_at on public.crm_preferencias;
create trigger crm_preferencias_updated_at before update on public.crm_preferencias
  for each row execute function public.update_updated_at_column();

alter table public.crm_preferencias enable row level security;
drop policy if exists crm_pref_ler on public.crm_preferencias;
create policy crm_pref_ler on public.crm_preferencias for select to authenticated using (user_id = auth.uid() or public.crm_pode(auth.uid()));
drop policy if exists crm_pref_criar on public.crm_preferencias;
create policy crm_pref_criar on public.crm_preferencias for insert to authenticated with check (user_id = auth.uid());
drop policy if exists crm_pref_editar on public.crm_preferencias;
create policy crm_pref_editar on public.crm_preferencias for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- trocar o próprio nome (np_perfis só a administração edita)
create or replace function public.crm_meu_nome(_nome text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if length(trim(coalesce(_nome, ''))) < 2 then raise exception 'Informe o nome completo.'; end if;
  update public.np_perfis set nome = left(trim(_nome), 120) where user_id = auth.uid();
end $$;
revoke all on function public.crm_meu_nome(text) from public;
grant execute on function public.crm_meu_nome(text) to authenticated;

-- fotos de perfil (públicas, cada um mexe só na própria pasta)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
drop policy if exists avatars_ler on storage.objects;
create policy avatars_ler on storage.objects for select using (bucket_id = 'avatars');
drop policy if exists avatars_enviar on storage.objects;
create policy avatars_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists avatars_trocar on storage.objects;
create policy avatars_trocar on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists avatars_apagar on storage.objects;
create policy avatars_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
