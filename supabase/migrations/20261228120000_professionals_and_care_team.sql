-- Semana 9 — Profesionales, horarios y equipo tratante.
-- Flujos: 03 (equipo tratante) y 21 (usuario y profesional no son lo mismo).
-- Decisiones del 04/12/2026 (ADR 0007):
--   · Disciplinas: catálogo propio de cada institución, con cinco por defecto.
--   · Matrícula: tipo (Nacional o Provincial, con provincia) y número. Opcional.
--   · El usuario se vincula desde la ficha del profesional, con una función auditada.
--   · Horarios por día de la semana y sede, con vigencia. Sin superposiciones.
--   · El equipo tratante lo arman Dirección, Coordinación y Administración.
--   · Profesional ve solo a los pacientes de cuyo equipo tratante forma parte hoy.

-- btree_gist: permite que una restricción de exclusión combine "igual" (profesional, día)
-- con "se superpone" (franja horaria, vigencia). Es una extensión estándar de PostgreSQL.
create extension if not exists btree_gist with schema extensions;

-- La fecha de hoy en Mendoza. La usan las funciones que validan vigencias.
create function private.local_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'America/Argentina/Mendoza')::date;
$$;

-- Roles que mantienen profesionales y horarios y arman equipos tratantes (decidido el 04/12/2026).
create function private.can_manage_professionals(p_institution_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_institution_id, array['director', 'coordinator', 'administration']);
$$;

revoke all on function private.can_manage_professionals(uuid) from public;
grant execute on function private.can_manage_professionals(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- discipline — Psicología, Psiquiatría, etc. Catálogo de cada institución.
-- code: solo en las que vienen por defecto; une la disciplina con su color (docs/diseno.md).
-- ---------------------------------------------------------------------------
create table public.discipline (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  code text check (code in ('psychology', 'psychiatry', 'social_work', 'nutrition', 'nursing')),
  name text not null check (length(trim(name)) > 0),
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz,
  updated_by uuid references auth.users (id),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id),
  unique (institution_id, id),
  unique (institution_id, code)
);

comment on table public.discipline is 'Disciplinas de los profesionales de cada institución. Se dan de baja, no se borran.';

create unique index discipline_name_unique_per_institution
  on public.discipline (institution_id, lower(name))
  where deleted_at is null;

create trigger set_audit_columns
  before insert or update on public.discipline
  for each row execute function private.set_audit_columns();

create trigger prevent_institution_change
  before update on public.discipline
  for each row execute function private.prevent_institution_change();

create trigger reject_delete
  before delete on public.discipline
  for each row execute function private.reject_delete();

create function private.create_default_disciplines()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.discipline (institution_id, code, name, sort_order)
  values (new.id, 'psychology', 'Psicología', 1),
         (new.id, 'psychiatry', 'Psiquiatría', 2),
         (new.id, 'social_work', 'Trabajo social', 3),
         (new.id, 'nutrition', 'Nutrición', 4),
         (new.id, 'nursing', 'Enfermería', 5);
  return new;
end;
$$;

create trigger create_default_disciplines
  after insert on public.institution
  for each row execute function private.create_default_disciplines();

