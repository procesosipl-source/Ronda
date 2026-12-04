-- Semana 11 — Nuevo turno y turnos recurrentes.
-- Flujos: 04 (agendar), 05 (estados del turno) y 06 (se usan en la semana 12).
-- Decisiones del 04/12/2026 (ADR 0009):
--   · Tipos de sesión: catálogo de cada institución, editable por Dirección, Coordinación y Administración.
--   · Sobreturno: se permite fuera de los horarios del profesional, marcado, con motivo opcional.
--   · Serie con fechas ocupadas: se crean las libres y se informan las que no se pudieron dar.
--   · Dar un turno con un profesional que no integra el equipo tratante lo suma como Tratante
--     (salvo que se lo esté dando él mismo: nadie se suma solo a un equipo, flujo 03).

-- ---------------------------------------------------------------------------
-- Qué estados del paciente permiten dar turnos (flujo 04: Alta y Baja no). Configurable.
-- Se reescribe la función de estados por defecto para sumar la marca; conserva las transiciones.
-- ---------------------------------------------------------------------------
alter table public.patient_status add column allows_appointments boolean not null default true;

update public.patient_status set allows_appointments = false where code in ('discharged', 'dropped');

create or replace function private.create_default_patient_statuses()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.patient_status (institution_id, code, name, sort_order, is_initial, allows_appointments)
  values (new.id, 'pre_admission', 'Preadmisión',    1, true,  true),
         (new.id, 'admission',     'Admisión',       2, false, true),
         (new.id, 'in_treatment',  'En tratamiento', 3, false, true),
         (new.id, 'discharged',    'Alta',           4, false, false),
         (new.id, 'dropped',       'Baja',           5, false, false);
  -- Las transiciones por defecto (semana 7) se siguen creando igual.
  perform private.create_default_patient_status_transitions(new.id);
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- session_type — tipos de sesión de cada institución
-- ---------------------------------------------------------------------------
create table public.session_type (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  name text not null check (length(trim(name)) > 0),
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz,
  updated_by uuid references auth.users (id),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id),
  unique (institution_id, id)
);

comment on table public.session_type is 'Tipos de sesión de cada institución (Terapia individual, Admisión…). Se dan de baja, no se borran.';

create unique index session_type_name_unique_per_institution
  on public.session_type (institution_id, lower(name))
  where deleted_at is null;

create trigger set_audit_columns
  before insert or update on public.session_type
  for each row execute function private.set_audit_columns();

create trigger prevent_institution_change
  before update on public.session_type
  for each row execute function private.prevent_institution_change();

create trigger reject_delete
  before delete on public.session_type
  for each row execute function private.reject_delete();

