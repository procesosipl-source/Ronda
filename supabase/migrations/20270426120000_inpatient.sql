-- Semanas 33, 34 y 35 — Habitaciones y camas, ingreso a internación, prórrogas y egreso (flujos 11, 12 y 13).
-- Reglas 1, 2, 3, 6, 7, 10 y 11 de CLAUDE.md. Decisiones del 29/12/2026 (ADR 0025):
--   · Sede → habitación → cama. Una cama tiene a lo sumo una ocupación abierta; las ocupaciones se cierran, no se borran.
--   · Ingresar (Dirección y Administración) es una operación: internación + ocupación + auditoría. Los efectos del
--     flujo 11 salen de la internación abierta, no se copian: modalidad Internación, Enfermería ve la HC,
--     no se dan turnos ambulatorios.
--   · Días: transcurridos = hoy − ingreso; autorizados = los del ingreso + prórrogas aprobadas. Se calculan.
--     Aviso con 5 días o menos (configurable). Exceder no bloquea.
--   · Internación involuntaria (Ley 26.657): se marca y se registran sus comunicaciones. El encuadre exacto queda
--     pendiente de validar con especialistas (contexto-proyecto §8).
--   · Egreso: una operación que cierra la cama; avisa lo pendiente, no bloquea. Enfermería solo registra un retiro voluntario.

alter table public.institution_setting add column inpatient_days_warning integer not null default 5 check (inpatient_days_warning between 0 and 60);

create table public.room (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  site_id uuid not null,
  name text not null check (length(trim(name)) > 0),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz,
  updated_by uuid references auth.users (id),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id),
  unique (institution_id, id),
  foreign key (institution_id, site_id) references public.site (institution_id, id)
);

comment on table public.room is 'Habitación de una sede. Configuración de la institución; se da de baja, no se borra.';

create unique index room_name_unique on public.room (institution_id, site_id, lower(name)) where deleted_at is null;

create trigger set_audit_columns before insert or update on public.room for each row execute function private.set_audit_columns();
create trigger prevent_institution_change before update on public.room for each row execute function private.prevent_institution_change();
create trigger reject_delete before delete on public.room for each row execute function private.reject_delete();

create table public.bed (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  room_id uuid not null,
  name text not null check (length(trim(name)) > 0),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz,
  updated_by uuid references auth.users (id),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id),
  unique (institution_id, id),
  foreign key (institution_id, room_id) references public.room (institution_id, id)
);

comment on table public.bed is 'Cama de una habitación. Se da de baja, no se borra.';

create unique index bed_name_unique on public.bed (institution_id, room_id, lower(name)) where deleted_at is null;

create trigger set_audit_columns before insert or update on public.bed for each row execute function private.set_audit_columns();
create trigger prevent_institution_change before update on public.bed for each row execute function private.prevent_institution_change();
create trigger reject_delete before delete on public.bed for each row execute function private.reject_delete();

create table public.admission (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  patient_id uuid not null,
  admitted_at timestamptz not null,
  admission_kind text not null default 'voluntary' check (admission_kind in ('voluntary', 'involuntary')),
  reason text not null check (length(trim(reason)) > 0),
  indicated_by uuid,
  payer_id uuid,
  authorized_days integer check (authorized_days is null or authorized_days >= 0),
  pending_authorization boolean not null default false,
  discharged_at timestamptz,
  discharge_kind text check (discharge_kind in ('medical', 'referral', 'voluntary_withdrawal', 'absconded')),
  discharge_reason text,
  discharged_by uuid references public.user_profile (id),
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid references public.user_profile (id),
  updated_at timestamptz,
  updated_by uuid references public.user_profile (id),
  unique (institution_id, id),
  check (discharged_at is null or discharged_at >= admitted_at),
  check ((discharged_at is null) = (discharge_kind is null)),
  foreign key (institution_id, patient_id) references public.patient (institution_id, id),
  foreign key (institution_id, indicated_by) references public.professional (institution_id, id),
  foreign key (institution_id, payer_id) references public.payer (institution_id, id)
);

comment on table public.admission is 'Episodio de internación: ingreso, días autorizados y egreso. Una abierta por paciente. No se borra.';

create unique index admission_one_open on public.admission (institution_id, patient_id) where discharged_at is null;
create index admission_patient_idx on public.admission (institution_id, patient_id, admitted_at);

create trigger reject_delete before delete on public.admission for each row execute function private.reject_delete();
create trigger prevent_institution_change before update on public.admission for each row execute function private.prevent_institution_change();

-- Un egreso registrado no cambia; el ingreso tampoco (paciente, fecha, tipo).
create function private.guard_admission()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.discharged_at is not null then
    raise exception 'Una internación con egreso registrado no se modifica.' using errcode = 'insufficient_privilege';
  end if;
  if (new.patient_id, new.admitted_at, new.admission_kind, new.created_at, new.created_by)
     is distinct from (old.patient_id, old.admitted_at, old.admission_kind, old.created_at, old.created_by) then
    raise exception 'El ingreso no se modifica.' using errcode = 'insufficient_privilege';
  end if;
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  return new;
end;
$$;

