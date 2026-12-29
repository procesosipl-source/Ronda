-- Semanas 36 y 37 — Esquema de medicación versionado, horarios de toma como filas y tomas a demanda (flujo 14, ADR 0002).
-- Reglas 1, 2, 3, 5, 6, 7, 10 y 11 de CLAUDE.md. Decisiones del 29/12/2026 (ADR 0026):
--   · Cambiar un esquema no lo modifica: en una operación se cierra el vigente (motivo reemplazo) y se crea la versión + 1.
--   · La vigencia es un instante (timestamptz), no un día: las tomas antes del cambio son de la versión vieja y las de
--     después, de la nueva, el mismo día. valid_to es exclusivo (ADR 0002).
--   · Horarios: una fila por horario (medication_order_time). A demanda (PRN): sin horarios, con su indicación.
--   · Medicamentos y vías: catálogos de cada institución. Vías por defecto: VO, IM, EV, SC, SL.
--   · Indica: Dirección o un profesional del equipo tratante cuya disciplina indica medicación (discipline.can_prescribe,
--     Psiquiatría por defecto). Enfermería administra, no indica: la base lo rechaza.
--   · Ven los esquemas: Dirección, el equipo tratante y Enfermería con los internados. Administración no.
--   · Al egreso, los esquemas de la internación se suspenden con motivo "egreso" (flujo 13).

alter table public.discipline add column can_prescribe boolean not null default false;
update public.discipline set can_prescribe = true where code = 'psychiatry';

create or replace function private.create_default_disciplines_prescribe()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.code = 'psychiatry' then
    new.can_prescribe := true;
  end if;
  return new;
end;
$$;

create trigger default_can_prescribe before insert on public.discipline
  for each row execute function private.create_default_disciplines_prescribe();

-- ---------------------------------------------------------------------------
-- Catálogos
-- ---------------------------------------------------------------------------
create table public.medication (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  name text not null check (length(trim(name)) > 0),
  presentation text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz,
  updated_by uuid references auth.users (id),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id),
  unique (institution_id, id)
);

comment on table public.medication is 'Catálogo de medicamentos de cada institución (nunca texto libre en un esquema). Se dan de baja, no se borran.';

create unique index medication_name_unique on public.medication (institution_id, lower(name), lower(coalesce(presentation, ''))) where deleted_at is null;

create trigger set_audit_columns before insert or update on public.medication for each row execute function private.set_audit_columns();
create trigger prevent_institution_change before update on public.medication for each row execute function private.prevent_institution_change();
create trigger reject_delete before delete on public.medication for each row execute function private.reject_delete();

create table public.medication_route (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  code text not null check (length(trim(code)) > 0),
  name text not null check (length(trim(name)) > 0),
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (institution_id, id),
  unique (institution_id, code)
);

comment on table public.medication_route is 'Vías de administración de cada institución (VO, IM, EV, SC, SL por defecto).';

create trigger reject_delete before delete on public.medication_route for each row execute function private.reject_delete();

