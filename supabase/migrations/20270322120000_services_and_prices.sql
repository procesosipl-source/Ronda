-- Semana 22 — Prestaciones y tarifario con vigencias.
-- Reglas 1, 2, 3, 6, 7 y 11 de CLAUDE.md. Decisiones del 23/12/2026 (ADR 0020):
--   · Prestaciones: catálogo de cada institución (lo que se factura), con código opcional y unidad.
--   · Tarifario: precio de una prestación para una obra social, vigente desde una fecha. Cambiar un precio
--     cierra el anterior el día antes; la base impide vigencias superpuestas. El historial no se borra.
--   · Los mantienen Dirección y Administración, con el módulo Obras sociales (coverage). Todo queda en la auditoría.
--   · Los precios los ven Dirección y Administración; el catálogo de prestaciones, toda la institución.

create table public.service (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  code text check (code is null or length(trim(code)) > 0),
  name text not null check (length(trim(name)) > 0),
  unit text not null check (unit in ('session', 'module', 'inpatient_day', 'other')),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz,
  updated_by uuid references auth.users (id),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id),
  unique (institution_id, id)
);

comment on table public.service is 'Prestaciones de cada institución: lo que se factura (consulta, módulo, día de internación). Se dan de baja, no se borran.';

create unique index service_name_unique on public.service (institution_id, lower(name)) where deleted_at is null;
create unique index service_code_unique on public.service (institution_id, lower(code)) where deleted_at is null and code is not null;

create trigger set_audit_columns before insert or update on public.service
  for each row execute function private.set_audit_columns();
create trigger prevent_institution_change before update on public.service
  for each row execute function private.prevent_institution_change();
create trigger reject_delete before delete on public.service
  for each row execute function private.reject_delete();

create table public.price_list_item (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  service_id uuid not null,
  payer_id uuid not null,
  amount numeric(12, 2) not null check (amount > 0),
  valid_from date not null,
  valid_to date,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid references public.user_profile (id),
  closed_at timestamptz,
  closed_by uuid references public.user_profile (id),
  unique (institution_id, id),
  check (valid_to is null or valid_to >= valid_from),
  foreign key (institution_id, service_id) references public.service (institution_id, id),
  foreign key (institution_id, payer_id) references public.payer (institution_id, id),
  constraint price_list_item_no_overlap exclude using gist (
    institution_id with =, service_id with =, payer_id with =,
    daterange(valid_from, valid_to, '[]') with &&
  )
);

comment on table public.price_list_item is 'Tarifario: precio de una prestación para una obra social, con vigencia. Un precio nuevo cierra el anterior; nada se borra.';

create trigger reject_delete before delete on public.price_list_item
  for each row execute function private.reject_delete();

-- De un precio solo se cierra la vigencia, una vez.
create function private.guard_price_list_item()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.valid_to is not null then
    raise exception 'Un precio con vigencia cerrada no se modifica.' using errcode = 'insufficient_privilege';
  end if;
  if (new.institution_id, new.service_id, new.payer_id, new.amount, new.valid_from, new.created_at, new.created_by)
     is distinct from (old.institution_id, old.service_id, old.payer_id, old.amount, old.valid_from, old.created_at, old.created_by) then
    raise exception 'Un precio no se cambia: se carga uno nuevo desde una fecha.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger guard_price_list_item before update on public.price_list_item
  for each row execute function private.guard_price_list_item();

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------
create function private.can_manage_prices(p_institution_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_institution_id, array['director', 'administration']);
$$;

revoke all on function private.can_manage_prices(uuid) from public;
grant execute on function private.can_manage_prices(uuid) to authenticated;