-- Los tipos con los que arranca cada institución (lista de Di Ferro, 04/12/2026). Cada una los ajusta.
create function private.insert_default_session_types(p_institution_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.session_type (institution_id, name, sort_order)
  values (p_institution_id, 'Terapia individual', 1),
         (p_institution_id, 'Terapia individual cada 15 días', 2),
         (p_institution_id, 'Orientación familiar', 3),
         (p_institution_id, 'Consulta psiquiátrica', 4),
         (p_institution_id, 'Admisión', 5),
         (p_institution_id, 'Control nutricional', 6),
         (p_institution_id, 'Cursando internación', 7);
$$;

revoke all on function private.insert_default_session_types(uuid) from public;

create function private.create_default_session_types()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.insert_default_session_types(new.id);
  return new;
end;
$$;

create trigger create_default_session_types
  after insert on public.institution
  for each row execute function private.create_default_session_types();

select private.insert_default_session_types(id) from public.institution;

-- ---------------------------------------------------------------------------
-- appointment_series — turnos recurrentes (cada 1 o 2 semanas, hasta una fecha)
-- ---------------------------------------------------------------------------
create table public.appointment_series (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  patient_id uuid not null,
  professional_id uuid not null,
  frequency_weeks smallint not null check (frequency_weeks in (1, 2)),
  until_date date not null,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid references public.user_profile (id),
  unique (institution_id, id),
  foreign key (institution_id, patient_id) references public.patient (institution_id, id),
  foreign key (institution_id, professional_id) references public.professional (institution_id, id)
);

comment on table public.appointment_series is 'Serie de turnos recurrentes. Cada turno de la serie es una fila de appointment.';

create trigger reject_update_delete
  before update or delete on public.appointment_series
  for each row execute function private.reject_change();

-- ---------------------------------------------------------------------------
-- appointment — turno
-- Estados (flujos 05 y 06). Esta semana solo se crean en 'scheduled'; los cambios llegan en las semanas 12 y 13.
-- ---------------------------------------------------------------------------
create table public.appointment (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  patient_id uuid not null,
  professional_id uuid not null,
  site_id uuid not null,
  session_type_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'confirmed', 'waiting', 'in_progress', 'attended', 'no_show', 'cancelled', 'rescheduled')),
  -- Sobreturno: fuera de los horarios del profesional (flujo 04). Se permite y se marca.
  is_overbook boolean not null default false,
  overbook_reason text,
  series_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid references public.user_profile (id),
  updated_at timestamptz,
  updated_by uuid references public.user_profile (id),
  unique (institution_id, id),
  check (ends_at > starts_at),
  check (is_overbook or overbook_reason is null),
  foreign key (institution_id, patient_id) references public.patient (institution_id, id),
  foreign key (institution_id, professional_id) references public.professional (institution_id, id),
  foreign key (institution_id, site_id) references public.site (institution_id, id),
  foreign key (institution_id, session_type_id) references public.session_type (institution_id, id),
  foreign key (institution_id, series_id) references public.appointment_series (institution_id, id),
  -- Un profesional no tiene dos turnos a la vez. Los cancelados y reprogramados liberan el horario.
  constraint appointment_no_overlap exclude using gist (
    institution_id with =,
    professional_id with =,
    tstzrange(starts_at, ends_at) with &&
  ) where (status not in ('cancelled', 'rescheduled'))
);

comment on table public.appointment is 'Turno de un paciente con un profesional. No se borra: se cancela o se reprograma.';

create index appointment_professional_idx on public.appointment (institution_id, professional_id, starts_at);
create index appointment_patient_idx on public.appointment (institution_id, patient_id, starts_at);

create trigger reject_delete
  before delete on public.appointment
  for each row execute function private.reject_delete();

-- ---------------------------------------------------------------------------
-- Auxiliares
-- ---------------------------------------------------------------------------

