-- CRM da Sabrine Nutri · documentos do contato (aba Documentos da ficha lateral, como no CRM Solvenza)
create table if not exists public.crm_documentos (
  id uuid primary key default gen_random_uuid(),
  contato_id uuid not null references public.crm_contatos(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 200),
  caminho text not null unique,          -- bucket crm-documentos (privado)
  tamanho bigint,
  mime text,
  enviado_por uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists crm_documentos_contato on public.crm_documentos (contato_id, created_at desc);
alter table public.crm_documentos enable row level security;

drop policy if exists crm_documentos_ler on public.crm_documentos;
create policy crm_documentos_ler on public.crm_documentos for select to authenticated using (public.crm_pode(auth.uid()));
drop policy if exists crm_documentos_incluir on public.crm_documentos;
create policy crm_documentos_incluir on public.crm_documentos for insert to authenticated
  with check (public.crm_pode(auth.uid()) and enviado_por = auth.uid());
drop policy if exists crm_documentos_apagar on public.crm_documentos;
create policy crm_documentos_apagar on public.crm_documentos for delete to authenticated
  using (public.crm_pode(auth.uid()) and (enviado_por = auth.uid() or public.np_e_admin(auth.uid())));
revoke all on public.crm_documentos from anon;
grant select, insert, delete on public.crm_documentos to authenticated;

insert into storage.buckets (id, name, public, file_size_limit)
values ('crm-documentos', 'crm-documentos', false, 26214400)
on conflict (id) do nothing;

drop policy if exists crm_documentos_arq_ler on storage.objects;
create policy crm_documentos_arq_ler on storage.objects for select to authenticated
  using (bucket_id = 'crm-documentos' and public.crm_pode(auth.uid()));
drop policy if exists crm_documentos_arq_incluir on storage.objects;
create policy crm_documentos_arq_incluir on storage.objects for insert to authenticated
  with check (bucket_id = 'crm-documentos' and public.crm_pode(auth.uid()));
drop policy if exists crm_documentos_arq_apagar on storage.objects;
create policy crm_documentos_arq_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'crm-documentos' and public.crm_pode(auth.uid()) and (owner = auth.uid() or public.np_e_admin(auth.uid())));