insert into public.discipline (institution_id, code, name, sort_order)
select i.id, d.code, d.name, d.sort_order
from public.institution i
cross join (values
  ('psychology', 'Psicología', 1),
  ('psychiatry', 'Psiquiatría', 2),
  ('social_work', 'Trabajo social', 3),
  ('nutrition', 'Nutrición', 4),
  ('nursing', 'Enfermería', 5)
) as d(code, name, sort_order)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- professional — quien atiende. Puede no tener usuario (flujo 21).
-- ---------------------------------------------------------------------------
create table public.professional (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  first_name text not null check (length(trim(first_name)) > 0),
  last_name text not null check (length(trim(last_name)) > 0),
  discipline_id uuid not null,
  -- Matrícula: Nacional (MN) o Provincial (MP, con la provincia, código ISO 3166-2:AR).
  license_kind text check (license_kind in ('national', 'provincial')),
  license_province text check (license_province in (
    'AR-A', 'AR-B', 'AR-C', 'AR-D', 'AR-E', 'AR-F', 'AR-G', 'AR-H', 'AR-J', 'AR-K', 'AR-L', 'AR-M',
    'AR-N', 'AR-P', 'AR-Q', 'AR-R', 'AR-S', 'AR-T', 'AR-U', 'AR-V', 'AR-W', 'AR-X', 'AR-Y', 'AR-Z'
  )),
  license_number text,
  phone text,
  email text,
  -- Usuario con el que inicia sesión, si tiene. Se cambia solo con link_professional_user.
  user_id uuid references public.user_profile (id),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz,
  updated_by uuid references auth.users (id),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id),
  unique (institution_id, id),
  foreign key (institution_id, discipline_id) references public.discipline (institution_id, id),
  -- Sin tipo no hay número, y al revés. La provincial lleva provincia; la nacional, no.
  check ((license_kind is null) = (license_number is null)),
  check (license_number is null or length(trim(license_number)) > 0),
  check ((license_kind = 'provincial') = (license_province is not null))
);

comment on table public.professional is 'Profesionales que atienden en la institución: disciplina, matrícula y usuario vinculado. Se dan de baja, no se borran.';

-- La misma matrícula no se carga dos veces en la institución.
create unique index professional_license_unique
  on public.professional (institution_id, license_kind, coalesce(license_province, ''), upper(regexp_replace(license_number, '\s', '', 'g')))
  where deleted_at is null and license_number is not null;

-- Un usuario es, como mucho, un profesional en cada institución.
create unique index professional_user_unique
  on public.professional (institution_id, user_id)
  where deleted_at is null and user_id is not null;

create index professional_user_idx on public.professional (user_id) where deleted_at is null;

create trigger set_audit_columns
  before insert or update on public.professional
  for each row execute function private.set_audit_columns();

create trigger prevent_institution_change
  before update on public.professional
  for each row execute function private.prevent_institution_change();

create trigger reject_delete
  before delete on public.professional
  for each row execute function private.reject_delete();

-- ---------------------------------------------------------------------------
-- schedule_template — horarios de atención: día, franja y sede, con vigencia.
-- weekday: 1 = lunes … 7 = domingo (ISO). valid_to es el primer día en que ya no rige.
-- Si se quita el mismo día que empezaba, queda valid_from = valid_to (no rigió ningún día).
-- ---------------------------------------------------------------------------
create table public.schedule_template (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  professional_id uuid not null,
  site_id uuid not null,
  weekday smallint not null check (weekday between 1 and 7),
  start_time time not null,
  end_time time not null,
  valid_from date not null,
  valid_to date,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid references public.user_profile (id),
  ended_at timestamptz,
  ended_by uuid references public.user_profile (id),
  unique (institution_id, id),
  check (start_time < end_time),
  check (valid_to is null or valid_to >= valid_from),
  foreign key (institution_id, professional_id) references public.professional (institution_id, id),
  foreign key (institution_id, site_id) references public.site (institution_id, id),
  -- Una persona no atiende en dos lugares a la vez: sin franjas superpuestas el mismo día
  -- mientras las dos rijan, aunque sean en sedes distintas.
  constraint schedule_template_no_overlap exclude using gist (
    institution_id with =,
    professional_id with =,
    weekday with =,
    tsrange(date '2000-01-01' + start_time, date '2000-01-01' + end_time) with &&,
    daterange(valid_from, valid_to) with &&
  )
);

comment on table public.schedule_template is 'Días y franjas en que atiende cada profesional en cada sede, con vigencia. De acá sale la agenda. No se borran: se cierran.';

create index schedule_template_professional_idx on public.schedule_template (institution_id, professional_id, weekday);

