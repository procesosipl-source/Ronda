-- Semana 20 — Actividades grupales y encuentros con asistencia.
-- Flujo 09; reglas 1, 2, 3, 5, 6, 7, 10 y 11 de CLAUDE.md. Decisiones del 23/12/2026 (ADR 0018):
--   · Módulo "Grupos y talleres" (groups). Sin el módulo activo no se crean actividades.
--   · Crean actividades e inscriben Dirección, Coordinación, Administración y el coordinador del grupo.
--   · Inscribir suma al coordinador al equipo tratante, como dar un turno (ADR 0009). Nadie se suma solo:
--     si el coordinador no integra el equipo, la inscripción la hace otra persona.
--   · Toma asistencia y firma solo el coordinador del grupo. Firmar el encuentro crea, en la misma transacción,
--     una evolución firmada por cada presente (disciplina "Grupal"). El encuentro firmado no cambia más.
--   · No se marca asistencia de alguien no inscripto en la fecha del encuentro.

-- ---------------------------------------------------------------------------
-- group_activity — grupo o taller estable
-- ---------------------------------------------------------------------------
create table public.group_activity (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  name text not null check (length(trim(name)) > 0),
  professional_id uuid not null,
  site_id uuid,
  weekday smallint check (weekday between 1 and 7),
  start_time time,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz,
  updated_by uuid references auth.users (id),
  -- Finalizada: no se inscribe ni se cargan encuentros nuevos. Lo cargado se conserva.
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id),
  unique (institution_id, id),
  foreign key (institution_id, professional_id) references public.professional (institution_id, id),
  foreign key (institution_id, site_id) references public.site (institution_id, id)
);

comment on table public.group_activity is 'Actividades grupales (grupo DBT, taller…). Un grupo nuevo es una fila, no una columna. El profesional es quien lo coordina.';

create unique index group_activity_name_unique on public.group_activity (institution_id, lower(name)) where deleted_at is null;

create trigger set_audit_columns before insert or update on public.group_activity
  for each row execute function private.set_audit_columns();
create trigger prevent_institution_change before update on public.group_activity
  for each row execute function private.prevent_institution_change();
create trigger reject_delete before delete on public.group_activity
  for each row execute function private.reject_delete();

-- ---------------------------------------------------------------------------
-- group_enrollment — paciente inscripto en una actividad, con vigencia
-- ---------------------------------------------------------------------------
create table public.group_enrollment (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  group_activity_id uuid not null,
  patient_id uuid not null,
  valid_from date not null,
  valid_to date,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid references public.user_profile (id),
  ended_at timestamptz,
  ended_by uuid references public.user_profile (id),
  end_reason text,
  unique (institution_id, id),
  check (valid_to is null or valid_to >= valid_from),
  check ((valid_to is null) = (ended_at is null)),
  foreign key (institution_id, group_activity_id) references public.group_activity (institution_id, id),
  foreign key (institution_id, patient_id) references public.patient (institution_id, id)
);

comment on table public.group_enrollment is 'Inscripción paciente ↔ actividad grupal. Dar de baja cierra la vigencia; no se borra.';

create unique index group_enrollment_one_active on public.group_enrollment (institution_id, group_activity_id, patient_id) where valid_to is null;
create index group_enrollment_patient_idx on public.group_enrollment (institution_id, patient_id);

create trigger reject_delete before delete on public.group_enrollment
  for each row execute function private.reject_delete();

-- Solo se cierra la vigencia, una vez.
create function private.guard_group_enrollment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.valid_to is not null then
    raise exception 'Una inscripción terminada no se modifica.' using errcode = 'insufficient_privilege';
  end if;
  if (new.institution_id, new.group_activity_id, new.patient_id, new.valid_from, new.created_at, new.created_by)
     is distinct from (old.institution_id, old.group_activity_id, old.patient_id, old.valid_from, old.created_at, old.created_by) then
    raise exception 'De una inscripción solo se cierra la vigencia.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger guard_group_enrollment before update on public.group_enrollment
  for each row execute function private.guard_group_enrollment();

-- ---------------------------------------------------------------------------
-- group_session — un encuentro (una fecha concreta)
-- ---------------------------------------------------------------------------
create table public.group_session (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  group_activity_id uuid not null,
  session_date date not null,
  topic text,
  observation text,
  signed_at timestamptz,
  signed_by uuid references auth.users (id),
  signed_professional_name text,
  content_hash text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz,
  updated_by uuid references auth.users (id),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id),
  unique (institution_id, id),
  foreign key (institution_id, group_activity_id) references public.group_activity (institution_id, id),
  check ((signed_at is null) = (signed_by is null) and (signed_at is null) = (content_hash is null)),
  check (signed_at is null or (length(trim(coalesce(topic, ''))) > 0)),
  check (signed_at is null or deleted_at is null)
);

