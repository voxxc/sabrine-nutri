-- Papel "atendente" (recepção) · 18/12/2026
-- O atendente usa só o CRM: contatos, pipelines, conversas de WhatsApp, agenda e tarefas.
-- NÃO vê a parte clínica (np_pacientes, planos, registros, evolução): as regras dessas tabelas
-- usam np_e_profissional/np_pode_ver_*, que continuam só para admin e nutricionista.
-- NÃO mexe em Configurações (regras de escrita usam np_e_admin, que não muda).

-- 1) o banco aceita o papel novo
alter table public.np_perfis drop constraint np_perfis_papel_check;
alter table public.np_perfis add constraint np_perfis_papel_check
  check (papel = any (array['admin', 'equipe', 'profissional', 'familia', 'atendente']));

-- 2) quem pode usar o CRM: administração, nutricionista e atendente
create or replace function public.crm_pode(_uid uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select coalesce(public.np_papel(_uid) in ('admin', 'profissional', 'atendente'), false)
$$;

-- 3) "virar paciente": a criança só pode ficar com uma nutricionista (ou admin).
--    Antes ficava com "quem clicou"; com o atendente isso daria a ele acesso à parte clínica.
create or replace function public.crm_virar_paciente(_contato uuid) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare _c public.crm_contatos; _pac uuid; _prof uuid;
begin
  if not public.crm_pode(auth.uid()) then raise exception 'Sem acesso ao CRM.'; end if;
  select * into _c from public.crm_contatos where id = _contato for update;
  if not found then raise exception 'Contato não encontrado.'; end if;
  if _c.paciente_id is not null then return _c.paciente_id; end if;
  if coalesce(trim(_c.crianca_nome), '') = '' then raise exception 'Preencha o nome da criança antes.'; end if;
  -- a criança fica com o responsável do contato, se ele atende; senão com quem clicou, se atende
  _prof := case
    when public.np_e_profissional(_c.responsavel_id) then _c.responsavel_id
    when public.np_e_profissional(auth.uid()) then auth.uid()
  end;
  if _prof is null then
    raise exception 'Escolha uma nutricionista como responsável do contato antes de virar paciente.';
  end if;
  insert into public.np_pacientes (profissional_id, nome, nascimento, observacoes)
  values (_prof, trim(_c.crianca_nome), _c.crianca_nascimento, nullif(trim(coalesce(_c.queixa, '')), ''))
  returning id into _pac;
  update public.crm_contatos set paciente_id = _pac where id = _contato;
  return _pac;
end $$;
