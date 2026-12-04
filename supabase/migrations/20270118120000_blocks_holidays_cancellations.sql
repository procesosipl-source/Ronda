-- Semana 12 — Bloqueos, feriados, cancelar y reprogramar.
-- Flujos: 05 (estados del turno), 06 (cancelación y reprogramación) y 07 (bloqueos y feriados).
-- Decisiones del 04/12/2026 (ADR 0010):
--   · El motivo de cancelación es texto libre y obligatorio; se marca si canceló la institución.
--   · Feriados por institución: los nacionales vienen precargados (sin días no laborables) y cada una suma los suyos.
--   · Bloqueos de profesional (un rato o varios días) y de sede entera.
--   · Bloquear no toca turnos: devuelve los afectados y alguien decide qué hacer con cada uno.

-- Quién maneja la agenda de la institución: bloquear sedes, cargar feriados y bloquear agendas ajenas.
create function private.can_manage_agenda(p_institution_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_institution_id, array['director', 'coordinator', 'administration', 'reception']);
$$;

revoke all on function private.can_manage_agenda(uuid) from public;
grant execute on function private.can_manage_agenda(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Turno: datos de la cancelación y de la reprogramación
-- ---------------------------------------------------------------------------
alter table public.appointment
  add column cancelled_at timestamptz,
  add column cancelled_by uuid references public.user_profile (id),
  add column cancel_reason text,
  add column cancelled_by_institution boolean,
  add column rescheduled_to_id uuid,
  add constraint appointment_rescheduled_to_fkey foreign key (institution_id, rescheduled_to_id) references public.appointment (institution_id, id),
  add constraint appointment_cancel_complete check (
    (status = 'cancelled') = (cancelled_at is not null)
    and (cancelled_at is null or (length(trim(coalesce(cancel_reason, ''))) > 0 and cancelled_by_institution is not null))
  );

-- Los saltos de estado permitidos (flujos 05 y 06). Lo demás del turno no cambia: se reprograma.
create function private.guard_appointment()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_allowed boolean;
  v_labels jsonb := '{"scheduled":"Programado","confirmed":"Confirmado","waiting":"En sala de espera","in_progress":"En consulta","attended":"Atendido","no_show":"Ausente","cancelled":"Cancelado","rescheduled":"Reprogramado"}';
begin
  if (new.institution_id, new.patient_id, new.professional_id, new.site_id, new.session_type_id, new.starts_at, new.ends_at,
      new.is_overbook, new.overbook_reason, new.series_id, new.created_at, new.created_by)
     is distinct from
     (old.institution_id, old.patient_id, old.professional_id, old.site_id, old.session_type_id, old.starts_at, old.ends_at,
      old.is_overbook, old.overbook_reason, old.series_id, old.created_at, old.created_by) then
    raise exception 'Los datos de un turno no se modifican: se reprograma' using errcode = 'insufficient_privilege';
  end if;
  if old.rescheduled_to_id is not null and new.rescheduled_to_id is distinct from old.rescheduled_to_id then
    raise exception 'Un turno reprogramado no cambia de destino' using errcode = 'insufficient_privilege';
  end if;

  if new.status is distinct from old.status then
    v_allowed := (old.status, new.status) in (
      ('scheduled', 'confirmed'), ('scheduled', 'waiting'), ('scheduled', 'no_show'), ('scheduled', 'cancelled'), ('scheduled', 'rescheduled'),
      ('confirmed', 'waiting'), ('confirmed', 'no_show'), ('confirmed', 'cancelled'), ('confirmed', 'rescheduled'),
      ('waiting', 'in_progress'),
      ('in_progress', 'attended')
    );
    if not v_allowed then
      raise exception 'Un turno % no puede pasar a %.', lower(v_labels ->> old.status), lower(v_labels ->> new.status)
        using errcode = 'check_violation';
    end if;
  end if;

  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  return new;
end;
$$;

create trigger guard_appointment
  before update on public.appointment
  for each row execute function private.guard_appointment();

-- ---------------------------------------------------------------------------
-- holiday — calendario de feriados de cada institución
-- ---------------------------------------------------------------------------
create table public.holiday (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  holiday_date date not null,
  name text not null check (length(trim(name)) > 0),
  origin text not null check (origin in ('national', 'institution')),
  note text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz,
  updated_by uuid references auth.users (id),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id),
  unique (institution_id, id)
);