create function private.insert_default_medication_routes(p_institution_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.medication_route (institution_id, code, name, sort_order) values
    (p_institution_id, 'VO', 'Oral', 1),
    (p_institution_id, 'SL', 'Sublingual', 2),
    (p_institution_id, 'IM', 'Intramuscular', 3),
    (p_institution_id, 'EV', 'Endovenosa', 4),
    (p_institution_id, 'SC', 'Subcutánea', 5)
  on conflict (institution_id, code) do nothing;
$$;

create function private.create_default_medication_routes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.insert_default_medication_routes(new.id);
  return new;
end;
$$;

create trigger create_default_medication_routes after insert on public.institution
  for each row execute function private.create_default_medication_routes();

select private.insert_default_medication_routes(id) from public.institution;

-- ---------------------------------------------------------------------------
-- medication_order — el esquema, versionado
-- ---------------------------------------------------------------------------
create table public.medication_order (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  patient_id uuid not null,
  admission_id uuid,
  medication_id uuid not null,
  dose text not null check (length(trim(dose)) > 0),
  route_id uuid not null,
  is_prn boolean not null default false,
  prn_indication text,
  instructions text,
  prescriber_id uuid not null,
  -- Todas las versiones de una indicación comparten lineage_id (el id de la primera).
  lineage_id uuid not null,
  version integer not null default 1 check (version > 0),
  replaces_id uuid,
  valid_from timestamptz not null,
  valid_to timestamptz,
  end_reason text check (end_reason in ('replaced', 'suspended', 'discharge')),
  end_note text,
  ended_by uuid references public.user_profile (id),
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid references public.user_profile (id),
  unique (institution_id, id),
  check (valid_to is null or valid_to >= valid_from),
  check ((valid_to is null) = (end_reason is null)),
  check (not is_prn or length(trim(coalesce(prn_indication, ''))) > 0),
  foreign key (institution_id, patient_id) references public.patient (institution_id, id),
  foreign key (institution_id, admission_id) references public.admission (institution_id, id),
  foreign key (institution_id, medication_id) references public.medication (institution_id, id),
  foreign key (institution_id, route_id) references public.medication_route (institution_id, id),
  foreign key (institution_id, prescriber_id) references public.professional (institution_id, id),
  foreign key (institution_id, replaces_id) references public.medication_order (institution_id, id)
);

comment on table public.medication_order is 'Esquema de medicación. No se edita: cambiarlo cierra el vigente y crea la versión siguiente (ADR 0002). No se borra.';

create unique index medication_order_one_open_per_lineage on public.medication_order (lineage_id) where valid_to is null;
create index medication_order_patient_idx on public.medication_order (institution_id, patient_id, valid_from);

create trigger reject_delete before delete on public.medication_order for each row execute function private.reject_delete();

-- De un esquema solo se cierra la vigencia, una vez (regla 5 aplicada a la medicación).
create function private.guard_medication_order()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.valid_to is not null then
    raise exception 'Un esquema cerrado no se modifica.' using errcode = 'insufficient_privilege';
  end if;
  if (new.institution_id, new.patient_id, new.admission_id, new.medication_id, new.dose, new.route_id, new.is_prn, new.prn_indication,
      new.instructions, new.prescriber_id, new.lineage_id, new.version, new.replaces_id, new.valid_from, new.created_at, new.created_by)
     is distinct from
     (old.institution_id, old.patient_id, old.admission_id, old.medication_id, old.dose, old.route_id, old.is_prn, old.prn_indication,
      old.instructions, old.prescriber_id, old.lineage_id, old.version, old.replaces_id, old.valid_from, old.created_at, old.created_by) then
    raise exception 'Un esquema no se edita: se cambia y queda una versión nueva.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger guard_medication_order before update on public.medication_order for each row execute function private.guard_medication_order();

-- Una fila por horario (flujo 14: no columnas fijas 8/12/17/22).
create table public.medication_order_time (
  institution_id uuid not null,
  order_id uuid not null,
  time_of_day time not null,
  primary key (order_id, time_of_day),
  foreign key (institution_id, order_id) references public.medication_order (institution_id, id)
);

comment on table public.medication_order_time is 'Horarios de toma de un esquema, uno por fila. No cambian: cambiar un horario crea una versión nueva del esquema.';

create trigger reject_change before update or delete on public.medication_order_time for each row execute function private.reject_change();

insert into public.audit_action (code, name) values
  ('medication_catalog_changed', 'Cambió el catálogo de medicamentos'),
  ('medication_prescribed',      'Indicó medicación'),
  ('medication_changed',         'Cambió un esquema de medicación'),
  ('medication_suspended',       'Suspendió un esquema de medicación');

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------
create function private.require_medication_module(p_institution_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.module_enabled(p_institution_id, 'medication') then
    raise exception 'Tu institución no tiene activo el módulo Medicación.';
  end if;
end;
$$;

-- Profesional de quien está conectado que puede indicar medicación a este paciente (equipo tratante + disciplina).
create function private.my_prescriber(p_institution_id uuid, p_patient_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select pr.id from public.professional pr
  join public.discipline d on d.id = pr.discipline_id and d.can_prescribe
  where pr.id = private.my_care_team_professional(p_institution_id, p_patient_id);
$$;

create function private.can_view_medication(p_institution_id uuid, p_patient_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_institution_id, array['director'])
      or private.is_on_care_team(p_institution_id, p_patient_id)
      or private.is_nursing_inpatient(p_institution_id, p_patient_id);
$$;

revoke all on function private.require_medication_module(uuid) from public;
revoke all on function private.my_prescriber(uuid, uuid) from public;
revoke all on function private.can_view_medication(uuid, uuid) from public;
grant execute on function private.can_view_medication(uuid, uuid) to authenticated;

-- Quién firma la indicación: el profesional que indica, o (si indica Dirección) el que elige, que tiene que poder indicar.
create function private.resolve_prescriber(p_institution_id uuid, p_patient_id uuid, p_prescriber_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mine uuid := private.my_prescriber(p_institution_id, p_patient_id);
begin
  if v_mine is not null and (p_prescriber_id is null or p_prescriber_id = v_mine) then
    return v_mine;
  end if;
  if not private.has_role(p_institution_id, array['director']) then
    perform private.deny_professional_management(p_institution_id, 'medication_order',
      'Intentó indicar medicación sin ser Dirección ni un profesional del equipo que indica medicación');
    return null;
  end if;
  if p_prescriber_id is null or not exists (
       select 1 from public.professional pr join public.discipline d on d.id = pr.discipline_id and d.can_prescribe
       where pr.institution_id = p_institution_id and pr.id = p_prescriber_id and pr.deleted_at is null) then
    raise exception 'Elegí el profesional que indica: tiene que ser de una disciplina que indica medicación.';
  end if;
  return p_prescriber_id;
end;
$$;

revoke all on function private.resolve_prescriber(uuid, uuid, uuid) from public;

-- Validación común de un esquema (indicar y cambiar).
create function private.validate_medication_order(
  p_institution_id uuid, p_medication_id uuid, p_dose text, p_route_id uuid, p_times time[], p_is_prn boolean, p_prn_indication text
)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.medication where institution_id = p_institution_id and id = p_medication_id and deleted_at is null) then
    raise exception 'Elegí un medicamento del catálogo.';
  end if;
  if length(trim(coalesce(p_dose, ''))) = 0 then
    raise exception 'Escribí la dosis.';
  end if;
  if not exists (select 1 from public.medication_route where institution_id = p_institution_id and id = p_route_id and deleted_at is null) then
    raise exception 'Elegí la vía.';
  end if;
  if coalesce(p_is_prn, false) then
    if length(trim(coalesce(p_prn_indication, ''))) = 0 then
      raise exception 'Una toma a demanda necesita su indicación (por ejemplo: ante insomnio).';
    end if;
    if cardinality(coalesce(p_times, '{}')) > 0 then
      raise exception 'Una toma a demanda no lleva horarios.';
    end if;
  else
    if cardinality(coalesce(p_times, '{}')) = 0 then
      raise exception 'Cargá al menos un horario, o marcá la toma como a demanda.';
    end if;
    if cardinality(p_times) <> (select count(distinct t) from unnest(p_times) t) then
      raise exception 'Hay un horario repetido.';
    end if;
  end if;
end;
$$;

revoke all on function private.validate_medication_order(uuid, uuid, text, uuid, time[], boolean, text) from public;

create function private.medication_order_summary(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'medication', m.name || coalesce(' ' || m.presentation, ''), 'dose', o.dose, 'route', r.code,
    'times', coalesce((select jsonb_agg(to_char(t.time_of_day, 'HH24:MI') order by t.time_of_day) from public.medication_order_time t where t.order_id = o.id), '[]'::jsonb),
    'prn', case when o.is_prn then o.prn_indication end, 'instructions', o.instructions, 'version', o.version)
  from public.medication_order o
  join public.medication m on m.id = o.medication_id
  join public.medication_route r on r.id = o.route_id
  where o.id = p_order_id;
$$;

revoke all on function private.medication_order_summary(uuid) from public;

-- ---------------------------------------------------------------------------
-- Catálogo de medicamentos (Dirección y quienes indican)
-- ---------------------------------------------------------------------------
create function public.save_medication(p_institution_id uuid, p_name text, p_presentation text default null, p_medication_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_presentation text := nullif(trim(coalesce(p_presentation, '')), '');
begin
  if auth.uid() is null or not (private.has_role(p_institution_id, array['director'])
       or exists (select 1 from public.professional pr join public.discipline d on d.id = pr.discipline_id and d.can_prescribe
                  where pr.institution_id = p_institution_id and pr.user_id = auth.uid() and pr.deleted_at is null)) then
    perform private.deny_professional_management(p_institution_id, 'medication', 'Intentó cambiar el catálogo de medicamentos sin permiso');
    return null;
  end if;
  perform private.require_medication_module(p_institution_id);
  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Escribí el nombre del medicamento.';
  end if;
  if exists (select 1 from public.medication where institution_id = p_institution_id and lower(name) = lower(trim(p_name))
             and lower(coalesce(presentation, '')) = lower(coalesce(v_presentation, '')) and deleted_at is null and id is distinct from p_medication_id) then
    raise exception 'Ese medicamento ya está en el catálogo.';
  end if;
  if p_medication_id is null then
    insert into public.medication (institution_id, name, presentation) values (p_institution_id, trim(p_name), v_presentation) returning id into v_id;
  else
    update public.medication set name = trim(p_name), presentation = v_presentation
     where institution_id = p_institution_id and id = p_medication_id and deleted_at is null returning id into v_id;
    if v_id is null then raise exception 'Ese medicamento no existe.'; end if;
  end if;
  perform private.write_audit(p_institution_id, 'medication_catalog_changed', 'medication', v_id,
    jsonb_build_object('name', trim(p_name), 'presentation', v_presentation, 'change', case when p_medication_id is null then 'created' else 'updated' end));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Indicar, cambiar y suspender (regla 10: cada una es una sola operación)
-- ---------------------------------------------------------------------------
create function public.prescribe_medication(
  p_institution_id uuid,
  p_patient_id uuid,
  p_medication_id uuid,
  p_dose text,
  p_route_id uuid,
  p_times time[],
  p_is_prn boolean default false,
  p_prn_indication text default null,
  p_instructions text default null,
  p_prescriber_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prescriber uuid;
  v_id uuid := gen_random_uuid();
begin
  if auth.uid() is null then
    return null;
  end if;
  perform private.require_medication_module(p_institution_id);
  if not exists (select 1 from public.patient where institution_id = p_institution_id and id = p_patient_id and deleted_at is null) then
    raise exception 'Ese paciente no existe.';
  end if;
  v_prescriber := private.resolve_prescriber(p_institution_id, p_patient_id, p_prescriber_id);
  if v_prescriber is null then
    return null;
  end if;
  perform private.validate_medication_order(p_institution_id, p_medication_id, p_dose, p_route_id, p_times, p_is_prn, p_prn_indication);

  insert into public.medication_order (id, institution_id, patient_id, admission_id, medication_id, dose, route_id, is_prn, prn_indication,
                                       instructions, prescriber_id, lineage_id, version, valid_from, created_by)
  values (v_id, p_institution_id, p_patient_id, private.open_admission(p_institution_id, p_patient_id), p_medication_id, trim(p_dose), p_route_id,
          coalesce(p_is_prn, false), nullif(trim(coalesce(p_prn_indication, '')), ''), nullif(trim(coalesce(p_instructions, '')), ''),
          v_prescriber, v_id, 1, clock_timestamp(), auth.uid());
  insert into public.medication_order_time (institution_id, order_id, time_of_day)
  select p_institution_id, v_id, t from unnest(coalesce(p_times, '{}')) t;

  perform private.write_audit(p_institution_id, 'medication_prescribed', 'patient', p_patient_id,
    jsonb_build_object('order_id', v_id, 'after', private.medication_order_summary(v_id), 'prescriber', private.professional_name(v_prescriber)));
  return v_id;
end;
$$;

create function public.change_medication_order(
  p_institution_id uuid,
  p_order_id uuid,
  p_dose text,
  p_route_id uuid,
  p_times time[],
  p_is_prn boolean default false,
  p_prn_indication text default null,
  p_instructions text default null,
  p_prescriber_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.medication_order%rowtype;
  v_prescriber uuid;
  v_now timestamptz := clock_timestamp();
  v_id uuid := gen_random_uuid();
begin
  if auth.uid() is null then
    return null;
  end if;
  select * into v_old from public.medication_order where institution_id = p_institution_id and id = p_order_id for update;
  if v_old.id is null then
    raise exception 'Ese esquema no existe.';
  end if;
  v_prescriber := private.resolve_prescriber(p_institution_id, v_old.patient_id, p_prescriber_id);
  if v_prescriber is null then
    return null;
  end if;
  if v_old.valid_to is not null then
    raise exception 'Ese esquema ya está cerrado: no se cambia.';
  end if;
  perform private.validate_medication_order(p_institution_id, v_old.medication_id, p_dose, p_route_id, p_times, p_is_prn, p_prn_indication);

  update public.medication_order set valid_to = v_now, end_reason = 'replaced', end_note = 'Reemplazado por una indicación nueva', ended_by = auth.uid()
   where id = v_old.id;
  insert into public.medication_order (id, institution_id, patient_id, admission_id, medication_id, dose, route_id, is_prn, prn_indication,
                                       instructions, prescriber_id, lineage_id, version, replaces_id, valid_from, created_by)
  values (v_id, p_institution_id, v_old.patient_id, v_old.admission_id, v_old.medication_id, trim(p_dose), p_route_id,
          coalesce(p_is_prn, false), nullif(trim(coalesce(p_prn_indication, '')), ''), nullif(trim(coalesce(p_instructions, '')), ''),
          v_prescriber, v_old.lineage_id, v_old.version + 1, v_old.id, v_now, auth.uid());
  insert into public.medication_order_time (institution_id, order_id, time_of_day)
  select p_institution_id, v_id, t from unnest(coalesce(p_times, '{}')) t;

  perform private.write_audit(p_institution_id, 'medication_changed', 'patient', v_old.patient_id,
    jsonb_build_object('order_id', v_id, 'before', private.medication_order_summary(v_old.id), 'after', private.medication_order_summary(v_id),
                       'prescriber', private.professional_name(v_prescriber)));
  return v_id;
end;
$$;

create function public.suspend_medication_order(p_institution_id uuid, p_order_id uuid, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.medication_order%rowtype;
begin
  if auth.uid() is null then
    return false;
  end if;
  select * into v_old from public.medication_order where institution_id = p_institution_id and id = p_order_id for update;
  if v_old.id is null then
    raise exception 'Ese esquema no existe.';
  end if;
  if not private.has_role(p_institution_id, array['director'])
     and private.my_prescriber(p_institution_id, v_old.patient_id) is null then
    perform private.deny_professional_management(p_institution_id, 'medication_order',
      'Intentó suspender medicación sin ser Dirección ni un profesional del equipo que indica medicación');
    return false;
  end if;
  if v_old.valid_to is not null then
    raise exception 'Ese esquema ya está cerrado.';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Escribí el motivo de la suspensión.';
  end if;
  update public.medication_order set valid_to = clock_timestamp(), end_reason = 'suspended', end_note = trim(p_reason), ended_by = auth.uid()
   where id = v_old.id;
  perform private.write_audit(p_institution_id, 'medication_suspended', 'patient', v_old.patient_id,
    jsonb_build_object('order_id', v_old.id, 'before', private.medication_order_summary(v_old.id), 'reason', trim(p_reason)));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Egreso (flujo 13): los esquemas de la internación se suspenden con motivo egreso.
-- ---------------------------------------------------------------------------
create or replace function private.on_discharge(p_institution_id uuid, p_admission_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
begin
  for v_order in
    select id, patient_id from public.medication_order
    where institution_id = p_institution_id and admission_id = p_admission_id and valid_to is null
  loop
    update public.medication_order set valid_to = clock_timestamp(), end_reason = 'discharge', end_note = 'Egreso de internación', ended_by = auth.uid()
     where id = v_order.id;
    perform private.write_audit(p_institution_id, 'medication_suspended', 'patient', v_order.patient_id,
      jsonb_build_object('order_id', v_order.id, 'before', private.medication_order_summary(v_order.id), 'reason', 'Egreso de internación'));
  end loop;
end;
$$;

create or replace function private.discharge_warnings(p_institution_id uuid, p_patient_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'draftNotes', (select count(*) from public.clinical_note n
                   where n.institution_id = p_institution_id and n.patient_id = p_patient_id and n.signed_at is null and n.deleted_at is null),
    'activeOrders', (select count(*) from public.medication_order o
                     where o.institution_id = p_institution_id and o.patient_id = p_patient_id and o.valid_to is null
                       and o.admission_id = private.open_admission(p_institution_id, p_patient_id)),
    'pendingDoses', 0);
$$;

-- ---------------------------------------------------------------------------
-- Lectura: esquemas de un paciente, vigentes y cerrados, con sus horarios.
-- ---------------------------------------------------------------------------
create function public.patient_medication(p_institution_id uuid, p_patient_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when auth.uid() is null or not private.can_view_medication(p_institution_id, p_patient_id) then null else
    jsonb_build_object(
      'canPrescribe', private.has_role(p_institution_id, array['director']) or private.my_prescriber(p_institution_id, p_patient_id) is not null,
      'orders', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', o.id, 'lineageId', o.lineage_id, 'version', o.version,
          'medicationId', o.medication_id, 'medicationName', m.name, 'presentation', m.presentation,
          'dose', o.dose, 'routeId', o.route_id, 'routeCode', r.code, 'routeName', r.name,
          'isPrn', o.is_prn, 'prnIndication', o.prn_indication, 'instructions', o.instructions,
          'times', coalesce((select jsonb_agg(to_char(t.time_of_day, 'HH24:MI') order by t.time_of_day) from public.medication_order_time t where t.order_id = o.id), '[]'::jsonb),
          'prescriberName', private.professional_name(o.prescriber_id),
          'validFrom', o.valid_from, 'validTo', o.valid_to, 'endReason', o.end_reason, 'endNote', o.end_note,
          'inpatient', o.admission_id is not null)
          order by o.valid_to is null desc, m.name, o.version desc)
        from public.medication_order o
        join public.medication m on m.id = o.medication_id
        join public.medication_route r on r.id = o.route_id
        where o.institution_id = p_institution_id and o.patient_id = p_patient_id), '[]'::jsonb)
    ) end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.save_medication(uuid, text, text, uuid)',
    'public.prescribe_medication(uuid, uuid, uuid, text, uuid, time[], boolean, text, text, uuid)',
    'public.change_medication_order(uuid, uuid, text, uuid, time[], boolean, text, text, uuid)',
    'public.suspend_medication_order(uuid, uuid, text)',
    'public.patient_medication(uuid, uuid)']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS: la aplicación solo lee.
-- ---------------------------------------------------------------------------
revoke all on public.medication, public.medication_route, public.medication_order, public.medication_order_time from anon, authenticated;
grant select on public.medication, public.medication_route, public.medication_order, public.medication_order_time to authenticated;

alter table public.medication enable row level security;
alter table public.medication_route enable row level security;
alter table public.medication_order enable row level security;
alter table public.medication_order_time enable row level security;

create policy medication_select_members on public.medication for select to authenticated using (private.is_member(institution_id));
create policy medication_route_select_members on public.medication_route for select to authenticated using (private.is_member(institution_id));

create policy medication_order_select on public.medication_order for select to authenticated
  using (private.can_view_medication(institution_id, patient_id));

create policy medication_order_time_select on public.medication_order_time for select to authenticated
  using (exists (select 1 from public.medication_order o where o.id = order_id and private.can_view_medication(o.institution_id, o.patient_id)));
