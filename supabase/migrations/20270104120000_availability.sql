-- Semana 10 — Disponibilidad calculada desde los horarios del profesional.
-- Flujo 04: la disponibilidad se calcula; no hay franjas generadas de antemano.
-- Decisiones del 04/12/2026 (ADR 0008):
--   · La duración del turno es de la institución (45 minutos al empezar) y cada profesional puede tener la suya.
--   · La agenda de todos la ven Dirección, Coordinación, Administración y Recepción; Profesional ve solo la suya.

-- ---------------------------------------------------------------------------
-- institution_setting — configuración general de cada institución. Una fila por institución.
-- ---------------------------------------------------------------------------
create table public.institution_setting (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null unique references public.institution (id),
  default_appointment_minutes integer not null default 45 check (default_appointment_minutes between 5 and 480),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz,
  updated_by uuid references auth.users (id),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id),
  unique (institution_id, id)
);

comment on table public.institution_setting is 'Configuración general de cada institución (duración de los turnos, por ahora). Se cambia con funciones del servidor.';

create trigger set_audit_columns
  before insert or update on public.institution_setting
  for each row execute function private.set_audit_columns();

create trigger prevent_institution_change
  before update on public.institution_setting
  for each row execute function private.prevent_institution_change();

create trigger reject_delete
  before delete on public.institution_setting
  for each row execute function private.reject_delete();

create function private.create_default_institution_setting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.institution_setting (institution_id) values (new.id);
  return new;
end;
$$;

create trigger create_default_institution_setting
  after insert on public.institution
  for each row execute function private.create_default_institution_setting();

insert into public.institution_setting (institution_id)
select id from public.institution
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Duración propia del profesional. Vacía = usa la de la institución.
-- ---------------------------------------------------------------------------
alter table public.professional
  add column appointment_minutes integer check (appointment_minutes between 5 and 480);

comment on column public.professional.appointment_minutes is 'Duración de sus turnos, en minutos. Si está vacía, usa la de la institución.';

grant insert (appointment_minutes), update (appointment_minutes) on public.professional to authenticated;

-- ---------------------------------------------------------------------------
-- Cambiar la duración de la institución: solo Dirección, y queda en la auditoría.
-- ---------------------------------------------------------------------------
insert into public.audit_action (code, name) values
  ('institution_setting_changed', 'Cambió la configuración de la institución');

create function public.set_default_appointment_minutes(p_institution_id uuid, p_minutes integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before integer;
begin
  if auth.uid() is null or not private.has_role(p_institution_id, array['director']) then
    if auth.uid() is not null and exists (select 1 from public.institution where id = p_institution_id) then
      perform private.write_audit(p_institution_id, 'access_denied', 'institution_setting', null,
        jsonb_build_object('reason', 'Intentó cambiar la duración de los turnos sin permiso'));
    end if;
    return false;
  end if;
  if p_minutes is null or p_minutes not between 5 and 480 then
    raise exception 'La duración tiene que estar entre 5 y 480 minutos.';
  end if;

  select default_appointment_minutes into v_before from public.institution_setting
  where institution_id = p_institution_id for update;
  if v_before = p_minutes then
    raise exception 'La duración ya es de % minutos. No hay nada que cambiar.', p_minutes;
  end if;

  update public.institution_setting set default_appointment_minutes = p_minutes where institution_id = p_institution_id;

  perform private.write_audit(p_institution_id, 'institution_setting_changed', 'institution_setting', null,
    jsonb_build_object('setting', 'Duración de los turnos', 'before', v_before, 'after', p_minutes));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- ¿Puede ver la agenda de este profesional? (flujo 04, decidido el 04/12/2026)
-- ---------------------------------------------------------------------------
create function private.can_view_agenda(p_institution_id uuid, p_professional_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_institution_id, array['director', 'coordinator', 'administration', 'reception'])
      or (private.has_role(p_institution_id, array['professional'])
          and exists (select 1 from public.professional
                      where institution_id = p_institution_id and id = p_professional_id
                        and user_id = auth.uid() and deleted_at is null));
$$;

revoke all on function private.can_view_agenda(uuid, uuid) from public;
grant execute on function private.can_view_agenda(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Franjas de un profesional entre dos fechas (inclusive), según los horarios que rigen cada día.
-- Cada franja dura lo que dice el profesional o, si no tiene, la institución. Si un horario
-- no es múltiplo de la duración, el último pedazo no se ofrece. Hasta 6 semanas por consulta.
-- Más adelante se restan los turnos tomados (semana 11) y los bloqueos y feriados (semana 12).
-- ---------------------------------------------------------------------------
create function public.professional_availability(
  p_institution_id uuid,
  p_professional_id uuid,
  p_from date,
  p_to date
)
returns table (
  slot_date date,
  start_time time,
  end_time time,
  starts_at timestamptz,
  ends_at timestamptz,
  site_id uuid,
  site_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_minutes integer;
begin
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Revisá las fechas: la de fin tiene que ser igual o posterior a la de inicio.';
  end if;
  if p_to - p_from > 41 then
    raise exception 'Se pueden consultar hasta 6 semanas por vez.';
  end if;
  if auth.uid() is null or not private.can_view_agenda(p_institution_id, p_professional_id) then
    return;
  end if;

  select coalesce(pr.appointment_minutes, s.default_appointment_minutes) into v_minutes
  from public.professional pr
  join public.institution_setting s on s.institution_id = pr.institution_id
  where pr.institution_id = p_institution_id and pr.id = p_professional_id and pr.deleted_at is null;
  if v_minutes is null then
    return;
  end if;

  return query
  select d.day::date,
         slot::time,
         (slot + make_interval(mins => v_minutes))::time,
         slot at time zone 'America/Argentina/Mendoza',
         (slot + make_interval(mins => v_minutes)) at time zone 'America/Argentina/Mendoza',
         si.id,
         si.name
  from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') as d(day)
  join public.schedule_template t
    on t.institution_id = p_institution_id
   and t.professional_id = p_professional_id
   and t.weekday = extract(isodow from d.day)
   and t.valid_from <= d.day::date
   and (t.valid_to is null or t.valid_to > d.day::date)
  join public.site si on si.institution_id = t.institution_id and si.id = t.site_id
  cross join lateral generate_series(
    d.day + t.start_time,
    d.day + t.end_time - make_interval(mins => v_minutes),
    make_interval(mins => v_minutes)
  ) as slot
  order by 1, 2;
end;
$$;

revoke all on function public.set_default_appointment_minutes(uuid, integer) from public, anon;
revoke all on function public.professional_availability(uuid, uuid, date, date) from public, anon;
grant execute on function public.set_default_appointment_minutes(uuid, integer) to authenticated;
grant execute on function public.professional_availability(uuid, uuid, date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Permisos y RLS
-- ---------------------------------------------------------------------------
revoke all on public.institution_setting from anon, authenticated;
grant select on public.institution_setting to authenticated;

alter table public.institution_setting enable row level security;

-- La leen todos los miembros. No hay políticas de escritura: se cambia con set_default_appointment_minutes.
create policy institution_setting_select_members on public.institution_setting
  for select to authenticated
  using (private.is_member(institution_id));