-- Una franja no cambia: se cierra y se carga otra. Solo se completa su cierre, una vez.
create function private.guard_schedule_template()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Un horario no se borra: se quita desde una fecha' using errcode = 'insufficient_privilege';
  end if;
  if old.valid_to is not null
     or (new.institution_id, new.professional_id, new.site_id, new.weekday, new.start_time, new.end_time, new.valid_from, new.created_at, new.created_by)
        is distinct from (old.institution_id, old.professional_id, old.site_id, old.weekday, old.start_time, old.end_time, old.valid_from, old.created_at, old.created_by) then
    raise exception 'Un horario no se modifica: se quita y se carga uno nuevo' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger guard_schedule_template
  before update or delete on public.schedule_template
  for each row execute function private.guard_schedule_template();

-- ---------------------------------------------------------------------------
-- care_team_member — equipo tratante del paciente (flujo 03).
-- Define quién ve la historia clínica. valid_to: día en que dejó de integrarlo.
-- ---------------------------------------------------------------------------
create table public.care_team_member (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  patient_id uuid not null,
  professional_id uuid not null,
  team_role text not null check (team_role in ('lead', 'treating', 'consultant')),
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
  foreign key (institution_id, patient_id) references public.patient (institution_id, id),
  foreign key (institution_id, professional_id) references public.professional (institution_id, id)
);

comment on table public.care_team_member is 'Profesionales asignados a un paciente, con rol y vigencia. Integrarlo hoy da acceso a la historia clínica. No se borra: se cierra la vigencia.';

-- Cada profesional está una sola vez en el equipo vigente, y hay un solo Profesional a cargo.
create unique index care_team_member_one_active
  on public.care_team_member (institution_id, patient_id, professional_id)
  where valid_to is null;

create unique index care_team_member_one_lead
  on public.care_team_member (institution_id, patient_id)
  where valid_to is null and team_role = 'lead';

create index care_team_member_professional_idx on public.care_team_member (institution_id, professional_id) where valid_to is null;

create function private.guard_care_team_member()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Un integrante del equipo no se borra: se cierra su vigencia' using errcode = 'insufficient_privilege';
  end if;
  if old.valid_to is not null
     or (new.institution_id, new.patient_id, new.professional_id, new.team_role, new.valid_from, new.created_at, new.created_by)
        is distinct from (old.institution_id, old.patient_id, old.professional_id, old.team_role, old.valid_from, old.created_at, old.created_by) then
    raise exception 'Un integrante del equipo no se modifica: se quita y se suma de nuevo' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger guard_care_team_member
  before update or delete on public.care_team_member
  for each row execute function private.guard_care_team_member();

-- Dar de baja a un profesional: no si todavía integra equipos (hay que reasignar a sus pacientes);
-- sus horarios vigentes se cierran solos.
create function private.handle_professional_deactivation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_patients integer;
begin
  if new.deleted_at is not null and old.deleted_at is null then
    select count(*) into v_patients from public.care_team_member
    where institution_id = new.institution_id and professional_id = new.id and valid_to is null;
    if v_patients > 0 then
      raise exception 'Todavía integra el equipo tratante de % paciente(s). Quitalo de esos equipos antes de darlo de baja.', v_patients;
    end if;
    update public.schedule_template
       set valid_to = greatest(private.local_today(), valid_from), ended_at = clock_timestamp(), ended_by = auth.uid()
     where institution_id = new.institution_id and professional_id = new.id and valid_to is null;
  end if;
  return new;
end;
$$;

create trigger handle_professional_deactivation
  before update on public.professional
  for each row execute function private.handle_professional_deactivation();

-- ---------------------------------------------------------------------------
-- Acceso por relación (flujos 03 y 21): Profesional ve a un paciente si integra hoy
-- su equipo tratante, con su rol de Profesional activo y su ficha sin dar de baja.
-- ---------------------------------------------------------------------------
create function private.is_on_care_team(p_institution_id uuid, p_patient_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_institution_id, array['professional'])
     and exists (
       select 1
       from public.care_team_member c
       join public.professional pr on pr.institution_id = c.institution_id and pr.id = c.professional_id
       where c.institution_id = p_institution_id
         and c.patient_id = p_patient_id
         and c.valid_to is null
         and pr.user_id = auth.uid()
         and pr.deleted_at is null
     );
$$;