comment on table public.group_session is 'Encuentros de una actividad grupal. Borrador (lo edita el coordinador) o firmado (no cambia más).';

create unique index group_session_one_per_day on public.group_session (institution_id, group_activity_id, session_date) where deleted_at is null;

create trigger set_audit_columns before insert or update on public.group_session
  for each row execute function private.set_audit_columns();
create trigger reject_delete before delete on public.group_session
  for each row execute function private.reject_delete();

-- Regla 5: un encuentro firmado no se toca, aunque lo intente la base.
create function private.guard_group_session()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.signed_at is not null then
    raise exception 'Un encuentro firmado no se modifica. Las correcciones se agregan como adenda en cada evolución.'
      using errcode = 'insufficient_privilege';
  end if;
  if (new.institution_id, new.group_activity_id, new.session_date) is distinct from (old.institution_id, old.group_activity_id, old.session_date) then
    raise exception 'La actividad y la fecha de un encuentro no se cambian.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger guard_group_session before update on public.group_session
  for each row execute function private.guard_group_session();

-- ---------------------------------------------------------------------------
-- attendance — presente o ausente de cada inscripto en un encuentro (glosario)
-- ---------------------------------------------------------------------------
create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  group_session_id uuid not null,
  patient_id uuid not null,
  present boolean not null,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz,
  updated_by uuid references auth.users (id),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id),
  unique (institution_id, id),
  unique (group_session_id, patient_id),
  foreign key (institution_id, group_session_id) references public.group_session (institution_id, id),
  foreign key (institution_id, patient_id) references public.patient (institution_id, id)
);

comment on table public.attendance is 'Asistencia a un encuentro grupal: una fila por inscripto. En los turnos, la asistencia sale del estado del turno (ADR 0013).';

create trigger set_audit_columns before insert or update on public.attendance
  for each row execute function private.set_audit_columns();
create trigger reject_delete before delete on public.attendance
  for each row execute function private.reject_delete();

-- Solo inscriptos en la fecha del encuentro, y nada una vez firmado.
create function private.guard_attendance()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_session public.group_session%rowtype;
begin
  select * into v_session from public.group_session where id = new.group_session_id;
  if v_session.signed_at is not null then
    raise exception 'El encuentro ya está firmado: la asistencia no cambia.' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'UPDATE' and (new.group_session_id, new.patient_id) is distinct from (old.group_session_id, old.patient_id) then
    raise exception 'De la asistencia solo cambia si estuvo o no.' using errcode = 'insufficient_privilege';
  end if;
  if not exists (
    select 1 from public.group_enrollment e
    where e.institution_id = new.institution_id and e.group_activity_id = v_session.group_activity_id
      and e.patient_id = new.patient_id
      and e.valid_from <= v_session.session_date and (e.valid_to is null or e.valid_to >= v_session.session_date)
  ) then
    raise exception 'Ese paciente no está inscripto en el grupo en la fecha del encuentro. Primero se lo inscribe.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger guard_attendance before insert or update on public.attendance
  for each row execute function private.guard_attendance();

-- ---------------------------------------------------------------------------
-- La evolución que genera el encuentro
-- ---------------------------------------------------------------------------
alter table public.clinical_note add column group_session_id uuid;
alter table public.clinical_note
  add constraint clinical_note_group_session_fkey foreign key (institution_id, group_session_id) references public.group_session (institution_id, id);
create unique index clinical_note_one_per_group_session on public.clinical_note (group_session_id, patient_id) where group_session_id is not null;
comment on column public.clinical_note.group_session_id is 'Si la evolución salió de firmar un encuentro grupal, cuál.';

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------
create function private.can_manage_groups(p_institution_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_institution_id, array['director', 'coordinator', 'administration']);
$$;

-- Si la persona conectada es el profesional que coordina la actividad.
create function private.coordinates_group(p_institution_id uuid, p_activity_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_institution_id, array['professional'])
     and exists (
       select 1 from public.group_activity g
       join public.professional pr on pr.institution_id = g.institution_id and pr.id = g.professional_id
       where g.institution_id = p_institution_id and g.id = p_activity_id
         and pr.user_id = auth.uid() and pr.deleted_at is null
     );