create trigger guard_admission before update on public.admission for each row execute function private.guard_admission();

create table public.bed_occupancy (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  admission_id uuid not null,
  bed_id uuid not null,
  started_at timestamptz not null,
  ended_at timestamptz,
  end_reason text check (end_reason in ('transfer', 'discharge')),
  created_by uuid references public.user_profile (id),
  ended_by uuid references public.user_profile (id),
  unique (institution_id, id),
  check ((ended_at is null) = (end_reason is null)),
  check (ended_at is null or ended_at >= started_at),
  foreign key (institution_id, admission_id) references public.admission (institution_id, id),
  foreign key (institution_id, bed_id) references public.bed (institution_id, id)
);

comment on table public.bed_occupancy is 'Quién estuvo en cada cama y cuándo. Se cierra al cambiar de cama o al egreso; no se borra.';

create unique index bed_occupancy_one_per_bed on public.bed_occupancy (bed_id) where ended_at is null;
create unique index bed_occupancy_one_per_admission on public.bed_occupancy (admission_id) where ended_at is null;

create trigger reject_delete before delete on public.bed_occupancy for each row execute function private.reject_delete();

-- Una cama no se libera sin registrar el egreso o el cambio (flujo 13): de una ocupación solo se cierra la vigencia, una vez.
create function private.guard_bed_occupancy()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.ended_at is not null
     or (new.institution_id, new.admission_id, new.bed_id, new.started_at, new.created_by)
        is distinct from (old.institution_id, old.admission_id, old.bed_id, old.started_at, old.created_by) then
    raise exception 'Una ocupación de cama no se modifica.' using errcode = 'insufficient_privilege';
  end if;
  if current_setting('app.bed_release', true) is distinct from 'on' then
    raise exception 'La cama se libera registrando el egreso o el cambio de cama.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger guard_bed_occupancy before update on public.bed_occupancy for each row execute function private.guard_bed_occupancy();

create table public.admission_extension (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  admission_id uuid not null,
  requested_days integer not null check (requested_days > 0),
  reason text not null check (length(trim(reason)) > 0),
  status text not null default 'requested' check (status in ('requested', 'approved', 'rejected')),
  approved_days integer check (approved_days is null or approved_days > 0),
  response_reason text,
  requested_at timestamptz not null default clock_timestamp(),
  requested_by uuid references public.user_profile (id),
  responded_at timestamptz,
  responded_by uuid references public.user_profile (id),
  unique (institution_id, id),
  check ((status = 'approved') = (approved_days is not null)),
  check ((status = 'requested') = (responded_at is null)),
  foreign key (institution_id, admission_id) references public.admission (institution_id, id)
);

comment on table public.admission_extension is 'Prórroga de días de internación pedida a la obra social, con su respuesta. No se borra.';

create trigger reject_delete before delete on public.admission_extension for each row execute function private.reject_delete();

create function private.guard_admission_extension()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status <> 'requested'
     or (new.admission_id, new.requested_days, new.reason, new.requested_at, new.requested_by)
        is distinct from (old.admission_id, old.requested_days, old.reason, old.requested_at, old.requested_by) then
    raise exception 'Una prórroga respondida no se modifica.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger guard_admission_extension before update on public.admission_extension for each row execute function private.guard_admission_extension();

-- Comunicaciones obligatorias de la internación involuntaria (Ley 26.657, arts. 21 y 24).
create table public.involuntary_communication (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  admission_id uuid not null,
  recipient text not null check (length(trim(recipient)) > 0),
  communicated_at timestamptz not null,
  notes text,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid references public.user_profile (id),
  unique (institution_id, id),
  foreign key (institution_id, admission_id) references public.admission (institution_id, id)
);

comment on table public.involuntary_communication is 'Cada comunicación obligatoria de una internación involuntaria: a quién, cuándo y qué. Solo inserción.';

create trigger reject_change before update or delete on public.involuntary_communication for each row execute function private.reject_change();

insert into public.audit_action (code, name) values
  ('bed_changed',               'Cambió las habitaciones o camas'),
  ('patient_admitted',          'Registró un ingreso a internación'),
  ('bed_transfer',              'Cambió de cama a un paciente internado'),
  ('admission_days_changed',    'Cambió los días autorizados de una internación'),
  ('admission_extension',       'Pidió o registró la respuesta de una prórroga'),
  ('involuntary_communication', 'Registró una comunicación de internación involuntaria'),
  ('patient_discharged',        'Registró un egreso de internación');