comment on table public.holiday is 'Feriados y días sin atención de cada institución. Los nacionales vienen precargados. Se quitan, no se borran.';

create unique index holiday_one_per_day on public.holiday (institution_id, holiday_date) where deleted_at is null;

create trigger set_audit_columns
  before insert or update on public.holiday
  for each row execute function private.set_audit_columns();

create trigger prevent_institution_change
  before update on public.holiday
  for each row execute function private.prevent_institution_change();

create trigger reject_delete
  before delete on public.holiday
  for each row execute function private.reject_delete();

-- Feriados nacionales que IPL precarga (Ley 27.399). Sin días no laborables ni "puentes" (decidido el 04/12/2026).
-- 2027: los trasladables según la ley; el decreto anual todavía no se había publicado al cargarlos.
-- Cada año, IPL suma el siguiente con una migración.
create function private.national_holidays()
returns table (holiday_date date, name text, note text)
language sql
immutable
set search_path = ''
as $$
  values
    (date '2026-12-08', 'Inmaculada Concepción de María', null::text),
    (date '2026-12-25', 'Navidad', null),
    (date '2027-01-01', 'Año Nuevo', null),
    (date '2027-02-08', 'Carnaval', null),
    (date '2027-02-09', 'Carnaval', null),
    (date '2027-03-24', 'Día Nacional de la Memoria por la Verdad y la Justicia', null),
    (date '2027-03-26', 'Viernes Santo', null),
    (date '2027-04-02', 'Día del Veterano y de los Caídos en la Guerra de Malvinas', null),
    (date '2027-05-01', 'Día del Trabajador', null),
    (date '2027-05-25', 'Día de la Revolución de Mayo', null),
    (date '2027-06-20', 'Paso a la Inmortalidad del General Manuel Belgrano', null),
    (date '2027-06-21', 'Paso a la Inmortalidad del General Martín Miguel de Güemes', 'Trasladado del jueves 17 de junio'),
    (date '2027-07-09', 'Día de la Independencia', null),
    (date '2027-08-16', 'Paso a la Inmortalidad del General José de San Martín', 'Trasladado del martes 17 de agosto'),
    (date '2027-10-11', 'Día del Respeto a la Diversidad Cultural', 'Trasladado del martes 12 de octubre'),
    (date '2027-11-20', 'Día de la Soberanía Nacional', 'Cae sábado: el Gobierno puede trasladarlo. A confirmar'),
    (date '2027-12-08', 'Inmaculada Concepción de María', null),
    (date '2027-12-25', 'Navidad', null);
$$;

create function private.insert_national_holidays(p_institution_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.holiday (institution_id, holiday_date, name, origin, note)
  select p_institution_id, h.holiday_date, h.name, 'national', h.note
  from private.national_holidays() h
  where not exists (select 1 from public.holiday x
                    where x.institution_id = p_institution_id and x.holiday_date = h.holiday_date and x.deleted_at is null);
$$;

revoke all on function private.insert_national_holidays(uuid) from public;

create function private.create_default_holidays()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.insert_national_holidays(new.id);
  return new;
end;
$$;

create trigger create_default_holidays
  after insert on public.institution
  for each row execute function private.create_default_holidays();

select private.insert_national_holidays(id) from public.institution;

-- ---------------------------------------------------------------------------
-- agenda_block — bloqueo de un profesional (un rato o varios días) o de una sede entera
-- ---------------------------------------------------------------------------
create table public.agenda_block (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  professional_id uuid,
  site_id uuid,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reason text not null check (length(trim(reason)) > 0),
  created_at timestamptz not null default now(),
  created_by uuid references public.user_profile (id),
  updated_at timestamptz,
  updated_by uuid references auth.users (id),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id),
  unique (institution_id, id),
  check (ends_at > starts_at),
  check ((professional_id is null) <> (site_id is null)),
  foreign key (institution_id, professional_id) references public.professional (institution_id, id),
  foreign key (institution_id, site_id) references public.site (institution_id, id)
);

comment on table public.agenda_block is 'Bloqueos de agenda: de un profesional (reunión, licencia) o de una sede entera. Se quitan, no se borran.';