$$;

-- Ve la actividad: quien ve pacientes, su coordinador o un profesional que atiende a algún inscripto.
create function private.can_view_group(p_institution_id uuid, p_activity_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_read_patients(p_institution_id)
      or private.coordinates_group(p_institution_id, p_activity_id)
      or exists (
        select 1 from public.group_enrollment e
        where e.institution_id = p_institution_id and e.group_activity_id = p_activity_id and e.valid_to is null
          and private.is_on_care_team(p_institution_id, e.patient_id)
      );
$$;

revoke all on function private.can_manage_groups(uuid) from public;
revoke all on function private.coordinates_group(uuid, uuid) from public;
revoke all on function private.can_view_group(uuid, uuid) from public;
grant execute on function private.can_manage_groups(uuid) to authenticated;
grant execute on function private.coordinates_group(uuid, uuid) to authenticated;
grant execute on function private.can_view_group(uuid, uuid) to authenticated;

create function private.require_groups_module(p_institution_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.module_enabled(p_institution_id, 'groups') then
    raise exception 'Tu institución no tiene activo el módulo Grupos y talleres.';
  end if;
end;
$$;

revoke all on function private.require_groups_module(uuid) from public;

insert into public.audit_action (code, name) values
  ('group_activity_changed', 'Cambió una actividad grupal'),
  ('group_enrollment_added', 'Inscribió a un paciente en un grupo'),
  ('group_enrollment_ended', 'Dio de baja a un paciente de un grupo'),
  ('group_session_signed',   'Firmó un encuentro grupal');

-- ---------------------------------------------------------------------------
-- Crear o cambiar una actividad
-- ---------------------------------------------------------------------------
create function public.save_group_activity(
  p_institution_id uuid,
  p_name text,
  p_professional_id uuid,
  p_site_id uuid default null,
  p_weekday smallint default null,
  p_start_time time default null,
  p_activity_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := trim(coalesce(p_name, ''));
  v_id uuid;
begin
  if auth.uid() is null or not private.can_manage_groups(p_institution_id) then
    perform private.deny_professional_management(p_institution_id, 'group_activity', 'Intentó crear o cambiar una actividad grupal sin permiso');
    return null;
  end if;
  perform private.require_groups_module(p_institution_id);
  if v_name = '' then
    raise exception 'Escribí el nombre de la actividad.';
  end if;
  if not exists (select 1 from public.professional where institution_id = p_institution_id and id = p_professional_id and deleted_at is null) then
    raise exception 'Elegí quién coordina la actividad.';
  end if;
  if exists (select 1 from public.group_activity where institution_id = p_institution_id and lower(name) = lower(v_name)
             and deleted_at is null and id is distinct from p_activity_id) then
    raise exception 'Ya hay una actividad con ese nombre.';
  end if;

  if p_activity_id is null then
    insert into public.group_activity (institution_id, name, professional_id, site_id, weekday, start_time)
    values (p_institution_id, v_name, p_professional_id, p_site_id, p_weekday, p_start_time)
    returning id into v_id;
  else
    update public.group_activity
       set name = v_name, professional_id = p_professional_id, site_id = p_site_id, weekday = p_weekday, start_time = p_start_time
     where institution_id = p_institution_id and id = p_activity_id and deleted_at is null
    returning id into v_id;
    if v_id is null then
      raise exception 'Esa actividad no existe o ya terminó.';
    end if;
  end if;

  perform private.write_audit(p_institution_id, 'group_activity_changed', 'group_activity', v_id,
    jsonb_build_object('name', v_name, 'coordinator', private.professional_name(p_professional_id),
                       'change', case when p_activity_id is null then 'created' else 'updated' end));
  return v_id;
end;
$$;

-- Finalizar una actividad: no se inscribe ni se cargan encuentros nuevos.
create function public.end_group_activity(p_institution_id uuid, p_activity_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  if auth.uid() is null or not private.can_manage_groups(p_institution_id) then
    return private.deny_professional_management(p_institution_id, 'group_activity', 'Intentó finalizar una actividad grupal sin permiso');
  end if;
  update public.group_activity set deleted_at = clock_timestamp()
   where institution_id = p_institution_id and id = p_activity_id and deleted_at is null
  returning name into v_name;
  if v_name is null then
    raise exception 'Esa actividad no existe o ya terminó.';
  end if;
  update public.group_enrollment
     set valid_to = private.local_today(), ended_at = clock_timestamp(), ended_by = auth.uid(), end_reason = 'Terminó la actividad'
   where institution_id = p_institution_id and group_activity_id = p_activity_id and valid_to is null;
  perform private.write_audit(p_institution_id, 'group_activity_changed', 'group_activity', p_activity_id,
    jsonb_build_object('name', v_name, 'change', 'ended'));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Inscribir y dar de baja
-- ---------------------------------------------------------------------------
create function public.enroll_in_group(p_institution_id uuid, p_activity_id uuid, p_patient_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_activity public.group_activity%rowtype;
  v_coordinator public.professional%rowtype;
begin
  select * into v_activity from public.group_activity
  where institution_id = p_institution_id and id = p_activity_id and deleted_at is null;
  if auth.uid() is null or v_activity.id is null
     or not (private.can_manage_groups(p_institution_id) or private.coordinates_group(p_institution_id, p_activity_id)) then
    return private.deny_professional_management(p_institution_id, 'group_enrollment', 'Intentó inscribir a un paciente en un grupo sin permiso');
  end if;
  perform private.require_groups_module(p_institution_id);
  if not exists (select 1 from public.patient where institution_id = p_institution_id and id = p_patient_id) then
    raise exception 'Elegí el paciente.';
  end if;
  if exists (select 1 from public.group_enrollment where institution_id = p_institution_id and group_activity_id = p_activity_id
             and patient_id = p_patient_id and valid_to is null) then
    raise exception 'Ese paciente ya está inscripto en el grupo.';
  end if;

  -- Equipo tratante (como al dar un turno, ADR 0009): el coordinador se suma, salvo que esté inscribiendo él mismo.
  select * into v_coordinator from public.professional where id = v_activity.professional_id;
  if not exists (select 1 from public.care_team_member where institution_id = p_institution_id and patient_id = p_patient_id
                 and professional_id = v_coordinator.id and valid_to is null) then
    if v_coordinator.user_id = auth.uid() then
      raise exception 'No integrás el equipo tratante de este paciente. Pedile a Coordinación o a Administración que lo inscriban: así quedás sumado al equipo.';
    end if;
    insert into public.care_team_member (institution_id, patient_id, professional_id, team_role, valid_from, created_by)
    values (p_institution_id, p_patient_id, v_coordinator.id, 'treating', private.local_today(), auth.uid());
    perform private.write_audit(p_institution_id, 'care_team_member_added', 'patient', p_patient_id,
      jsonb_build_object('professional', private.professional_name(v_coordinator.id),
                         'team_role', private.team_role_name('treating'),
                         'valid_from', private.local_today(),
                         'origin', 'Se sumó al inscribir al paciente en ' || v_activity.name));
  end if;

  insert into public.group_enrollment (institution_id, group_activity_id, patient_id, valid_from, created_by)
  values (p_institution_id, p_activity_id, p_patient_id, private.local_today(), auth.uid());
  perform private.write_audit(p_institution_id, 'group_enrollment_added', 'patient', p_patient_id,
    jsonb_build_object('group', v_activity.name));
  return true;
end;
$$;

create function public.end_group_enrollment(p_institution_id uuid, p_enrollment_id uuid, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_enrollment public.group_enrollment%rowtype;
  v_reason text := trim(coalesce(p_reason, ''));
begin
  select * into v_enrollment from public.group_enrollment where institution_id = p_institution_id and id = p_enrollment_id for update;
  if auth.uid() is null or v_enrollment.id is null
     or not (private.can_manage_groups(p_institution_id) or private.coordinates_group(p_institution_id, v_enrollment.group_activity_id)) then
    return private.deny_professional_management(p_institution_id, 'group_enrollment', 'Intentó dar de baja a un paciente de un grupo sin permiso');
  end if;
  if v_enrollment.valid_to is not null then
    raise exception 'Esa inscripción ya terminó.';
  end if;
  if v_reason = '' then
    raise exception 'Escribí el motivo de la baja.';
  end if;
  update public.group_enrollment
     set valid_to = private.local_today(), ended_at = clock_timestamp(), ended_by = auth.uid(), end_reason = v_reason
   where id = p_enrollment_id;
  perform private.write_audit(p_institution_id, 'group_enrollment_ended', 'patient', v_enrollment.patient_id,
    jsonb_build_object('group', (select name from public.group_activity where id = v_enrollment.group_activity_id), 'reason', v_reason));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Guardar el borrador de un encuentro con su asistencia (solo el coordinador).
-- p_present y p_absent: pacientes marcados presentes y ausentes. La asistencia no se borra (regla 6): se cambia.
-- ---------------------------------------------------------------------------
create function public.save_group_session(
  p_institution_id uuid,
  p_activity_id uuid,
  p_session_date date,
  p_topic text,
  p_observation text,
  p_present uuid[] default '{}',
  p_absent uuid[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.group_session%rowtype;
  v_patient uuid;
begin
  if auth.uid() is null or not private.coordinates_group(p_institution_id, p_activity_id) then
    perform private.deny_professional_management(p_institution_id, 'group_session', 'Intentó cargar un encuentro grupal sin coordinar el grupo');
    return null;
  end if;
  perform private.require_groups_module(p_institution_id);
  if p_session_date is null or p_session_date > private.local_today() then
    raise exception 'El encuentro se carga el día que se hace o después.';
  end if;
  if exists (select 1 from unnest(coalesce(p_present, '{}')) x join unnest(coalesce(p_absent, '{}')) y on x = y) then
    raise exception 'Un paciente no puede estar presente y ausente a la vez.';
  end if;

  select * into v_session from public.group_session
  where institution_id = p_institution_id and group_activity_id = p_activity_id and session_date = p_session_date and deleted_at is null
  for update;

  if v_session.id is null then
    if not exists (select 1 from public.group_activity where institution_id = p_institution_id and id = p_activity_id and deleted_at is null) then
      raise exception 'Esa actividad terminó: no se cargan encuentros nuevos.';
    end if;
    insert into public.group_session (institution_id, group_activity_id, session_date, topic, observation)
    values (p_institution_id, p_activity_id, p_session_date, nullif(trim(coalesce(p_topic, '')), ''), nullif(trim(coalesce(p_observation, '')), ''))
    returning * into v_session;
  else
    if v_session.signed_at is not null then
      raise exception 'Este encuentro ya está firmado: no se modifica.';
    end if;
    update public.group_session
       set topic = nullif(trim(coalesce(p_topic, '')), ''), observation = nullif(trim(coalesce(p_observation, '')), '')
     where id = v_session.id;
  end if;

  foreach v_patient in array coalesce(p_present, '{}') loop
    insert into public.attendance (institution_id, group_session_id, patient_id, present) values (p_institution_id, v_session.id, v_patient, true)
    on conflict (group_session_id, patient_id) do update set present = true where public.attendance.present is distinct from true;
  end loop;
  foreach v_patient in array coalesce(p_absent, '{}') loop
    insert into public.attendance (institution_id, group_session_id, patient_id, present) values (p_institution_id, v_session.id, v_patient, false)
    on conflict (group_session_id, patient_id) do update set present = false where public.attendance.present is distinct from false;
  end loop;
  return v_session.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Firmar el encuentro (regla 10): cierra el encuentro y crea una evolución firmada por cada presente.
-- ---------------------------------------------------------------------------
create function public.sign_group_session(p_institution_id uuid, p_session_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.group_session%rowtype;
  v_activity public.group_activity%rowtype;
  v_professional public.professional%rowtype;
  v_now timestamptz := clock_timestamp();
  v_body text;
  v_name text;
  v_note_id uuid;
  v_row record;
  v_count integer := 0;
begin
  select * into v_session from public.group_session where institution_id = p_institution_id and id = p_session_id for update;
  if auth.uid() is null or v_session.id is null or not private.coordinates_group(p_institution_id, v_session.group_activity_id) then
    perform private.deny_professional_management(p_institution_id, 'group_session', 'Intentó firmar un encuentro grupal sin coordinar el grupo');
    return null;
  end if;
  if v_session.signed_at is not null then
    raise exception 'Este encuentro ya está firmado.';
  end if;
  if v_session.topic is null then
    raise exception 'Cargá el tema trabajado antes de firmar.';
  end if;

  select * into v_activity from public.group_activity where id = v_session.group_activity_id;
  select * into v_professional from public.professional where id = v_activity.professional_id;
  v_name := v_professional.first_name || ' ' || v_professional.last_name;

  if exists (
    select 1 from public.group_enrollment e
    where e.institution_id = p_institution_id and e.group_activity_id = v_activity.id
      and e.valid_from <= v_session.session_date and (e.valid_to is null or e.valid_to >= v_session.session_date)
      and not exists (select 1 from public.attendance a where a.group_session_id = p_session_id and a.patient_id = e.patient_id)
  ) then
    raise exception 'Falta marcar la asistencia de algún inscripto.';
  end if;

  v_body := 'Encuentro grupal: ' || v_activity.name || E'\nTema: ' || v_session.topic
            || coalesce(E'\n\n' || v_session.observation, '');

  for v_row in select a.patient_id from public.attendance a where a.group_session_id = p_session_id and a.present loop
    v_note_id := gen_random_uuid();
    insert into public.clinical_note (id, institution_id, patient_id, professional_id, session_date, body, group_session_id,
      signed_at, signed_by, signed_professional_name, signed_discipline_name, signed_license_kind, signed_license_province,
      signed_license_number, content_hash)
    values (v_note_id, p_institution_id, v_row.patient_id, v_professional.id, v_session.session_date, v_body, p_session_id,
      v_now, auth.uid(), v_name, 'Grupal', v_professional.license_kind, v_professional.license_province, v_professional.license_number,
      private.clinical_note_hash(v_note_id, v_row.patient_id, v_professional.id, v_session.session_date, v_now, v_body));
    v_count := v_count + 1;
  end loop;

  update public.group_session
     set signed_at = v_now, signed_by = auth.uid(), signed_professional_name = v_name,
         content_hash = encode(extensions.digest(convert_to(concat_ws('|', p_session_id::text, v_activity.id::text, v_session.session_date::text,
           to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), v_body), 'UTF8'), 'sha256'), 'hex')
   where id = p_session_id;

  perform private.write_audit(p_institution_id, 'group_session_signed', 'group_activity', v_activity.id,
    jsonb_build_object('group', v_activity.name, 'session_date', v_session.session_date, 'notes_created', v_count));
  return v_count;
end;
$$;

revoke all on function public.save_group_activity(uuid, text, uuid, uuid, smallint, time, uuid) from public, anon;
revoke all on function public.end_group_activity(uuid, uuid) from public, anon;
revoke all on function public.enroll_in_group(uuid, uuid, uuid) from public, anon;
revoke all on function public.end_group_enrollment(uuid, uuid, text) from public, anon;
revoke all on function public.save_group_session(uuid, uuid, date, text, text, uuid[], uuid[]) from public, anon;
revoke all on function public.sign_group_session(uuid, uuid) from public, anon;
grant execute on function public.save_group_activity(uuid, text, uuid, uuid, smallint, time, uuid) to authenticated;
grant execute on function public.end_group_activity(uuid, uuid) to authenticated;
grant execute on function public.enroll_in_group(uuid, uuid, uuid) to authenticated;
grant execute on function public.end_group_enrollment(uuid, uuid, text) to authenticated;
grant execute on function public.save_group_session(uuid, uuid, date, text, text, uuid[], uuid[]) to authenticated;
grant execute on function public.sign_group_session(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS: la aplicación solo lee.
-- ---------------------------------------------------------------------------
revoke all on public.group_activity, public.group_enrollment, public.group_session, public.attendance from anon, authenticated;
grant select on public.group_activity, public.group_enrollment, public.group_session, public.attendance to authenticated;

alter table public.group_activity enable row level security;
alter table public.group_enrollment enable row level security;
alter table public.group_session enable row level security;
alter table public.attendance enable row level security;

create policy group_activity_select on public.group_activity
  for select to authenticated
  using (private.can_view_group(institution_id, id));

-- Inscriptos: quien gestiona grupos y el coordinador ven todos; otro profesional, solo los de sus pacientes.
create policy group_enrollment_select on public.group_enrollment
  for select to authenticated
  using (private.can_read_patients(institution_id)
         or private.coordinates_group(institution_id, group_activity_id)
         or private.is_on_care_team(institution_id, patient_id));

-- El tema y la observación son contenido clínico: los ve el coordinador, Dirección y Coordinación.
create policy group_session_select on public.group_session
  for select to authenticated
  using (private.coordinates_group(institution_id, group_activity_id)
         or private.has_role(institution_id, array['director', 'coordinator']));

-- La asistencia la ven quienes gestionan el grupo y el coordinador; otro profesional, la de sus pacientes.
create policy attendance_select on public.attendance
  for select to authenticated
  using (private.can_manage_groups(institution_id)
         or private.is_on_care_team(institution_id, patient_id)
         or exists (select 1 from public.group_session s where s.id = group_session_id
                    and private.coordinates_group(s.institution_id, s.group_activity_id)));