create function private.require_coverage_module(p_institution_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.module_enabled(p_institution_id, 'coverage') then
    raise exception 'Tu institución no tiene activo el módulo Obras sociales.';
  end if;
end;
$$;

revoke all on function private.require_coverage_module(uuid) from public;

-- Precio vigente de una prestación para una obra social en una fecha. Lo usa la prefacturación.
create function private.price_on(p_institution_id uuid, p_service_id uuid, p_payer_id uuid, p_date date)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select amount from public.price_list_item
  where institution_id = p_institution_id and service_id = p_service_id and payer_id = p_payer_id
    and valid_from <= p_date and (valid_to is null or valid_to >= p_date);
$$;

revoke all on function private.price_on(uuid, uuid, uuid, date) from public;

insert into public.audit_action (code, name) values
  ('service_changed', 'Cambió una prestación'),
  ('price_changed',   'Cambió un precio del tarifario');

-- ---------------------------------------------------------------------------
-- Prestaciones
-- ---------------------------------------------------------------------------
create function public.save_service(p_institution_id uuid, p_name text, p_unit text, p_code text default null, p_service_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := trim(coalesce(p_name, ''));
  v_code text := nullif(trim(coalesce(p_code, '')), '');
  v_id uuid;
begin
  if auth.uid() is null or not private.can_manage_prices(p_institution_id) then
    perform private.deny_professional_management(p_institution_id, 'service', 'Intentó cambiar las prestaciones sin permiso');
    return null;
  end if;
  perform private.require_coverage_module(p_institution_id);
  if v_name = '' then
    raise exception 'Escribí el nombre de la prestación.';
  end if;
  if p_unit is null or p_unit not in ('session', 'module', 'inpatient_day', 'other') then
    raise exception 'Elegí la unidad de la prestación.';
  end if;
  if exists (select 1 from public.service where institution_id = p_institution_id and lower(name) = lower(v_name) and deleted_at is null and id is distinct from p_service_id) then
    raise exception 'Ya hay una prestación con ese nombre.';
  end if;
  if v_code is not null and exists (select 1 from public.service where institution_id = p_institution_id and lower(code) = lower(v_code) and deleted_at is null and id is distinct from p_service_id) then
    raise exception 'Ya hay una prestación con ese código.';
  end if;

  if p_service_id is null then
    insert into public.service (institution_id, code, name, unit) values (p_institution_id, v_code, v_name, p_unit) returning id into v_id;
  else
    update public.service set code = v_code, name = v_name, unit = p_unit
     where institution_id = p_institution_id and id = p_service_id and deleted_at is null
    returning id into v_id;
    if v_id is null then
      raise exception 'Esa prestación no existe o se dio de baja.';
    end if;
  end if;
  perform private.write_audit(p_institution_id, 'service_changed', 'service', v_id,
    jsonb_build_object('name', v_name, 'code', v_code, 'unit', p_unit, 'change', case when p_service_id is null then 'created' else 'updated' end));
  return v_id;
end;
$$;

create function public.deactivate_service(p_institution_id uuid, p_service_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  if auth.uid() is null or not private.can_manage_prices(p_institution_id) then
    return private.deny_professional_management(p_institution_id, 'service', 'Intentó dar de baja una prestación sin permiso');
  end if;
  update public.service set deleted_at = clock_timestamp()
   where institution_id = p_institution_id and id = p_service_id and deleted_at is null
  returning name into v_name;
  if v_name is null then
    raise exception 'Esa prestación no existe o ya se dio de baja.';
  end if;
  perform private.write_audit(p_institution_id, 'service_changed', 'service', p_service_id, jsonb_build_object('name', v_name, 'change', 'deactivated'));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Cargar un precio desde una fecha (regla 10): cierra el vigente el día anterior y abre el nuevo.
-- ---------------------------------------------------------------------------
create function public.set_price(p_institution_id uuid, p_service_id uuid, p_payer_id uuid, p_amount numeric, p_valid_from date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_open public.price_list_item%rowtype;
  v_id uuid;
begin
  if auth.uid() is null or not private.can_manage_prices(p_institution_id) then
    perform private.deny_professional_management(p_institution_id, 'price_list_item', 'Intentó cambiar el tarifario sin permiso');
    return null;
  end if;
  perform private.require_coverage_module(p_institution_id);
  if not exists (select 1 from public.service where institution_id = p_institution_id and id = p_service_id and deleted_at is null) then
    raise exception 'Elegí una prestación vigente.';
  end if;
  if not exists (select 1 from public.payer where institution_id = p_institution_id and id = p_payer_id and deleted_at is null) then
    raise exception 'Elegí una obra social vigente.';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'El precio tiene que ser mayor que cero.';
  end if;
  if p_amount <> round(p_amount, 2) then
    raise exception 'El precio va con hasta dos decimales.';
  end if;
  if p_valid_from is null then
    raise exception 'Cargá desde cuándo rige el precio.';
  end if;

  select * into v_open from public.price_list_item
  where institution_id = p_institution_id and service_id = p_service_id and payer_id = p_payer_id and valid_to is null
  for update;

  if v_open.id is not null then
    if p_valid_from <= v_open.valid_from then
      raise exception 'El precio nuevo tiene que regir después del %, que es desde cuando rige el actual.', to_char(v_open.valid_from, 'DD/MM/YYYY');
    end if;
    update public.price_list_item set valid_to = p_valid_from - 1, closed_at = clock_timestamp(), closed_by = auth.uid()
     where id = v_open.id;
  elsif exists (select 1 from public.price_list_item
                where institution_id = p_institution_id and service_id = p_service_id and payer_id = p_payer_id and valid_to >= p_valid_from) then
    raise exception 'Ya hay un precio cargado para esas fechas.';
  end if;

  insert into public.price_list_item (institution_id, service_id, payer_id, amount, valid_from, created_by)
  values (p_institution_id, p_service_id, p_payer_id, p_amount, p_valid_from, auth.uid())
  returning id into v_id;

  perform private.write_audit(p_institution_id, 'price_changed', 'service', p_service_id,
    jsonb_build_object('service', (select name from public.service where id = p_service_id),
                       'payer', (select name from public.payer where id = p_payer_id),
                       'before', v_open.amount, 'after', p_amount, 'valid_from', p_valid_from));
  return v_id;
end;
$$;

revoke all on function public.save_service(uuid, text, text, text, uuid) from public, anon;
revoke all on function public.deactivate_service(uuid, uuid) from public, anon;
revoke all on function public.set_price(uuid, uuid, uuid, numeric, date) from public, anon;
grant execute on function public.save_service(uuid, text, text, text, uuid) to authenticated;
grant execute on function public.deactivate_service(uuid, uuid) to authenticated;
grant execute on function public.set_price(uuid, uuid, uuid, numeric, date) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS: la aplicación solo lee.
-- ---------------------------------------------------------------------------
revoke all on public.service, public.price_list_item from anon, authenticated;
grant select on public.service, public.price_list_item to authenticated;

alter table public.service enable row level security;
alter table public.price_list_item enable row level security;

create policy service_select_members on public.service
  for select to authenticated
  using (private.is_member(institution_id));

create policy price_list_item_select on public.price_list_item
  for select to authenticated
  using (private.can_manage_prices(institution_id));