create index agenda_block_professional_idx on public.agenda_block (institution_id, professional_id, starts_at) where deleted_at is null;
create index agenda_block_site_idx on public.agenda_block (institution_id, site_id, starts_at) where deleted_at is null;

create trigger set_audit_columns
  before insert or update on public.agenda_block
  for each row execute function private.set_audit_columns();

create trigger prevent_institution_change
  before update on public.agenda_block
  for each row execute function private.prevent_institution_change();

create trigger reject_delete
  before delete on public.agenda_block
  for each row execute function private.reject_delete();

-- ---------------------------------------------------------------------------
-- Turnos activos que caen en un rango (de un profesional o de una sede), para decidir qué hacer con cada uno.
-- ---------------------------------------------------------------------------
create function private.affected_appointments(
  p_institution_id uuid,
  p_professional_id uuid,
  p_site_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'appointment_id', a.id,
           'starts_at', a.starts_at,
           'patient', coalesce(p.chosen_name, p.first_name) || ' ' || p.last_name,
           'professional', pr.first_name || ' ' || pr.last_name
         ) order by a.starts_at), '[]')
  from public.appointment a
  join public.patient p on p.institution_id = a.institution_id and p.id = a.patient_id
  join public.professional pr on pr.institution_id = a.institution_id and pr.id = a.professional_id
  where a.institution_id = p_institution_id
    and (p_professional_id is null or a.professional_id = p_professional_id)
    and (p_site_id is null or a.site_id = p_site_id)
    and a.status in ('scheduled', 'confirmed')
    and tstzrange(a.starts_at, a.ends_at) && tstzrange(p_starts_at, p_ends_at);
$$;

revoke all on function private.affected_appointments(uuid, uuid, uuid, timestamptz, timestamptz) from public;

insert into public.audit_action (code, name) values
  ('appointment_cancelled',   'Canceló un turno'),
  ('appointment_rescheduled', 'Reprogramó un turno'),
  ('agenda_block_created',    'Bloqueó una agenda'),
  ('agenda_block_removed',    'Quitó un bloqueo de agenda'),
  ('holiday_added',           'Agregó un feriado'),
  ('holiday_removed',         'Quitó un feriado');