-- ---------------------------------------------------------------------------
-- Auxiliares y permisos
-- ---------------------------------------------------------------------------
create function private.require_inpatient_module(p_institution_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.module_enabled(p_institution_id, 'inpatient') then
    raise exception 'Tu institución no tiene activo el módulo Internación.';
  end if;
end;
$$;

create function private.open_admission(p_institution_id uuid, p_patient_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.admission where institution_id = p_institution_id and patient_id = p_patient_id and discharged_at is null;
$$;

create function private.can_manage_beds(p_institution_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_institution_id, array['director', 'administration']);
$$;

-- Ve el mapa de camas y los días: Dirección, Coordinación, Administración y Enfermería (los profesionales, sus pacientes).
create function private.can_view_inpatients(p_institution_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_institution_id, array['director', 'coordinator', 'administration', 'nursing']);
$$;

-- Enfermería ve a los pacientes internados (flujo 11) mientras dure la internación.
create function private.is_nursing_inpatient(p_institution_id uuid, p_patient_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_institution_id, array['nursing'])
     and private.open_admission(p_institution_id, p_patient_id) is not null;
$$;

revoke all on function private.require_inpatient_module(uuid) from public;
revoke all on function private.open_admission(uuid, uuid) from public;
revoke all on function private.can_manage_beds(uuid) from public;
revoke all on function private.can_view_inpatients(uuid) from public;
revoke all on function private.is_nursing_inpatient(uuid, uuid) from public;
grant execute on function private.can_manage_beds(uuid) to authenticated;
grant execute on function private.can_view_inpatients(uuid) to authenticated;
grant execute on function private.is_nursing_inpatient(uuid, uuid) to authenticated;
grant execute on function private.open_admission(uuid, uuid) to authenticated;

-- Las reglas de acceso a la ficha y a la HC suman a Enfermería con los internados.
create or replace function private.can_read_patient(p_institution_id uuid, p_patient_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_read_patients(p_institution_id)
      or private.is_on_care_team(p_institution_id, p_patient_id)
      or private.is_nursing_inpatient(p_institution_id, p_patient_id);
$$;

create or replace function private.can_read_clinical_notes(p_institution_id uuid, p_patient_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_institution_id, array['director', 'coordinator'])
      or private.is_on_care_team(p_institution_id, p_patient_id)
      or private.is_nursing_inpatient(p_institution_id, p_patient_id);
$$;

-- Modalidad (ADR 0021): Internación si tenía una internación abierta ese día.
create or replace function private.patient_modality(p_institution_id uuid, p_patient_id uuid, p_date date)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when exists (
    select 1 from public.admission a
    where a.institution_id = p_institution_id and a.patient_id = p_patient_id
      and (a.admitted_at at time zone 'America/Argentina/Mendoza')::date <= p_date
      and (a.discharged_at is null or (a.discharged_at at time zone 'America/Argentina/Mendoza')::date > p_date)
  ) then 'inpatient' else 'outpatient' end;
$$;

-- Días internado en el mes, para la prefacturación (ADR 0023): cuenta el día de ingreso, no el de egreso.
create or replace function private.patient_inpatient_days(p_institution_id uuid, p_patient_id uuid, p_period date)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(greatest(0,
           least(coalesce((a.discharged_at at time zone 'America/Argentina/Mendoza')::date, private.local_today() + 1),
                 (p_period + interval '1 month')::date)
           - greatest((a.admitted_at at time zone 'America/Argentina/Mendoza')::date, p_period))), 0)::integer
  from public.admission a
  where a.institution_id = p_institution_id and a.patient_id = p_patient_id;
$$;

-- Días de una internación (flujo 12). Se calculan, no se cargan.
create function private.admission_days(p_admission_id uuid)
returns table (elapsed integer, authorized integer, remaining integer, warning text)
language sql
stable
security definer
set search_path = ''
as $$
  select d.elapsed, d.authorized, d.authorized - d.elapsed,
         case when d.authorized is null then 'pending'
              when d.authorized - d.elapsed <= 0 then 'exceeded'
              when d.authorized - d.elapsed <= coalesce(s.inpatient_days_warning, 5) then 'warning'
              else 'ok' end
  from (
    select a.institution_id,
           (coalesce((a.discharged_at at time zone 'America/Argentina/Mendoza')::date, private.local_today())
             - (a.admitted_at at time zone 'America/Argentina/Mendoza')::date)::integer as elapsed,
           case when a.authorized_days is null and not exists (select 1 from public.admission_extension e where e.admission_id = a.id and e.status = 'approved')
                then null
                else coalesce(a.authorized_days, 0) + coalesce((select sum(e.approved_days) from public.admission_extension e where e.admission_id = a.id and e.status = 'approved'), 0)::integer
           end as authorized
    from public.admission a where a.id = p_admission_id
  ) d
  left join public.institution_setting s on s.institution_id = d.institution_id;
$$;

revoke all on function private.admission_days(uuid) from public;

-- Internado: no se dan turnos ambulatorios (flujo 11).
create function private.reject_inpatient_appointment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.open_admission(new.institution_id, new.patient_id) is not null then
    raise exception 'El paciente está internado: no se le dan turnos ambulatorios. Se agendan después del egreso.';
  end if;
  return new;
end;
$$;

create trigger reject_inpatient_appointment before insert on public.appointment
  for each row execute function private.reject_inpatient_appointment();

-- ---------------------------------------------------------------------------
-- Habitaciones y camas (Dirección y Administración)
-- ---------------------------------------------------------------------------
create function public.save_room(p_institution_id uuid, p_site_id uuid, p_name text, p_room_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or not private.can_manage_beds(p_institution_id) then
    perform private.deny_professional_management(p_institution_id, 'room', 'Intentó cambiar las habitaciones sin permiso');
    return null;
  end if;
  perform private.require_inpatient_module(p_institution_id);
  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Escribí el nombre de la habitación.';
  end if;
  if not exists (select 1 from public.site where institution_id = p_institution_id and id = p_site_id and deleted_at is null) then
    raise exception 'Elegí una sede.';
  end if;
  if exists (select 1 from public.room where institution_id = p_institution_id and site_id = p_site_id and lower(name) = lower(trim(p_name))
             and deleted_at is null and id is distinct from p_room_id) then
    raise exception 'Ya hay una habitación con ese nombre en la sede.';
  end if;
  if p_room_id is null then
    insert into public.room (institution_id, site_id, name) values (p_institution_id, p_site_id, trim(p_name)) returning id into v_id;
  else
    update public.room set name = trim(p_name) where institution_id = p_institution_id and id = p_room_id and deleted_at is null returning id into v_id;
    if v_id is null then raise exception 'Esa habitación no existe.'; end if;
  end if;
  perform private.write_audit(p_institution_id, 'bed_changed', 'room', v_id, jsonb_build_object('room', trim(p_name)));
  return v_id;
end;
$$;

create function public.save_bed(p_institution_id uuid, p_room_id uuid, p_name text, p_bed_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or not private.can_manage_beds(p_institution_id) then
    perform private.deny_professional_management(p_institution_id, 'bed', 'Intentó cambiar las camas sin permiso');
    return null;
  end if;
  perform private.require_inpatient_module(p_institution_id);
  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Escribí el nombre de la cama.';
  end if;
  if not exists (select 1 from public.room where institution_id = p_institution_id and id = p_room_id and deleted_at is null) then
    raise exception 'Elegí una habitación.';
  end if;
  if exists (select 1 from public.bed where institution_id = p_institution_id and room_id = p_room_id and lower(name) = lower(trim(p_name))
             and deleted_at is null and id is distinct from p_bed_id) then
    raise exception 'Ya hay una cama con ese nombre en la habitación.';
  end if;
  if p_bed_id is null then
    insert into public.bed (institution_id, room_id, name) values (p_institution_id, p_room_id, trim(p_name)) returning id into v_id;
  else
    update public.bed set name = trim(p_name) where institution_id = p_institution_id and id = p_bed_id and deleted_at is null returning id into v_id;
    if v_id is null then raise exception 'Esa cama no existe.'; end if;
  end if;
  perform private.write_audit(p_institution_id, 'bed_changed', 'bed', v_id, jsonb_build_object('bed', trim(p_name)));
  return v_id;
end;
$$;

create function public.deactivate_bed(p_institution_id uuid, p_bed_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.can_manage_beds(p_institution_id) then
    return private.deny_professional_management(p_institution_id, 'bed', 'Intentó dar de baja una cama sin permiso');
  end if;
  if exists (select 1 from public.bed_occupancy where bed_id = p_bed_id and ended_at is null) then
    raise exception 'La cama está ocupada: primero cambiá de cama al paciente.';
  end if;
  update public.bed set deleted_at = clock_timestamp() where institution_id = p_institution_id and id = p_bed_id and deleted_at is null;
  if not found then raise exception 'Esa cama no existe.'; end if;
  perform private.write_audit(p_institution_id, 'bed_changed', 'bed', p_bed_id, jsonb_build_object('change', 'deactivated'));
  return true;
end;
$$;

create function private.require_free_bed(p_institution_id uuid, p_bed_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.bed where institution_id = p_institution_id and id = p_bed_id and deleted_at is null) then
    raise exception 'Elegí una cama.';
  end if;
  perform 1 from public.bed where id = p_bed_id for update;
  if exists (select 1 from public.bed_occupancy where bed_id = p_bed_id and ended_at is null) then
    raise exception 'Esa cama está ocupada: elegí otra.';
  end if;
end;
$$;

revoke all on function private.require_free_bed(uuid, uuid) from public;

-- ---------------------------------------------------------------------------
-- Ingreso (flujo 11, regla 10)
-- ---------------------------------------------------------------------------
create function public.admit_patient(
  p_institution_id uuid,
  p_patient_id uuid,
  p_bed_id uuid,
  p_reason text,
  p_authorized_days integer default null,
  p_admission_kind text default 'voluntary',
  p_indicated_by uuid default null,
  p_admitted_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_at timestamptz := coalesce(p_admitted_at, clock_timestamp());
  v_payer uuid;
  v_id uuid;
begin
  if auth.uid() is null or not private.can_manage_beds(p_institution_id) then
    perform private.deny_professional_management(p_institution_id, 'admission', 'Intentó registrar un ingreso a internación sin permiso');
    return null;
  end if;
  perform private.require_inpatient_module(p_institution_id);
  if not exists (select 1 from public.patient where institution_id = p_institution_id and id = p_patient_id and deleted_at is null) then
    raise exception 'Ese paciente no existe.';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Escribí el motivo de la internación.';
  end if;
  if p_admission_kind not in ('voluntary', 'involuntary') then
    raise exception 'Elegí si la internación es voluntaria o involuntaria.';
  end if;
  if v_at > clock_timestamp() + interval '5 minutes' then
    raise exception 'El ingreso no puede ser en el futuro.';
  end if;
  if p_authorized_days is not null and p_authorized_days < 0 then
    raise exception 'Los días autorizados no pueden ser negativos.';
  end if;
  if p_indicated_by is not null and not exists (select 1 from public.professional where institution_id = p_institution_id and id = p_indicated_by and deleted_at is null) then
    raise exception 'Elegí el profesional que indicó la internación.';
  end if;
  perform 1 from public.patient where id = p_patient_id for update;
  if private.open_admission(p_institution_id, p_patient_id) is not null then
    raise exception 'El paciente ya está internado.';
  end if;
  perform private.require_free_bed(p_institution_id, p_bed_id);
  v_payer := private.patient_payer_on(p_institution_id, p_patient_id, (v_at at time zone 'America/Argentina/Mendoza')::date);

  insert into public.admission (institution_id, patient_id, admitted_at, admission_kind, reason, indicated_by, payer_id,
                                authorized_days, pending_authorization, created_by)
  values (p_institution_id, p_patient_id, v_at, p_admission_kind, trim(p_reason), p_indicated_by, v_payer,
          p_authorized_days,
          -- Sin días y con obra social (no Particular): urgencia pendiente de autorización.
          p_authorized_days is null and coalesce((select kind from public.payer where id = v_payer), 'private') <> 'private',
          auth.uid())
  returning id into v_id;

  insert into public.bed_occupancy (institution_id, admission_id, bed_id, started_at, created_by)
  values (p_institution_id, v_id, p_bed_id, v_at, auth.uid());

  perform private.write_audit(p_institution_id, 'patient_admitted', 'patient', p_patient_id,
    jsonb_build_object('admission_id', v_id, 'bed', (select r.name || ' · ' || b.name from public.bed b join public.room r on r.id = b.room_id where b.id = p_bed_id),
                       'authorized_days', p_authorized_days, 'kind', p_admission_kind));
  return v_id;
end;
$$;

-- Cambio de cama: Dirección, Administración y Enfermería.
create function public.transfer_bed(p_institution_id uuid, p_admission_id uuid, p_bed_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_occupancy public.bed_occupancy%rowtype;
begin
  if auth.uid() is null or not private.has_role(p_institution_id, array['director', 'administration', 'nursing']) then
    return private.deny_professional_management(p_institution_id, 'admission', 'Intentó cambiar de cama a un paciente sin permiso');
  end if;
  select o.* into v_occupancy from public.bed_occupancy o
  join public.admission a on a.id = o.admission_id and a.discharged_at is null
  where o.institution_id = p_institution_id and o.admission_id = p_admission_id and o.ended_at is null
  for update of o;
  if v_occupancy.id is null then
    raise exception 'Esa internación no está abierta.';
  end if;
  if v_occupancy.bed_id = p_bed_id then
    raise exception 'El paciente ya está en esa cama.';
  end if;
  perform private.require_free_bed(p_institution_id, p_bed_id);
  perform set_config('app.bed_release', 'on', true);
  update public.bed_occupancy set ended_at = clock_timestamp(), end_reason = 'transfer', ended_by = auth.uid() where id = v_occupancy.id;
  perform set_config('app.bed_release', '', true);
  insert into public.bed_occupancy (institution_id, admission_id, bed_id, started_at, created_by)
  values (p_institution_id, p_admission_id, p_bed_id, clock_timestamp(), auth.uid());
  perform private.write_audit(p_institution_id, 'bed_transfer', 'admission', p_admission_id,
    jsonb_build_object('from', (select r.name || ' · ' || b.name from public.bed b join public.room r on r.id = b.room_id where b.id = v_occupancy.bed_id),
                       'to', (select r.name || ' · ' || b.name from public.bed b join public.room r on r.id = b.room_id where b.id = p_bed_id)));
  return true;
end;
$$;

-- Días autorizados del ingreso, cuando llega la autorización de una urgencia.
create function public.set_admission_authorized_days(p_institution_id uuid, p_admission_id uuid, p_days integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before integer;
begin
  if auth.uid() is null or not private.can_manage_beds(p_institution_id) then
    return private.deny_professional_management(p_institution_id, 'admission', 'Intentó cambiar los días autorizados sin permiso');
  end if;
  if p_days is null or p_days < 0 then
    raise exception 'Cargá los días autorizados.';
  end if;
  select authorized_days into v_before from public.admission where institution_id = p_institution_id and id = p_admission_id and discharged_at is null for update;
  if not found then
    raise exception 'Esa internación no está abierta.';
  end if;
  update public.admission set authorized_days = p_days, pending_authorization = false where id = p_admission_id;
  perform private.write_audit(p_institution_id, 'admission_days_changed', 'admission', p_admission_id, jsonb_build_object('before', v_before, 'after', p_days));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Prórrogas (flujo 12)
-- ---------------------------------------------------------------------------
create function public.request_admission_extension(p_institution_id uuid, p_admission_id uuid, p_days integer, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or not private.can_manage_beds(p_institution_id) then
    perform private.deny_professional_management(p_institution_id, 'admission', 'Intentó pedir una prórroga sin permiso');
    return null;
  end if;
  if not exists (select 1 from public.admission where institution_id = p_institution_id and id = p_admission_id and discharged_at is null) then
    raise exception 'Esa internación no está abierta.';
  end if;
  if p_days is null or p_days <= 0 then
    raise exception 'Cargá los días que se piden.';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Escribí el motivo clínico de la prórroga.';
  end if;
  if exists (select 1 from public.admission_extension where admission_id = p_admission_id and status = 'requested') then
    raise exception 'Ya hay una prórroga pedida sin respuesta.';
  end if;
  insert into public.admission_extension (institution_id, admission_id, requested_days, reason, requested_by)
  values (p_institution_id, p_admission_id, p_days, trim(p_reason), auth.uid())
  returning id into v_id;
  perform private.write_audit(p_institution_id, 'admission_extension', 'admission', p_admission_id,
    jsonb_build_object('change', 'requested', 'days', p_days, 'reason', trim(p_reason)));
  return v_id;
end;
$$;

create function public.respond_admission_extension(p_institution_id uuid, p_extension_id uuid, p_approved boolean, p_days integer default null, p_reason text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.admission_extension%rowtype;
begin
  if auth.uid() is null or not private.can_manage_beds(p_institution_id) then
    return private.deny_professional_management(p_institution_id, 'admission', 'Intentó registrar la respuesta de una prórroga sin permiso');
  end if;
  select * into v from public.admission_extension where institution_id = p_institution_id and id = p_extension_id for update;
  if v.id is null or v.status <> 'requested' then
    raise exception 'Esa prórroga no está esperando respuesta.';
  end if;
  if p_approved and (p_days is null or p_days <= 0) then
    raise exception 'Cargá los días que se aprobaron.';
  end if;
  if not p_approved and length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Escribí el motivo del rechazo.';
  end if;
  update public.admission_extension
     set status = case when p_approved then 'approved' else 'rejected' end,
         approved_days = case when p_approved then p_days end,
         response_reason = nullif(trim(coalesce(p_reason, '')), ''),
         responded_at = clock_timestamp(), responded_by = auth.uid()
   where id = v.id;
  perform private.write_audit(p_institution_id, 'admission_extension', 'admission', v.admission_id,
    jsonb_build_object('change', case when p_approved then 'approved' else 'rejected' end, 'days', p_days, 'reason', nullif(trim(coalesce(p_reason, '')), '')));
  return true;
end;
$$;

create function public.record_involuntary_communication(p_institution_id uuid, p_admission_id uuid, p_recipient text, p_communicated_at timestamptz, p_notes text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or not private.has_role(p_institution_id, array['director', 'administration', 'professional']) then
    perform private.deny_professional_management(p_institution_id, 'admission', 'Intentó registrar una comunicación sin permiso');
    return null;
  end if;
  if not exists (select 1 from public.admission where institution_id = p_institution_id and id = p_admission_id and admission_kind = 'involuntary') then
    raise exception 'Las comunicaciones se registran en una internación involuntaria.';
  end if;
  if length(trim(coalesce(p_recipient, ''))) = 0 then
    raise exception 'Escribí a quién se comunicó.';
  end if;
  if p_communicated_at is null or p_communicated_at > clock_timestamp() + interval '5 minutes' then
    raise exception 'Cargá cuándo se comunicó: ahora o antes.';
  end if;
  insert into public.involuntary_communication (institution_id, admission_id, recipient, communicated_at, notes, created_by)
  values (p_institution_id, p_admission_id, trim(p_recipient), p_communicated_at, nullif(trim(coalesce(p_notes, '')), ''), auth.uid())
  returning id into v_id;
  perform private.write_audit(p_institution_id, 'involuntary_communication', 'admission', p_admission_id,
    jsonb_build_object('recipient', trim(p_recipient), 'communicated_at', p_communicated_at));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Egreso (flujo 13, regla 10). Avisa lo pendiente, no bloquea.
-- ---------------------------------------------------------------------------
-- Lo pendiente de una internación al egresar. La semana 36 suma los esquemas de medicación.
create function private.discharge_warnings(p_institution_id uuid, p_patient_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'draftNotes', (select count(*) from public.clinical_note n
                   where n.institution_id = p_institution_id and n.patient_id = p_patient_id and n.signed_at is null and n.deleted_at is null),
    'activeOrders', 0,
    'pendingDoses', 0);
$$;

revoke all on function private.discharge_warnings(uuid, uuid) from public;

-- Efectos del egreso sobre otros módulos. La semana 36 la reescribe para suspender los esquemas de medicación.
create function private.on_discharge(p_institution_id uuid, p_admission_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  null;
end;
$$;

revoke all on function private.on_discharge(uuid, uuid) from public;

create function public.discharge_preview(p_institution_id uuid, p_admission_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_patient uuid;
begin
  if auth.uid() is null or not (private.can_view_inpatients(p_institution_id) or private.has_role(p_institution_id, array['professional'])) then
    return null;
  end if;
  select patient_id into v_patient from public.admission where institution_id = p_institution_id and id = p_admission_id;
  if v_patient is null then
    return null;
  end if;
  return private.discharge_warnings(p_institution_id, v_patient);
end;
$$;

create function public.discharge_patient(p_institution_id uuid, p_admission_id uuid, p_kind text, p_reason text, p_discharged_at timestamptz default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admission public.admission%rowtype;
  v_at timestamptz := coalesce(p_discharged_at, clock_timestamp());
  v_warnings jsonb;
begin
  select * into v_admission from public.admission where institution_id = p_institution_id and id = p_admission_id for update;
  -- Registrar el egreso: Dirección, Administración y el equipo tratante; Enfermería solo un retiro voluntario.
  if auth.uid() is null or v_admission.id is null
     or not (private.has_role(p_institution_id, array['director', 'administration'])
             or private.is_on_care_team(p_institution_id, v_admission.patient_id)
             or (p_kind = 'voluntary_withdrawal' and private.has_role(p_institution_id, array['nursing']))) then
    perform private.deny_professional_management(p_institution_id, 'admission', 'Intentó registrar un egreso sin permiso');
    return null;
  end if;
  if v_admission.discharged_at is not null then
    raise exception 'Esa internación ya tiene el egreso registrado.';
  end if;
  if p_kind is null or p_kind not in ('medical', 'referral', 'voluntary_withdrawal', 'absconded') then
    raise exception 'Elegí el tipo de egreso.';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Escribí el motivo del egreso.';
  end if;
  if v_at < v_admission.admitted_at or v_at > clock_timestamp() + interval '5 minutes' then
    raise exception 'La fecha del egreso tiene que ser entre el ingreso y ahora.';
  end if;

  v_warnings := private.discharge_warnings(p_institution_id, v_admission.patient_id);

  perform set_config('app.bed_release', 'on', true);
  update public.bed_occupancy set ended_at = v_at, end_reason = 'discharge', ended_by = auth.uid()
   where admission_id = v_admission.id and ended_at is null;
  perform set_config('app.bed_release', '', true);
  perform private.on_discharge(p_institution_id, v_admission.id);
  update public.admission set discharged_at = v_at, discharge_kind = p_kind, discharge_reason = trim(p_reason), discharged_by = auth.uid()
   where id = v_admission.id;

  perform private.write_audit(p_institution_id, 'patient_discharged', 'patient', v_admission.patient_id,
    jsonb_build_object('admission_id', v_admission.id, 'kind', p_kind, 'reason', trim(p_reason), 'pending', v_warnings));
  return v_warnings;
end;
$$;

-- ---------------------------------------------------------------------------
-- Mapa de camas y datos de una internación
-- ---------------------------------------------------------------------------
create function public.bed_map(p_institution_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_full boolean := private.can_view_inpatients(p_institution_id);
begin
  if auth.uid() is null or not (v_full or private.has_role(p_institution_id, array['professional'])) then
    return null;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'bedId', b.id, 'bedName', b.name, 'roomId', r.id, 'roomName', r.name, 'siteName', s.name,
      'admission', case when a.id is null then null
                        -- Un profesional ve solo a sus pacientes: del resto, "Ocupada".
                        when not (v_full or private.is_on_care_team(p_institution_id, a.patient_id)) then jsonb_build_object('hidden', true)
                        else jsonb_build_object(
                          'id', a.id, 'patientId', a.patient_id,
                          'patientName', coalesce(p.chosen_name, p.first_name) || ' ' || p.last_name,
                          'admittedAt', a.admitted_at, 'kind', a.admission_kind, 'pendingAuthorization', a.pending_authorization,
                          'payerName', (select name from public.payer where id = a.payer_id),
                          'elapsed', d.elapsed, 'authorized', d.authorized, 'remaining', d.remaining, 'warning', d.warning,
                          'pendingExtension', exists (select 1 from public.admission_extension e where e.admission_id = a.id and e.status = 'requested'))
                   end)
      order by s.name, r.name, b.name)
    from public.bed b
    join public.room r on r.id = b.room_id and r.deleted_at is null
    join public.site s on s.id = r.site_id
    left join public.bed_occupancy o on o.bed_id = b.id and o.ended_at is null
    left join public.admission a on a.id = o.admission_id
    left join public.patient p on p.id = a.patient_id
    left join lateral private.admission_days(a.id) d on a.id is not null
    where b.institution_id = p_institution_id and b.deleted_at is null), '[]'::jsonb);
end;
$$;

-- Internación de un paciente para su ficha: la abierta, con días, cama, prórrogas y comunicaciones.
create function public.patient_admission(p_institution_id uuid, p_patient_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.admission%rowtype;
begin
  if auth.uid() is null or not (private.can_view_inpatients(p_institution_id) or private.is_on_care_team(p_institution_id, p_patient_id)) then
    return null;
  end if;
  select * into v from public.admission where institution_id = p_institution_id and patient_id = p_patient_id
  order by discharged_at is null desc, admitted_at desc limit 1;
  if v.id is null then
    return jsonb_build_object('admission', null);
  end if;
  return jsonb_build_object('admission', jsonb_build_object(
    'id', v.id, 'admittedAt', v.admitted_at, 'kind', v.admission_kind, 'reason', v.reason,
    'pendingAuthorization', v.pending_authorization, 'authorizedDays', v.authorized_days,
    'dischargedAt', v.discharged_at, 'dischargeKind', v.discharge_kind, 'dischargeReason', v.discharge_reason,
    'payerName', (select name from public.payer where id = v.payer_id),
    'indicatedBy', private.professional_name(v.indicated_by),
    'days', (select to_jsonb(d) from private.admission_days(v.id) d),
    'bed', (select jsonb_build_object('bedName', b.name, 'roomName', r.name) from public.bed_occupancy o
            join public.bed b on b.id = o.bed_id join public.room r on r.id = b.room_id
            where o.admission_id = v.id order by o.started_at desc limit 1),
    'extensions', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'requestedDays', e.requested_days, 'reason', e.reason, 'status', e.status,
                                                           'approvedDays', e.approved_days, 'responseReason', e.response_reason, 'requestedAt', e.requested_at)
                                      order by e.requested_at)
                            from public.admission_extension e where e.admission_id = v.id), '[]'::jsonb),
    'communications', coalesce((select jsonb_agg(jsonb_build_object('recipient', c.recipient, 'communicatedAt', c.communicated_at, 'notes', c.notes) order by c.communicated_at)
                                from public.involuntary_communication c where c.admission_id = v.id), '[]'::jsonb)
  ));
end;
$$;

-- Avisos de días para el Panel de turnos: internaciones con aviso o excedidas.
create function public.inpatient_alerts(p_institution_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when auth.uid() is null or not private.can_view_inpatients(p_institution_id) then null else
    jsonb_build_object(
      'warning', count(*) filter (where d.warning = 'warning'),
      'exceeded', count(*) filter (where d.warning = 'exceeded'),
      'pending', count(*) filter (where d.warning = 'pending'))
  end
  from public.admission a
  cross join lateral private.admission_days(a.id) d
  where a.institution_id = p_institution_id and a.discharged_at is null;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.save_room(uuid, uuid, text, uuid)', 'public.save_bed(uuid, uuid, text, uuid)', 'public.deactivate_bed(uuid, uuid)',
    'public.admit_patient(uuid, uuid, uuid, text, integer, text, uuid, timestamptz)', 'public.transfer_bed(uuid, uuid, uuid)',
    'public.set_admission_authorized_days(uuid, uuid, integer)', 'public.request_admission_extension(uuid, uuid, integer, text)',
    'public.respond_admission_extension(uuid, uuid, boolean, integer, text)',
    'public.record_involuntary_communication(uuid, uuid, text, timestamptz, text)', 'public.discharge_preview(uuid, uuid)',
    'public.discharge_patient(uuid, uuid, text, text, timestamptz)', 'public.bed_map(uuid)', 'public.patient_admission(uuid, uuid)',
    'public.inpatient_alerts(uuid)']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS: la aplicación solo lee.
-- ---------------------------------------------------------------------------
revoke all on public.room, public.bed, public.admission, public.bed_occupancy, public.admission_extension, public.involuntary_communication from anon, authenticated;
grant select on public.room, public.bed, public.admission, public.bed_occupancy, public.admission_extension, public.involuntary_communication to authenticated;

alter table public.room enable row level security;
alter table public.bed enable row level security;
alter table public.admission enable row level security;
alter table public.bed_occupancy enable row level security;
alter table public.admission_extension enable row level security;
alter table public.involuntary_communication enable row level security;

create policy room_select_members on public.room for select to authenticated using (private.is_member(institution_id));
create policy bed_select_members on public.bed for select to authenticated using (private.is_member(institution_id));

create policy admission_select on public.admission for select to authenticated
  using (private.can_view_inpatients(institution_id) or private.is_on_care_team(institution_id, patient_id));

create policy bed_occupancy_select on public.bed_occupancy for select to authenticated
  using (private.can_view_inpatients(institution_id)
         or exists (select 1 from public.admission a where a.id = admission_id and private.is_on_care_team(a.institution_id, a.patient_id)));

create policy admission_extension_select on public.admission_extension for select to authenticated
  using (private.can_view_inpatients(institution_id)
         or exists (select 1 from public.admission a where a.id = admission_id and private.is_on_care_team(a.institution_id, a.patient_id)));

create policy involuntary_communication_select on public.involuntary_communication for select to authenticated
  using (private.can_view_inpatients(institution_id)
         or exists (select 1 from public.admission a where a.id = admission_id and private.is_on_care_team(a.institution_id, a.patient_id)));