revoke all on function private.is_on_care_team(uuid, uuid) from public;
grant execute on function private.is_on_care_team(uuid, uuid) to authenticated;

create function private.can_read_patient(p_institution_id uuid, p_patient_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_read_patients(p_institution_id) or private.is_on_care_team(p_institution_id, p_patient_id);
$$;

revoke all on function private.can_read_patient(uuid, uuid) from public;
grant execute on function private.can_read_patient(uuid, uuid) to authenticated;

-- Las políticas de lectura de pacientes pasan a mirar también el equipo tratante.
drop policy patient_select_by_role on public.patient;
create policy patient_select_by_role on public.patient
  for select to authenticated
  using (private.can_read_patient(institution_id, id));

drop policy patient_status_history_select_by_role on public.patient_status_history;
create policy patient_status_history_select_by_role on public.patient_status_history
  for select to authenticated
  using (private.can_read_patient(institution_id, patient_id));

drop policy patient_contact_select_by_role on public.patient_contact;
create policy patient_contact_select_by_role on public.patient_contact
  for select to authenticated
  using (private.can_read_patient(institution_id, patient_id));

drop policy patient_coverage_select_by_role on public.patient_coverage;
create policy patient_coverage_select_by_role on public.patient_coverage
  for select to authenticated
  using (private.can_read_patient(institution_id, patient_id));

-- ---------------------------------------------------------------------------
-- Auditoría
-- ---------------------------------------------------------------------------
insert into public.audit_action (code, name) values
  ('care_team_member_added',     'Sumó a un profesional al equipo tratante'),
  ('care_team_member_removed',   'Quitó a un profesional del equipo tratante'),
  ('professional_user_linked',   'Vinculó un usuario a un profesional'),
  ('professional_user_unlinked', 'Desvinculó el usuario de un profesional');

-- Nombre del profesional para mensajes y auditoría: "Laura Funes".
create function private.professional_name(p_professional_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select first_name || ' ' || last_name from public.professional where id = p_professional_id;
$$;

revoke all on function private.professional_name(uuid) from public;

-- Registra el intento sin permiso y devuelve false (ADR 0006: sin error, para que quede el registro).
create function private.deny_professional_management(p_institution_id uuid, p_entity text, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and exists (select 1 from public.institution where id = p_institution_id) then
    perform private.write_audit(p_institution_id, 'access_denied', p_entity, null, jsonb_build_object('reason', p_reason));
  end if;
  return false;
end;
$$;

revoke all on function private.deny_professional_management(uuid, text, text) from public;

-- ---------------------------------------------------------------------------
-- Vincular (o desvincular, con p_user_id null) el usuario de un profesional.
-- Es un cambio de permisos: desde ahí, esa persona ve a los pacientes de sus equipos.
-- ---------------------------------------------------------------------------
create function public.link_professional_user(p_institution_id uuid, p_professional_id uuid, p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_professional public.professional%rowtype;
  v_user_name text;
begin
  if auth.uid() is null or not private.can_manage_professionals(p_institution_id) then
    return private.deny_professional_management(p_institution_id, 'professional', 'Intentó vincular un usuario a un profesional sin permiso');
  end if;

  select * into v_professional from public.professional
  where institution_id = p_institution_id and id = p_professional_id and deleted_at is null
  for update;
  if v_professional.id is null then
    raise exception 'No encontramos ese profesional.';
  end if;
  if v_professional.user_id is not distinct from p_user_id then
    raise exception 'Ya está así. No hay nada que cambiar.';
  end if;

  if p_user_id is not null then
    if not exists (
      select 1 from public.membership m join public.role r on r.id = m.role_id
      where m.institution_id = p_institution_id and m.user_id = p_user_id and m.deleted_at is null and r.code = 'professional'
    ) then
      raise exception 'Esa persona no tiene el rol Profesional en la institución. Pedile a Dirección que se lo dé.';
    end if;
    if exists (
      select 1 from public.professional
      where institution_id = p_institution_id and user_id = p_user_id and deleted_at is null and id <> p_professional_id
    ) then
      raise exception 'Ese usuario ya está vinculado a otro profesional.';
    end if;
  end if;

  update public.professional set user_id = p_user_id where id = p_professional_id;

  if p_user_id is null then
    select full_name into v_user_name from public.user_profile where id = v_professional.user_id;
    perform private.write_audit(p_institution_id, 'professional_user_unlinked', 'professional', p_professional_id,
      jsonb_build_object('professional', private.professional_name(p_professional_id), 'user', v_user_name));
  else
    select full_name into v_user_name from public.user_profile where id = p_user_id;
    perform private.write_audit(p_institution_id, 'professional_user_linked', 'professional', p_professional_id,
      jsonb_build_object('professional', private.professional_name(p_professional_id), 'user', v_user_name));
  end if;
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Horarios
-- ---------------------------------------------------------------------------
create function public.add_schedule_template(
  p_institution_id uuid,
  p_professional_id uuid,
  p_site_id uuid,
  p_weekday smallint,
  p_start_time time,
  p_end_time time,
  p_valid_from date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_valid_from date := coalesce(p_valid_from, private.local_today());
  v_clash record;
  v_id uuid;
begin
  if auth.uid() is null or not private.can_manage_professionals(p_institution_id) then
    perform private.deny_professional_management(p_institution_id, 'professional', 'Intentó cargar un horario sin permiso');
    return null;
  end if;

  if not exists (select 1 from public.professional where institution_id = p_institution_id and id = p_professional_id and deleted_at is null) then
    raise exception 'No encontramos ese profesional.';
  end if;
  if not exists (select 1 from public.site where institution_id = p_institution_id and id = p_site_id and deleted_at is null) then
    raise exception 'Elegí una sede de la institución.';
  end if;
  if p_weekday is null or p_weekday not between 1 and 7 then
    raise exception 'Elegí el día.';
  end if;
  if p_start_time is null or p_end_time is null then
    raise exception 'Escribí la hora de inicio y la de fin.';
  end if;
  if p_start_time >= p_end_time then
    raise exception 'La hora de fin tiene que ser posterior a la de inicio.';
  end if;
  if v_valid_from < private.local_today() then
    raise exception 'Un horario nuevo rige desde hoy o desde una fecha futura.';
  end if;

  select s.name, t.start_time, t.end_time into v_clash
  from public.schedule_template t join public.site s on s.id = t.site_id
  where t.institution_id = p_institution_id and t.professional_id = p_professional_id and t.weekday = p_weekday
    and t.start_time < p_end_time and p_start_time < t.end_time
    and daterange(t.valid_from, t.valid_to) && daterange(v_valid_from, null)
  limit 1;
  if v_clash.name is not null then
    raise exception 'Se superpone con el horario de % a % en %.',
      to_char(v_clash.start_time, 'HH24:MI'), to_char(v_clash.end_time, 'HH24:MI'), v_clash.name;
  end if;

  insert into public.schedule_template (institution_id, professional_id, site_id, weekday, start_time, end_time, valid_from, created_by)
  values (p_institution_id, p_professional_id, p_site_id, p_weekday, p_start_time, p_end_time, v_valid_from, auth.uid())
  returning id into v_id;
  return v_id;
exception
  when exclusion_violation then
    raise exception 'Se superpone con otro horario del profesional ese día.';
end;
$$;

-- Quitar un horario desde una fecha (hoy, si no se dice). Si todavía no había empezado, no rige nunca.
create function public.end_schedule_template(p_institution_id uuid, p_template_id uuid, p_valid_to date default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_template public.schedule_template%rowtype;
  v_valid_to date := coalesce(p_valid_to, private.local_today());
begin
  if auth.uid() is null or not private.can_manage_professionals(p_institution_id) then
    return private.deny_professional_management(p_institution_id, 'professional', 'Intentó quitar un horario sin permiso');
  end if;

  select * into v_template from public.schedule_template
  where institution_id = p_institution_id and id = p_template_id
  for update;
  if v_template.id is null then
    raise exception 'No encontramos ese horario.';
  end if;
  if v_template.valid_to is not null then
    raise exception 'Ese horario ya estaba quitado.';
  end if;
  if v_valid_to < private.local_today() then
    raise exception 'Un horario se quita desde hoy o desde una fecha futura: el pasado no se cambia.';
  end if;

  update public.schedule_template
     set valid_to = greatest(v_valid_to, v_template.valid_from), ended_at = clock_timestamp(), ended_by = auth.uid()
   where id = p_template_id;
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Equipo tratante (flujo 03). Cada alta y baja queda en la auditoría: es un cambio de permisos.
-- ---------------------------------------------------------------------------
create function private.team_role_name(p_team_role text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_team_role
    when 'lead' then 'Profesional a cargo'
    when 'treating' then 'Tratante'
    when 'consultant' then 'Interconsulta'
    else p_team_role
  end;
$$;

create function public.add_care_team_member(
  p_institution_id uuid,
  p_patient_id uuid,
  p_professional_id uuid,
  p_team_role text,
  p_valid_from date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_professional public.professional%rowtype;
  v_valid_from date := coalesce(p_valid_from, private.local_today());
  v_existing public.care_team_member%rowtype;
  v_id uuid;
begin
  if auth.uid() is null or not private.can_manage_professionals(p_institution_id) then
    perform private.deny_professional_management(p_institution_id, 'patient', 'Intentó cambiar un equipo tratante sin permiso');
    return null;
  end if;

  if not exists (select 1 from public.patient where institution_id = p_institution_id and id = p_patient_id and deleted_at is null) then
    raise exception 'No encontramos ese paciente.';
  end if;
  select * into v_professional from public.professional
  where institution_id = p_institution_id and id = p_professional_id and deleted_at is null;
  if v_professional.id is null then
    raise exception 'Elegí un profesional de la institución.';
  end if;
  -- Sumarse a un equipo sería darse acceso a una historia clínica (flujo 03).
  if v_professional.user_id = auth.uid() then
    raise exception 'No podés sumarte a vos a un equipo tratante. Pedíselo a otra persona de Dirección, Coordinación o Administración.';
  end if;
  if p_team_role is null or p_team_role not in ('lead', 'treating', 'consultant') then
    raise exception 'Elegí el rol en el equipo.';
  end if;
  if v_valid_from > private.local_today() then
    raise exception 'La fecha de inicio no puede ser futura.';
  end if;

  -- Se bloquea el paciente: dos altas al mismo tiempo no se pisan.
  perform 1 from public.patient where institution_id = p_institution_id and id = p_patient_id for update;

  select * into v_existing from public.care_team_member
  where institution_id = p_institution_id and patient_id = p_patient_id and professional_id = p_professional_id and valid_to is null;
  if v_existing.id is not null then
    raise exception '% ya integra el equipo como %.', private.professional_name(p_professional_id), private.team_role_name(v_existing.team_role);
  end if;
  if p_team_role = 'lead' then
    select * into v_existing from public.care_team_member
    where institution_id = p_institution_id and patient_id = p_patient_id and team_role = 'lead' and valid_to is null;
    if v_existing.id is not null then
      raise exception 'Ya hay un Profesional a cargo: %. Quitalo del equipo antes, o sumá a esta persona con otro rol.',
        private.professional_name(v_existing.professional_id);
    end if;
  end if;

  insert into public.care_team_member (institution_id, patient_id, professional_id, team_role, valid_from, created_by)
  values (p_institution_id, p_patient_id, p_professional_id, p_team_role, v_valid_from, auth.uid())
  returning id into v_id;

  perform private.write_audit(p_institution_id, 'care_team_member_added', 'patient', p_patient_id,
    jsonb_build_object('professional', private.professional_name(p_professional_id),
                       'team_role', private.team_role_name(p_team_role),
                       'valid_from', v_valid_from));
  return v_id;
end;
$$;

create function public.end_care_team_member(p_institution_id uuid, p_member_id uuid, p_reason text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member public.care_team_member%rowtype;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_today date := private.local_today();
begin
  if auth.uid() is null or not private.can_manage_professionals(p_institution_id) then
    return private.deny_professional_management(p_institution_id, 'patient', 'Intentó cambiar un equipo tratante sin permiso');
  end if;

  select * into v_member from public.care_team_member
  where institution_id = p_institution_id and id = p_member_id
  for update;
  if v_member.id is null then
    raise exception 'No encontramos a esa persona en el equipo.';
  end if;
  if v_member.valid_to is not null then
    raise exception 'Esa persona ya no integra el equipo.';
  end if;

  update public.care_team_member
     set valid_to = greatest(v_today, v_member.valid_from), ended_at = clock_timestamp(), ended_by = auth.uid(), end_reason = v_reason
   where id = p_member_id;

  perform private.write_audit(p_institution_id, 'care_team_member_removed', 'patient', v_member.patient_id,
    jsonb_build_object('professional', private.professional_name(v_member.professional_id),
                       'team_role', private.team_role_name(v_member.team_role),
                       'valid_from', v_member.valid_from,
                       'reason', v_reason));
  return true;
end;
$$;

revoke all on function public.link_professional_user(uuid, uuid, uuid) from public, anon;
revoke all on function public.add_schedule_template(uuid, uuid, uuid, smallint, time, time, date) from public, anon;
revoke all on function public.end_schedule_template(uuid, uuid, date) from public, anon;
revoke all on function public.add_care_team_member(uuid, uuid, uuid, text, date) from public, anon;
revoke all on function public.end_care_team_member(uuid, uuid, text) from public, anon;
grant execute on function public.link_professional_user(uuid, uuid, uuid) to authenticated;
grant execute on function public.add_schedule_template(uuid, uuid, uuid, smallint, time, time, date) to authenticated;
grant execute on function public.end_schedule_template(uuid, uuid, date) to authenticated;
grant execute on function public.add_care_team_member(uuid, uuid, uuid, text, date) to authenticated;
grant execute on function public.end_care_team_member(uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Permisos y RLS
-- ---------------------------------------------------------------------------
revoke all on public.discipline, public.professional, public.schedule_template, public.care_team_member from anon, authenticated;
grant select on public.discipline, public.professional, public.schedule_template, public.care_team_member to authenticated;
grant insert (institution_id, code, name, sort_order) on public.discipline to authenticated;
grant update (name, sort_order, deleted_at) on public.discipline to authenticated;
-- user_id no está: se cambia solo con link_professional_user, que lo audita.
grant insert (institution_id, first_name, last_name, discipline_id, license_kind, license_province, license_number, phone, email)
  on public.professional to authenticated;
grant update (first_name, last_name, discipline_id, license_kind, license_province, license_number, phone, email, deleted_at)
  on public.professional to authenticated;

alter table public.discipline enable row level security;
alter table public.professional enable row level security;
alter table public.schedule_template enable row level security;
alter table public.care_team_member enable row level security;

-- Catálogos y horarios: los ven todos los miembros (la agenda y la ficha los necesitan).
create policy discipline_select_members on public.discipline
  for select to authenticated
  using (private.is_member(institution_id));

create policy discipline_insert_by_role on public.discipline
  for insert to authenticated
  with check (private.can_manage_professionals(institution_id));

create policy discipline_update_by_role on public.discipline
  for update to authenticated
  using (private.can_manage_professionals(institution_id))
  with check (private.can_manage_professionals(institution_id));

create policy professional_select_members on public.professional
  for select to authenticated
  using (private.is_member(institution_id));

create policy professional_insert_by_role on public.professional
  for insert to authenticated
  with check (private.can_manage_professionals(institution_id));

create policy professional_update_by_role on public.professional
  for update to authenticated
  using (private.can_manage_professionals(institution_id))
  with check (private.can_manage_professionals(institution_id));

create policy schedule_template_select_members on public.schedule_template
  for select to authenticated
  using (private.is_member(institution_id));

-- El equipo tratante lo ve quien ve al paciente.
create policy care_team_member_select_by_role on public.care_team_member
  for select to authenticated
  using (private.can_read_patient(institution_id, patient_id));