-- ---------------------------------------------------------------------------
-- Bloquear y desbloquear
-- Profesional: la agenda la bloquea quien puede dar turnos en ella. El propio profesional, solo dentro de un día (flujo 07).
-- Sede: solo quien maneja la agenda de la institución.
-- Devuelve { "block_id": …, "affected": [turnos que caen adentro] }. No toca esos turnos.
-- ---------------------------------------------------------------------------
create function public.create_agenda_block(
  p_institution_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_reason text,
  p_professional_id uuid default null,
  p_site_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_target text;
begin
  if auth.uid() is null
     or (p_professional_id is not null and not private.can_book(p_institution_id, p_professional_id))
     or (p_professional_id is null and not private.can_manage_agenda(p_institution_id)) then
    if auth.uid() is not null and exists (select 1 from public.institution where id = p_institution_id) then
      perform private.write_audit(p_institution_id, 'access_denied', 'agenda_block', null,
        jsonb_build_object('reason', 'Intentó bloquear una agenda sin permiso'));
    end if;
    return null;
  end if;

  if (p_professional_id is null) = (p_site_id is null) then
    raise exception 'Elegí qué se bloquea: un profesional o una sede.';
  end if;
  if p_professional_id is not null
     and not exists (select 1 from public.professional where institution_id = p_institution_id and id = p_professional_id and deleted_at is null) then
    raise exception 'No encontramos ese profesional.';
  end if;
  if p_site_id is not null
     and not exists (select 1 from public.site where institution_id = p_institution_id and id = p_site_id and deleted_at is null) then
    raise exception 'Elegí una sede de la institución.';
  end if;
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'Revisá el rango: el fin tiene que ser posterior al inicio.';
  end if;
  if p_ends_at <= now() then
    raise exception 'No se bloquea un horario que ya pasó.';
  end if;
  if v_reason is null then
    raise exception 'Escribí el motivo del bloqueo.';
  end if;
  -- Flujo 07: el profesional bloquea un rato de su agenda; las licencias de varios días las carga la institución.
  if not private.can_manage_agenda(p_institution_id)
     and ((p_ends_at - interval '1 second') at time zone 'America/Argentina/Mendoza')::date
         <> (p_starts_at at time zone 'America/Argentina/Mendoza')::date then
    raise exception 'Podés bloquear un rato de un día. Las licencias de varios días las carga Coordinación, Administración o Recepción.';
  end if;

  insert into public.agenda_block (institution_id, professional_id, site_id, starts_at, ends_at, reason, created_by)
  values (p_institution_id, p_professional_id, p_site_id, p_starts_at, p_ends_at, v_reason, auth.uid())
  returning id into v_id;

  v_target := coalesce(private.professional_name(p_professional_id),
                       'Sede ' || (select name from public.site where id = p_site_id));
  perform private.write_audit(p_institution_id, 'agenda_block_created', 'agenda_block', v_id,
    jsonb_build_object('target', v_target, 'starts_at', p_starts_at, 'ends_at', p_ends_at, 'reason', v_reason));

  return jsonb_build_object('block_id', v_id,
    'affected', private.affected_appointments(p_institution_id, p_professional_id, p_site_id, p_starts_at, p_ends_at));
end;
$$;

create function public.remove_agenda_block(p_institution_id uuid, p_block_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_block public.agenda_block%rowtype;
begin
  select * into v_block from public.agenda_block
  where institution_id = p_institution_id and id = p_block_id and deleted_at is null
  for update;
  if auth.uid() is null or v_block.id is null
     or (v_block.professional_id is not null and not private.can_book(p_institution_id, v_block.professional_id))
     or (v_block.professional_id is null and not private.can_manage_agenda(p_institution_id)) then
    if auth.uid() is not null and exists (select 1 from public.institution where id = p_institution_id) then
      perform private.write_audit(p_institution_id, 'access_denied', 'agenda_block', p_block_id,
        jsonb_build_object('reason', 'Intentó quitar un bloqueo de agenda sin permiso'));
    end if;
    return false;
  end if;

  update public.agenda_block set deleted_at = now() where id = p_block_id;
  perform private.write_audit(p_institution_id, 'agenda_block_removed', 'agenda_block', p_block_id,
    jsonb_build_object('target', coalesce(private.professional_name(v_block.professional_id),
                                          'Sede ' || (select name from public.site where id = v_block.site_id)),
                       'starts_at', v_block.starts_at, 'ends_at', v_block.ends_at, 'reason', v_block.reason));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Feriados: agregar uno propio (devuelve los turnos de ese día) y quitar uno (nacional o propio).
-- ---------------------------------------------------------------------------
create function public.add_holiday(p_institution_id uuid, p_date date, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_from timestamptz;
begin
  if auth.uid() is null or not private.can_manage_agenda(p_institution_id) then
    if auth.uid() is not null and exists (select 1 from public.institution where id = p_institution_id) then
      perform private.write_audit(p_institution_id, 'access_denied', 'holiday', null,
        jsonb_build_object('reason', 'Intentó agregar un feriado sin permiso'));
    end if;
    return null;
  end if;
  if p_date is null then
    raise exception 'Elegí el día.';
  end if;
  if v_name is null then
    raise exception 'Escribí el nombre del feriado.';
  end if;
  if exists (select 1 from public.holiday where institution_id = p_institution_id and holiday_date = p_date and deleted_at is null) then
    raise exception 'Ese día ya es feriado en la institución.';
  end if;

  insert into public.holiday (institution_id, holiday_date, name, origin)
  values (p_institution_id, p_date, v_name, 'institution')
  returning id into v_id;

  perform private.write_audit(p_institution_id, 'holiday_added', 'holiday', v_id,
    jsonb_build_object('date', p_date, 'name', v_name));

  v_from := p_date::timestamp at time zone 'America/Argentina/Mendoza';
  return jsonb_build_object('holiday_id', v_id,
    'affected', private.affected_appointments(p_institution_id, null, null, v_from, v_from + interval '1 day'));
end;
$$;

create function public.remove_holiday(p_institution_id uuid, p_holiday_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_holiday public.holiday%rowtype;
begin
  if auth.uid() is null or not private.can_manage_agenda(p_institution_id) then
    if auth.uid() is not null and exists (select 1 from public.institution where id = p_institution_id) then
      perform private.write_audit(p_institution_id, 'access_denied', 'holiday', p_holiday_id,
        jsonb_build_object('reason', 'Intentó quitar un feriado sin permiso'));
    end if;
    return false;
  end if;
  select * into v_holiday from public.holiday
  where institution_id = p_institution_id and id = p_holiday_id and deleted_at is null
  for update;
  if v_holiday.id is null then
    raise exception 'No encontramos ese feriado.';
  end if;

  update public.holiday set deleted_at = now() where id = p_holiday_id;
  perform private.write_audit(p_institution_id, 'holiday_removed', 'holiday', p_holiday_id,
    jsonb_build_object('date', v_holiday.holiday_date, 'name', v_holiday.name, 'origin', v_holiday.origin));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Dar turnos: ahora también rechaza feriados y horarios bloqueados.
-- Es la misma función de la semana 11 con esas dos validaciones agregadas.
-- ---------------------------------------------------------------------------
create or replace function private.book_appointment(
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
  v_holiday text;
  v_block record;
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

  -- Feriados y bloqueos (semana 12).
  select name into v_holiday from public.holiday
  where institution_id = p_institution_id and deleted_at is null
    and holiday_date = (p_starts_at at time zone 'America/Argentina/Mendoza')::date;
  if v_holiday is not null then
    raise exception 'Ese día es feriado: %.', v_holiday;
  end if;

  select b.reason, b.professional_id is not null as is_professional into v_block
  from public.agenda_block b
  where b.institution_id = p_institution_id and b.deleted_at is null
    and (b.professional_id = p_professional_id or b.site_id = v_site)
    and tstzrange(b.starts_at, b.ends_at) && tstzrange(p_starts_at, v_ends_at)
  limit 1;
  if v_block.reason is not null then
    if v_block.is_professional then
      raise exception 'El profesional tiene bloqueado ese horario: %.', v_block.reason;
    end if;
    raise exception 'La sede está cerrada en ese horario: %.', v_block.reason;
  end if;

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

-- ---------------------------------------------------------------------------
-- Cancelar (flujo 06): motivo obligatorio; se marca si canceló la institución. Libera el horario.
-- ---------------------------------------------------------------------------
create function public.cancel_appointment(p_institution_id uuid, p_appointment_id uuid, p_reason text, p_by_institution boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appointment public.appointment%rowtype;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  select * into v_appointment from public.appointment
  where institution_id = p_institution_id and id = p_appointment_id
  for update;
  if auth.uid() is null or v_appointment.id is null or not private.can_book(p_institution_id, v_appointment.professional_id) then
    if auth.uid() is not null and exists (select 1 from public.institution where id = p_institution_id) then
      perform private.write_audit(p_institution_id, 'access_denied', 'appointment', p_appointment_id,
        jsonb_build_object('reason', 'Intentó cancelar un turno sin permiso'));
    end if;
    return false;
  end if;
  if v_appointment.status not in ('scheduled', 'confirmed') then
    raise exception 'Solo se cancela un turno programado o confirmado.';
  end if;
  if v_reason is null then
    raise exception 'Escribí el motivo de la cancelación.';
  end if;
  if p_by_institution is null then
    raise exception 'Elegí quién cancela: el paciente o la institución.';
  end if;

  update public.appointment
     set status = 'cancelled', cancelled_at = clock_timestamp(), cancelled_by = auth.uid(),
         cancel_reason = v_reason, cancelled_by_institution = p_by_institution
   where id = p_appointment_id;

  perform private.write_audit(p_institution_id, 'appointment_cancelled', 'patient', v_appointment.patient_id,
    jsonb_build_object('professional', private.professional_name(v_appointment.professional_id),
                       'starts_at', v_appointment.starts_at,
                       'by', case when p_by_institution then 'La institución' else 'El paciente' end,
                       'reason', v_reason));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reprogramar (flujo 06): el original queda Reprogramado y apunta al nuevo, que se valida como cualquier turno.
-- ---------------------------------------------------------------------------
create function public.reschedule_appointment(
  p_institution_id uuid,
  p_appointment_id uuid,
  p_new_starts_at timestamptz,
  p_site_id uuid default null,
  p_overbook_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appointment public.appointment%rowtype;
  v_new_id uuid;
begin
  select * into v_appointment from public.appointment
  where institution_id = p_institution_id and id = p_appointment_id
  for update;
  if auth.uid() is null or v_appointment.id is null or not private.can_book(p_institution_id, v_appointment.professional_id) then
    if auth.uid() is not null and exists (select 1 from public.institution where id = p_institution_id) then
      perform private.write_audit(p_institution_id, 'access_denied', 'appointment', p_appointment_id,
        jsonb_build_object('reason', 'Intentó reprogramar un turno sin permiso'));
    end if;
    return null;
  end if;

  if v_appointment.status not in ('scheduled', 'confirmed') then
    raise exception 'Solo se reprograma un turno programado o confirmado.';
  end if;

  -- Primero se libera el horario (si el nuevo falla, todo se deshace).
  update public.appointment set status = 'rescheduled' where id = p_appointment_id;

  v_new_id := private.book_appointment(p_institution_id, v_appointment.patient_id, v_appointment.professional_id,
                                       v_appointment.session_type_id, p_new_starts_at, p_site_id, p_overbook_reason, null);

  update public.appointment set rescheduled_to_id = v_new_id where id = p_appointment_id;

  perform private.write_audit(p_institution_id, 'appointment_rescheduled', 'patient', v_appointment.patient_id,
    jsonb_build_object('professional', private.professional_name(v_appointment.professional_id),
                       'from', v_appointment.starts_at, 'to', p_new_starts_at));
  return v_new_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- La disponibilidad descuenta feriados y bloqueos (del profesional y de la sede).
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
    where not exists (select 1 from public.holiday h
                      where h.institution_id = p_institution_id and h.deleted_at is null and h.holiday_date = d.day::date)
  ),
  ranged as (
    select s.*,
           tstzrange(s.local_start at time zone 'America/Argentina/Mendoza', s.local_end at time zone 'America/Argentina/Mendoza') as span
    from slots s
  )
  select r.slot_date,
         r.local_start::time,
         r.local_end::time,
         lower(r.span),
         upper(r.span),
         r.site_id,
         r.site_name
  from ranged r
  where not exists (
          select 1 from public.appointment a
          where a.institution_id = p_institution_id and a.professional_id = p_professional_id
            and a.status not in ('cancelled', 'rescheduled')
            and tstzrange(a.starts_at, a.ends_at) && r.span)
    and not exists (
          select 1 from public.agenda_block b
          where b.institution_id = p_institution_id and b.deleted_at is null
            and (b.professional_id = p_professional_id or b.site_id = r.site_id)
            and tstzrange(b.starts_at, b.ends_at) && r.span)
  order by 1, 2;
end;
$$;

revoke all on function public.create_agenda_block(uuid, timestamptz, timestamptz, text, uuid, uuid) from public, anon;
revoke all on function public.remove_agenda_block(uuid, uuid) from public, anon;
revoke all on function public.add_holiday(uuid, date, text) from public, anon;
revoke all on function public.remove_holiday(uuid, uuid) from public, anon;
revoke all on function public.cancel_appointment(uuid, uuid, text, boolean) from public, anon;
revoke all on function public.reschedule_appointment(uuid, uuid, timestamptz, uuid, text) from public, anon;
grant execute on function public.create_agenda_block(uuid, timestamptz, timestamptz, text, uuid, uuid) to authenticated;
grant execute on function public.remove_agenda_block(uuid, uuid) to authenticated;
grant execute on function public.add_holiday(uuid, date, text) to authenticated;
grant execute on function public.remove_holiday(uuid, uuid) to authenticated;
grant execute on function public.cancel_appointment(uuid, uuid, text, boolean) to authenticated;
grant execute on function public.reschedule_appointment(uuid, uuid, timestamptz, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Permisos y RLS. Feriados y bloqueos se escriben solo con las funciones de arriba.
-- ---------------------------------------------------------------------------
revoke all on public.holiday, public.agenda_block from anon, authenticated;
grant select on public.holiday, public.agenda_block to authenticated;

alter table public.holiday enable row level security;
alter table public.agenda_block enable row level security;

create policy holiday_select_members on public.holiday
  for select to authenticated
  using (private.is_member(institution_id));

-- El bloqueo de un profesional (puede decir "licencia por enfermedad") lo ve quien ve su agenda.
-- Los de sede, todos los miembros.
create policy agenda_block_select_by_role on public.agenda_block
  for select to authenticated
  using (case when professional_id is not null then private.can_view_agenda(institution_id, professional_id)
              else private.is_member(institution_id) end);