-- Duración del turno del profesional: la suya o la de la institución (ADR 0008).
create function private.appointment_minutes(p_institution_id uuid, p_professional_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(pr.appointment_minutes, s.default_appointment_minutes)
  from public.professional pr
  join public.institution_setting s on s.institution_id = pr.institution_id
  where pr.institution_id = p_institution_id and pr.id = p_professional_id;
$$;

revoke all on function private.appointment_minutes(uuid, uuid) from public;

-- Sede del horario del profesional que contiene ese rato, o null si cae fuera (sobreturno).
create function private.template_site_for(p_institution_id uuid, p_professional_id uuid, p_starts_at timestamptz, p_ends_at timestamptz)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select t.site_id
  from public.schedule_template t
  cross join lateral (select p_starts_at at time zone 'America/Argentina/Mendoza' as s,
                             p_ends_at at time zone 'America/Argentina/Mendoza' as e) l
  where t.institution_id = p_institution_id
    and t.professional_id = p_professional_id
    and t.weekday = extract(isodow from l.s)
    and l.s::date = l.e::date
    and t.valid_from <= l.s::date
    and (t.valid_to is null or t.valid_to > l.s::date)
    and t.start_time <= l.s::time
    and t.end_time >= l.e::time
  limit 1;
$$;

revoke all on function private.template_site_for(uuid, uuid, timestamptz, timestamptz) from public;

-- ¿Puede dar turnos en la agenda de este profesional? (flujos 04 y 05)
create function private.can_book(p_institution_id uuid, p_professional_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_view_agenda(p_institution_id, p_professional_id);
$$;

revoke all on function private.can_book(uuid, uuid) from public;
grant execute on function private.can_book(uuid, uuid) to authenticated;

insert into public.audit_action (code, name) values
  ('appointment_created',        'Dio un turno'),
  ('appointment_series_created', 'Dio turnos recurrentes');

-- Valida y crea un turno. No verifica permisos (lo hacen las funciones públicas).
-- Si el profesional no integra el equipo tratante, lo suma como Tratante (ADR 0009).
create function private.book_appointment(
  p_institution_id uuid,
  p_patient_id uuid,
  p_professional_id uuid,
  p_session_type_id uuid,
  p_starts_at timestamptz,
  p_site_id uuid,
  p_overbook_reason text,
  p_series_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_patient record;
  v_professional public.professional%rowtype;
  v_minutes integer;
  v_ends_at timestamptz;
  v_template_site uuid;
  v_site uuid;
  v_clash record;
  v_reason text := nullif(trim(coalesce(p_overbook_reason, '')), '');
  v_id uuid;
begin
  select p.id, p.first_name, p.last_name, p.chosen_name, s.name as status_name, s.allows_appointments into v_patient
  from public.patient p join public.patient_status s on s.institution_id = p.institution_id and s.id = p.status_id
  where p.institution_id = p_institution_id and p.id = p_patient_id and p.deleted_at is null;
  if v_patient.id is null then
    raise exception 'Elegí un paciente de la institución.';
  end if;
  if not v_patient.allows_appointments then
    raise exception 'El paciente está en %: en ese estado no se le dan turnos.', v_patient.status_name;
  end if;

  select * into v_professional from public.professional
  where institution_id = p_institution_id and id = p_professional_id and deleted_at is null;
  if v_professional.id is null then
    raise exception 'Elegí un profesional de la institución.';
  end if;

  if not exists (select 1 from public.session_type where institution_id = p_institution_id and id = p_session_type_id and deleted_at is null) then
    raise exception 'Elegí el tipo de sesión.';
  end if;

  if p_starts_at is null then
    raise exception 'Elegí el día y la hora.';
  end if;
  if p_starts_at < now() then
    raise exception 'No se puede dar un turno en un horario que ya pasó.';
  end if;

  v_minutes := private.appointment_minutes(p_institution_id, p_professional_id);
  v_ends_at := p_starts_at + make_interval(mins => v_minutes);

  v_template_site := private.template_site_for(p_institution_id, p_professional_id, p_starts_at, v_ends_at);
  if v_template_site is not null then
    v_site := v_template_site;
    v_reason := null;
  else
    if p_site_id is null then
      raise exception 'Está fuera de los horarios del profesional: elegí la sede del sobreturno.';
    end if;
    if not exists (select 1 from public.site where institution_id = p_institution_id and id = p_site_id and deleted_at is null) then
      raise exception 'Elegí una sede de la institución.';
    end if;
    v_site := p_site_id;
  end if;

  -- El profesional: lo impide también la restricción de la tabla; acá se da un mensaje claro.
  if exists (
    select 1 from public.appointment
    where institution_id = p_institution_id and professional_id = p_professional_id
      and status not in ('cancelled', 'rescheduled')
      and tstzrange(starts_at, ends_at) && tstzrange(p_starts_at, v_ends_at)
  ) then
    raise exception 'Ese horario ya está ocupado.';
  end if;

  select pr.first_name || ' ' || pr.last_name as name into v_clash
  from public.appointment a join public.professional pr on pr.id = a.professional_id
  where a.institution_id = p_institution_id and a.patient_id = p_patient_id
    and a.status not in ('cancelled', 'rescheduled')
    and tstzrange(a.starts_at, a.ends_at) && tstzrange(p_starts_at, v_ends_at)
  limit 1;
  if v_clash.name is not null then
    raise exception 'El paciente ya tiene un turno a esa hora, con %.', v_clash.name;
  end if;

  -- Equipo tratante (ADR 0009).
  if not exists (
    select 1 from public.care_team_member
    where institution_id = p_institution_id and patient_id = p_patient_id and professional_id = p_professional_id and valid_to is null
  ) then
    if v_professional.user_id = auth.uid() then
      raise exception 'No integrás el equipo tratante de este paciente. Pedile a Coordinación o a Recepción que le den el turno: así quedás sumado al equipo.';
    end if;
    insert into public.care_team_member (institution_id, patient_id, professional_id, team_role, valid_from, created_by)
    values (p_institution_id, p_patient_id, p_professional_id, 'treating', private.local_today(), auth.uid());
    perform private.write_audit(p_institution_id, 'care_team_member_added', 'patient', p_patient_id,
      jsonb_build_object('professional', private.professional_name(p_professional_id),
                         'team_role', private.team_role_name('treating'),
                         'valid_from', private.local_today(),
                         'origin', 'Se sumó al darle un turno'));
  end if;

  insert into public.appointment (institution_id, patient_id, professional_id, site_id, session_type_id, starts_at, ends_at,
                                  is_overbook, overbook_reason, series_id, created_by)
  values (p_institution_id, p_patient_id, p_professional_id, v_site, p_session_type_id, p_starts_at, v_ends_at,
          v_template_site is null, case when v_template_site is null then v_reason end, p_series_id, auth.uid())
  returning id into v_id;

  if p_series_id is null then
    perform private.write_audit(p_institution_id, 'appointment_created', 'patient', p_patient_id,
      jsonb_build_object('professional', private.professional_name(p_professional_id),
                         'starts_at', p_starts_at,
                         'overbook', v_template_site is null));
  end if;
  return v_id;
exception
  when exclusion_violation then
    raise exception 'Ese horario ya está ocupado.';
end;
$$;

revoke all on function private.book_appointment(uuid, uuid, uuid, uuid, timestamptz, uuid, text, uuid) from public;

-- Registra el intento sin permiso (ADR 0006) y devuelve null.
create function private.deny_booking(p_institution_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and exists (select 1 from public.institution where id = p_institution_id) then
    perform private.write_audit(p_institution_id, 'access_denied', 'appointment', null,
      jsonb_build_object('reason', 'Intentó dar un turno sin permiso'));
  end if;
end;
$$;

revoke all on function private.deny_booking(uuid) from public;

-- ---------------------------------------------------------------------------
-- Dar un turno
-- ---------------------------------------------------------------------------
create function public.create_appointment(
  p_institution_id uuid,
  p_patient_id uuid,
  p_professional_id uuid,
  p_session_type_id uuid,
  p_starts_at timestamptz,
  p_site_id uuid default null,
  p_overbook_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.can_book(p_institution_id, p_professional_id) then
    perform private.deny_booking(p_institution_id);
    return null;
  end if;
  return private.book_appointment(p_institution_id, p_patient_id, p_professional_id, p_session_type_id,
                                  p_starts_at, p_site_id, p_overbook_reason, null);
end;
$$;

-- ---------------------------------------------------------------------------
-- Dar turnos recurrentes. Crea los que puede y devuelve los que no, con el motivo:
-- { "series_id": …, "created": 12, "skipped": [{"starts_at": …, "reason": "Ese horario ya está ocupado."}] }
-- Si no puede crear ninguno, no crea nada y avisa el primer motivo.
-- ---------------------------------------------------------------------------
create function public.create_appointment_series(
  p_institution_id uuid,
  p_patient_id uuid,
  p_professional_id uuid,
  p_session_type_id uuid,
  p_first_starts_at timestamptz,
  p_frequency_weeks integer,
  p_until date,
  p_site_id uuid default null,
  p_overbook_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_series_id uuid;
  v_local timestamp := p_first_starts_at at time zone 'America/Argentina/Mendoza';
  v_occurrence timestamptz;
  v_created integer := 0;
  v_skipped jsonb := '[]';
  v_message text;
  i integer := 0;
begin
  if auth.uid() is null or not private.can_book(p_institution_id, p_professional_id) then
    perform private.deny_booking(p_institution_id);
    return null;
  end if;
  if p_frequency_weeks is null or p_frequency_weeks not in (1, 2) then
    raise exception 'Elegí cada cuánto se repite: cada semana o cada 2 semanas.';
  end if;
  if p_first_starts_at is null or p_until is null then
    raise exception 'Elegí el primer turno y hasta cuándo se repite.';
  end if;
  if p_until < v_local::date then
    raise exception 'La fecha de fin tiene que ser posterior al primer turno.';
  end if;
  if p_until > (v_local + interval '12 months')::date then
    raise exception 'Una serie dura como máximo 12 meses.';
  end if;

  insert into public.appointment_series (institution_id, patient_id, professional_id, frequency_weeks, until_date, created_by)
  values (p_institution_id, p_patient_id, p_professional_id, p_frequency_weeks, p_until, auth.uid())
  returning id into v_series_id;

  loop
    exit when (v_local + make_interval(weeks => i * p_frequency_weeks))::date > p_until;
    v_occurrence := (v_local + make_interval(weeks => i * p_frequency_weeks)) at time zone 'America/Argentina/Mendoza';
    begin
      perform private.book_appointment(p_institution_id, p_patient_id, p_professional_id, p_session_type_id,
                                       v_occurrence, p_site_id, p_overbook_reason, v_series_id);
      v_created := v_created + 1;
    exception
      when raise_exception then
        get stacked diagnostics v_message = message_text;
        v_skipped := v_skipped || jsonb_build_array(jsonb_build_object('starts_at', v_occurrence, 'reason', v_message));
    end;
    i := i + 1;
  end loop;

  if v_created = 0 then
    raise exception 'No se pudo dar ningún turno de la serie: %', v_skipped -> 0 ->> 'reason';
  end if;

  perform private.write_audit(p_institution_id, 'appointment_series_created', 'patient', p_patient_id,
    jsonb_build_object('professional', private.professional_name(p_professional_id),
                       'first_starts_at', p_first_starts_at,
                       'frequency_weeks', p_frequency_weeks,
                       'until', p_until,
                       'created', v_created,
                       'skipped', jsonb_array_length(v_skipped)));

  return jsonb_build_object('series_id', v_series_id, 'created', v_created, 'skipped', v_skipped);
end;
$$;

revoke all on function public.create_appointment(uuid, uuid, uuid, uuid, timestamptz, uuid, text) from public, anon;
revoke all on function public.create_appointment_series(uuid, uuid, uuid, uuid, timestamptz, integer, date, uuid, text) from public, anon;
grant execute on function public.create_appointment(uuid, uuid, uuid, uuid, timestamptz, uuid, text) to authenticated;
grant execute on function public.create_appointment_series(uuid, uuid, uuid, uuid, timestamptz, integer, date, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- La disponibilidad ya no ofrece los horarios con turno tomado.
-- ---------------------------------------------------------------------------
create or replace function public.professional_availability(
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
  with slots as (
    select d.day::date as slot_date,
           slot as local_start,
           slot + make_interval(mins => v_minutes) as local_end,
           si.id as site_id,
           si.name as site_name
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
  )
  select s.slot_date,
         s.local_start::time,
         s.local_end::time,
         s.local_start at time zone 'America/Argentina/Mendoza',
         s.local_end at time zone 'America/Argentina/Mendoza',
         s.site_id,
         s.site_name
  from slots s
  where not exists (
    select 1 from public.appointment a
    where a.institution_id = p_institution_id and a.professional_id = p_professional_id
      and a.status not in ('cancelled', 'rescheduled')
      and tstzrange(a.starts_at, a.ends_at)
          && tstzrange(s.local_start at time zone 'America/Argentina/Mendoza', s.local_end at time zone 'America/Argentina/Mendoza')
  )
  order by 1, 2;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permisos y RLS
-- ---------------------------------------------------------------------------
revoke all on public.session_type, public.appointment_series, public.appointment from anon, authenticated;
grant select on public.session_type, public.appointment_series, public.appointment to authenticated;
grant insert (institution_id, name, sort_order) on public.session_type to authenticated;
grant update (name, sort_order, deleted_at) on public.session_type to authenticated;

alter table public.session_type enable row level security;
alter table public.appointment_series enable row level security;
alter table public.appointment enable row level security;

create policy session_type_select_members on public.session_type
  for select to authenticated
  using (private.is_member(institution_id));

create policy session_type_insert_by_role on public.session_type
  for insert to authenticated
  with check (private.can_manage_professionals(institution_id));

create policy session_type_update_by_role on public.session_type
  for update to authenticated
  using (private.can_manage_professionals(institution_id))
  with check (private.can_manage_professionals(institution_id));

-- Un turno lo ve quien ve la agenda de ese profesional o quien ve al paciente.
create policy appointment_select_by_role on public.appointment
  for select to authenticated
  using (private.can_view_agenda(institution_id, professional_id) or private.can_read_patient(institution_id, patient_id));

create policy appointment_series_select_by_role on public.appointment_series
  for select to authenticated
  using (private.can_view_agenda(institution_id, professional_id) or private.can_read_patient(institution_id, patient_id));
