-- Semana 23 — Reglas de cobertura: qué prestación se presenta (flujo 17).
-- Reglas 1, 2, 3, 6, 7 y 11 de CLAUDE.md. Decisiones del 29/12/2026 (ADR 0021):
--   · Las reglas se evalúan en orden; gana la primera que coincide. Sin coincidencia: "No definido".
--   · Una regla no se edita en el lugar: cambiarla da de baja la vieja y crea una nueva en la misma posición.
--     Así queda la historia y las condiciones (estados) nunca se borran.
--   · El resultado es una prestación o "la del estado del paciente" (patient_status.service_id).
--   · Frecuencia semanal = turnos (sin cancelados ni reprogramados) de las 4 semanas que terminan en la fecha,
--     dividido 4 y redondeado hacia arriba: un feriado no cambia la prestación.
--   · Modalidad: Ambulatorio hasta que exista la internación (semana 34 reescribe private.patient_modality).
--   · Excepción por paciente: con motivo, vigencia y auditoría. La cargan Dirección y Administración.
--   · Editar las reglas: solo Dirección.

-- ---------------------------------------------------------------------------
-- Prestación de cada estado (resultado "el estado del paciente") y si el estado se factura.
-- ---------------------------------------------------------------------------
alter table public.patient_status add column service_id uuid;
alter table public.patient_status add constraint patient_status_service_fkey
  foreign key (institution_id, service_id) references public.service (institution_id, id);
-- Estados en que el paciente se factura y necesita autorización (A pedir, prefacturación).
alter table public.patient_status add column is_billable boolean not null default false;
update public.patient_status set is_billable = true where code in ('admission', 'in_treatment');

create or replace function private.create_default_patient_statuses()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.patient_status (institution_id, code, name, sort_order, is_initial, allows_appointments, is_billable)
  values (new.id, 'pre_admission', 'Preadmisión',    1, true,  true,  false),
         (new.id, 'admission',     'Admisión',       2, false, true,  true),
         (new.id, 'in_treatment',  'En tratamiento', 3, false, true,  true),
         (new.id, 'discharged',    'Alta',           4, false, false, false),
         (new.id, 'dropped',       'Baja',           5, false, false, false);
  perform private.create_default_patient_status_transitions(new.id);
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- coverage_rule y sus estados
-- ---------------------------------------------------------------------------
create table public.coverage_rule (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  position integer not null check (position > 0),
  payer_operator text not null default 'any' check (payer_operator in ('any', 'equals', 'not_equals')),
  payer_id uuid,
  modality text not null default 'any' check (modality in ('any', 'outpatient', 'inpatient')),
  min_weekly_frequency integer check (min_weekly_frequency is null or min_weekly_frequency between 1 and 14),
  result_kind text not null check (result_kind in ('service', 'patient_status')),
  service_id uuid,
  -- La regla que esta reemplazó, para seguir la historia.
  replaces_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid references public.user_profile (id),
  updated_at timestamptz,
  updated_by uuid references public.user_profile (id),
  deleted_at timestamptz,
  deleted_by uuid references public.user_profile (id),
  unique (institution_id, id),
  check ((payer_operator = 'any') = (payer_id is null)),
  check ((result_kind = 'service') = (service_id is not null)),
  foreign key (institution_id, payer_id) references public.payer (institution_id, id),
  foreign key (institution_id, service_id) references public.service (institution_id, id),
  foreign key (institution_id, replaces_id) references public.coverage_rule (institution_id, id)
);

comment on table public.coverage_rule is 'Reglas ordenadas de qué prestación se presenta. Gana la primera que coincide; sin coincidencia, No definido. No se editan: se reemplazan.';

create unique index coverage_rule_position_unique on public.coverage_rule (institution_id, position) where deleted_at is null;

create trigger set_audit_columns before insert or update on public.coverage_rule
  for each row execute function private.set_audit_columns();
create trigger prevent_institution_change before update on public.coverage_rule
  for each row execute function private.prevent_institution_change();
create trigger reject_delete before delete on public.coverage_rule
  for each row execute function private.reject_delete();

-- De una regla solo cambian la posición y la baja.
create function private.guard_coverage_rule()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.deleted_at is not null then
    raise exception 'Una regla dada de baja no se modifica.' using errcode = 'insufficient_privilege';
  end if;
  if (new.payer_operator, new.payer_id, new.modality, new.min_weekly_frequency, new.result_kind, new.service_id, new.replaces_id)
     is distinct from (old.payer_operator, old.payer_id, old.modality, old.min_weekly_frequency, old.result_kind, old.service_id, old.replaces_id) then
    raise exception 'Una regla no se edita: se reemplaza por otra.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger guard_coverage_rule before update on public.coverage_rule
  for each row execute function private.guard_coverage_rule();

-- Estados en que aplica la regla. Sin filas: cualquier estado.
create table public.coverage_rule_status (
  institution_id uuid not null,
  rule_id uuid not null,
  status_id uuid not null,
  primary key (rule_id, status_id),
  foreign key (institution_id, rule_id) references public.coverage_rule (institution_id, id),
  foreign key (institution_id, status_id) references public.patient_status (institution_id, id)
);

comment on table public.coverage_rule_status is 'Estados del paciente que mira una regla de cobertura. Sin filas, cualquiera. No cambian: la regla se reemplaza.';

create trigger reject_change before update or delete on public.coverage_rule_status
  for each row execute function private.reject_change();

-- ---------------------------------------------------------------------------
-- coverage_exception — excepción por paciente
-- valid_from incluido; valid_to incluido (el último día que rige).
-- ---------------------------------------------------------------------------
create table public.coverage_exception (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  patient_id uuid not null,
  service_id uuid not null,
  reason text not null check (length(trim(reason)) > 0),
  valid_from date not null,
  valid_to date,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid references public.user_profile (id),
  ended_at timestamptz,
  ended_by uuid references public.user_profile (id),
  end_reason text,
  unique (institution_id, id),
  check (valid_to is null or valid_to >= valid_from - 1),
  foreign key (institution_id, patient_id) references public.patient (institution_id, id),
  foreign key (institution_id, service_id) references public.service (institution_id, id)
);

comment on table public.coverage_exception is 'Excepción de un paciente a las reglas de cobertura: prestación acordada, con motivo y vigencia. Se termina, no se borra.';

create unique index coverage_exception_one_open on public.coverage_exception (institution_id, patient_id) where valid_to is null;

create trigger reject_delete before delete on public.coverage_exception
  for each row execute function private.reject_delete();

create function private.guard_coverage_exception()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.valid_to is not null then
    raise exception 'Una excepción terminada no se modifica.' using errcode = 'insufficient_privilege';
  end if;
  if (new.institution_id, new.patient_id, new.service_id, new.reason, new.valid_from, new.created_at, new.created_by)
     is distinct from (old.institution_id, old.patient_id, old.service_id, old.reason, old.valid_from, old.created_at, old.created_by) then
    raise exception 'Una excepción no se cambia: se termina y se carga otra.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger guard_coverage_exception before update on public.coverage_exception
  for each row execute function private.guard_coverage_exception();

insert into public.audit_action (code, name) values
  ('coverage_rule_changed',      'Cambió las reglas de cobertura'),
  ('coverage_exception_changed', 'Cambió la excepción de cobertura de un paciente');

-- ---------------------------------------------------------------------------
-- Datos del paciente en una fecha
-- ---------------------------------------------------------------------------

-- Estado del paciente al final de esa fecha (hora de Mendoza).
create function private.patient_status_on(p_institution_id uuid, p_patient_id uuid, p_date date)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select h.to_status_id from public.patient_status_history h
      where h.institution_id = p_institution_id and h.patient_id = p_patient_id
        and h.changed_at < ((p_date + 1)::timestamp at time zone 'America/Argentina/Mendoza')
      order by h.changed_at desc limit 1),
    (select p.status_id from public.patient p where p.institution_id = p_institution_id and p.id = p_patient_id)
  );
$$;

-- Obra social del paciente en esa fecha (patient_coverage.valid_to no se incluye).
create function private.patient_payer_on(p_institution_id uuid, p_patient_id uuid, p_date date)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.payer_id from public.patient_coverage c
  where c.institution_id = p_institution_id and c.patient_id = p_patient_id
    and c.valid_from <= p_date and (c.valid_to is null or c.valid_to > p_date)
  order by c.valid_from desc limit 1;
$$;

-- Turnos por semana: los de las 4 semanas que terminan en la fecha, dividido 4, hacia arriba.
create function private.patient_weekly_frequency(p_institution_id uuid, p_patient_id uuid, p_date date)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select ceil(count(*) / 4.0)::integer
  from public.appointment a
  where a.institution_id = p_institution_id and a.patient_id = p_patient_id
    and a.status not in ('cancelled', 'rescheduled')
    and a.starts_at >= ((p_date - 27)::timestamp at time zone 'America/Argentina/Mendoza')
    and a.starts_at <  ((p_date + 1)::timestamp at time zone 'America/Argentina/Mendoza');
$$;

-- Ambulatorio o internación. La semana 34 la reescribe para mirar las internaciones.
create function private.patient_modality(p_institution_id uuid, p_patient_id uuid, p_date date)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select 'outpatient'::text;
$$;

revoke all on function private.patient_status_on(uuid, uuid, date) from public;
revoke all on function private.patient_payer_on(uuid, uuid, date) from public;
revoke all on function private.patient_weekly_frequency(uuid, uuid, date) from public;
revoke all on function private.patient_modality(uuid, uuid, date) from public;

-- ---------------------------------------------------------------------------
-- Qué prestación corresponde (flujo 17). Sin permisos: la llaman las funciones públicas.
-- source: 'exception' | 'rule' | 'undefined'.
-- rule_service_id: lo que daría la regla, para mostrar al lado de una excepción.
-- ---------------------------------------------------------------------------
create function private.resolve_coverage(p_institution_id uuid, p_patient_id uuid, p_date date)
returns table (service_id uuid, source text, rule_id uuid, rule_position integer, rule_service_id uuid,
               payer_id uuid, status_id uuid, modality text, weekly_frequency integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_payer uuid := private.patient_payer_on(p_institution_id, p_patient_id, p_date);
  v_status uuid := private.patient_status_on(p_institution_id, p_patient_id, p_date);
  v_modality text := private.patient_modality(p_institution_id, p_patient_id, p_date);
  v_frequency integer := private.patient_weekly_frequency(p_institution_id, p_patient_id, p_date);
  v_rule record;
  v_rule_service uuid;
  v_exception uuid;
begin
  select r.id, r.position, case when r.result_kind = 'service' then r.service_id else st.service_id end as result
    into v_rule
  from public.coverage_rule r
  left join public.patient_status st on st.institution_id = r.institution_id and st.id = v_status
  where r.institution_id = p_institution_id and r.deleted_at is null
    and (r.payer_operator = 'any'
         or (r.payer_operator = 'equals' and r.payer_id = v_payer)
         or (r.payer_operator = 'not_equals' and r.payer_id is distinct from v_payer))
    and (r.modality = 'any' or r.modality = v_modality)
    and (r.min_weekly_frequency is null or v_frequency >= r.min_weekly_frequency)
    and (not exists (select 1 from public.coverage_rule_status s where s.rule_id = r.id)
         or exists (select 1 from public.coverage_rule_status s where s.rule_id = r.id and s.status_id = v_status))
  order by r.position
  limit 1;

  -- Una regla "el estado del paciente" con un estado sin prestación no define nada (no se sigue de largo).
  v_rule_service := v_rule.result;

  select e.service_id into v_exception from public.coverage_exception e
  where e.institution_id = p_institution_id and e.patient_id = p_patient_id
    and e.valid_from <= p_date and (e.valid_to is null or e.valid_to >= p_date)
  order by e.valid_from desc limit 1;

  return query select
    coalesce(v_exception, v_rule_service),
    case when v_exception is not null then 'exception' when v_rule_service is not null then 'rule' else 'undefined' end,
    v_rule.id, v_rule.position, v_rule_service, v_payer, v_status, v_modality, v_frequency;
end;
$$;

revoke all on function private.resolve_coverage(uuid, uuid, date) from public;

-- Quién ve la prestación que corresponde: Dirección, Administración y el equipo tratante.
create function private.can_view_coverage(p_institution_id uuid, p_patient_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_institution_id, array['director', 'administration'])
      or private.is_on_care_team(p_institution_id, p_patient_id);
$$;

revoke all on function private.can_view_coverage(uuid, uuid) from public;
grant execute on function private.can_view_coverage(uuid, uuid) to authenticated;

create function public.patient_service_on(p_institution_id uuid, p_patient_id uuid, p_date date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_date date := coalesce(p_date, private.local_today());
  v record;
begin
  if auth.uid() is null or not private.can_view_coverage(p_institution_id, p_patient_id) then
    return null;
  end if;
  select * into v from private.resolve_coverage(p_institution_id, p_patient_id, v_date);
  return jsonb_build_object(
    'date', v_date,
    'source', v.source,
    'serviceId', v.service_id,
    'serviceName', (select name from public.service where id = v.service_id),
    'ruleId', v.rule_id,
    'rulePosition', v.rule_position,
    'ruleServiceName', (select name from public.service where id = v.rule_service_id),
    'payerName', (select name from public.payer where id = v.payer_id),
    'statusName', (select name from public.patient_status where id = v.status_id),
    'modality', v.modality,
    'weeklyFrequency', v.weekly_frequency,
    'exception', (select jsonb_build_object('id', e.id, 'reason', e.reason, 'validFrom', e.valid_from,
                                            'createdBy', (select full_name from public.user_profile where id = e.created_by))
                  from public.coverage_exception e
                  where e.institution_id = p_institution_id and e.patient_id = p_patient_id
                    and e.valid_from <= v_date and (e.valid_to is null or e.valid_to >= v_date)
                  order by e.valid_from desc limit 1)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Editar las reglas (solo Dirección)
-- ---------------------------------------------------------------------------
create function private.require_rules_editor(p_institution_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.has_role(p_institution_id, array['director']) then
    perform private.deny_professional_management(p_institution_id, 'coverage_rule', 'Intentó cambiar las reglas de cobertura sin rol de Dirección');
    return false;
  end if;
  perform private.require_coverage_module(p_institution_id);
  return true;
end;
$$;

revoke all on function private.require_rules_editor(uuid) from public;

create function private.coverage_rule_summary(p_rule_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'position', r.position,
    'payer', case r.payer_operator when 'any' then 'cualquiera'
             else (case r.payer_operator when 'equals' then '= ' else '≠ ' end) || (select name from public.payer where id = r.payer_id) end,
    'statuses', coalesce((select jsonb_agg(st.name order by st.sort_order) from public.coverage_rule_status s
                          join public.patient_status st on st.id = s.status_id where s.rule_id = r.id), '[]'::jsonb),
    'modality', r.modality,
    'minWeeklyFrequency', r.min_weekly_frequency,
    'result', case when r.result_kind = 'service' then (select name from public.service where id = r.service_id) else 'el estado del paciente' end)
  from public.coverage_rule r where r.id = p_rule_id;
$$;

revoke all on function private.coverage_rule_summary(uuid) from public;

-- Crea una regla al final, o reemplaza una (p_rule_id) en su misma posición.
create function public.save_coverage_rule(
  p_institution_id uuid,
  p_payer_operator text,
  p_payer_id uuid,
  p_status_ids uuid[],
  p_modality text,
  p_min_weekly_frequency integer,
  p_result_kind text,
  p_service_id uuid,
  p_rule_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.coverage_rule%rowtype;
  v_position integer;
  v_id uuid;
  v_payer uuid := case when p_payer_operator = 'any' then null else p_payer_id end;
  v_service uuid := case when p_result_kind = 'service' then p_service_id else null end;
begin
  if not private.require_rules_editor(p_institution_id) then
    return null;
  end if;
  if p_payer_operator is null or p_payer_operator not in ('any', 'equals', 'not_equals') then
    raise exception 'Elegí la condición de obra social.';
  end if;
  if p_payer_operator <> 'any' and not exists (select 1 from public.payer where institution_id = p_institution_id and id = p_payer_id and deleted_at is null) then
    raise exception 'Elegí una obra social vigente.';
  end if;
  if p_modality is null or p_modality not in ('any', 'outpatient', 'inpatient') then
    raise exception 'Elegí la modalidad.';
  end if;
  if p_min_weekly_frequency is not null and p_min_weekly_frequency not between 1 and 14 then
    raise exception 'La frecuencia semanal va de 1 a 14.';
  end if;
  if p_result_kind is null or p_result_kind not in ('service', 'patient_status') then
    raise exception 'Elegí qué prestación da la regla.';
  end if;
  if p_result_kind = 'service' and not exists (select 1 from public.service where institution_id = p_institution_id and id = p_service_id and deleted_at is null) then
    raise exception 'Elegí una prestación vigente.';
  end if;
  if exists (select 1 from unnest(coalesce(p_status_ids, '{}')) s(id)
             where not exists (select 1 from public.patient_status st where st.institution_id = p_institution_id and st.id = s.id and st.deleted_at is null)) then
    raise exception 'Uno de los estados elegidos no existe.';
  end if;

  if p_rule_id is not null then
    select * into v_old from public.coverage_rule
    where institution_id = p_institution_id and id = p_rule_id and deleted_at is null
    for update;
    if v_old.id is null then
      raise exception 'Esa regla no existe o ya se dio de baja.';
    end if;
    v_position := v_old.position;
    update public.coverage_rule set deleted_at = clock_timestamp() where id = v_old.id;
  else
    select coalesce(max(position), 0) + 1 into v_position from public.coverage_rule
    where institution_id = p_institution_id and deleted_at is null;
  end if;

  insert into public.coverage_rule (institution_id, position, payer_operator, payer_id, modality, min_weekly_frequency, result_kind, service_id, replaces_id)
  values (p_institution_id, v_position, p_payer_operator, v_payer, p_modality, p_min_weekly_frequency, p_result_kind, v_service, v_old.id)
  returning id into v_id;

  insert into public.coverage_rule_status (institution_id, rule_id, status_id)
  select distinct p_institution_id, v_id, s from unnest(coalesce(p_status_ids, '{}')) s;

  perform private.write_audit(p_institution_id, 'coverage_rule_changed', 'coverage_rule', v_id,
    jsonb_build_object('change', case when v_old.id is null then 'created' else 'replaced' end,
                       'before', case when v_old.id is null then null else private.coverage_rule_summary(v_old.id) end,
                       'after', private.coverage_rule_summary(v_id)));
  return v_id;
end;
$$;

-- Da de baja una regla y corre las de abajo un lugar.
create function public.delete_coverage_rule(p_institution_id uuid, p_rule_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_position integer;
begin
  if not private.require_rules_editor(p_institution_id) then
    return false;
  end if;
  update public.coverage_rule set deleted_at = clock_timestamp()
   where institution_id = p_institution_id and id = p_rule_id and deleted_at is null
  returning position into v_position;
  if v_position is null then
    raise exception 'Esa regla no existe o ya se dio de baja.';
  end if;
  -- Se corren de a una, de arriba hacia abajo, para no chocar con la posición única.
  perform private.shift_rules_up(p_institution_id, v_position);
  perform private.write_audit(p_institution_id, 'coverage_rule_changed', 'coverage_rule', p_rule_id,
    jsonb_build_object('change', 'deleted', 'before', private.coverage_rule_summary(p_rule_id)));
  return true;
end;
$$;

create function private.shift_rules_up(p_institution_id uuid, p_from integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rule record;
begin
  for v_rule in
    select id, position from public.coverage_rule
    where institution_id = p_institution_id and deleted_at is null and position > p_from
    order by position
  loop
    update public.coverage_rule set position = v_rule.position - 1 where id = v_rule.id;
  end loop;
end;
$$;

revoke all on function private.shift_rules_up(uuid, integer) from public;

-- Sube (p_direction = -1) o baja (+1) una regla un lugar.
create function public.move_coverage_rule(p_institution_id uuid, p_rule_id uuid, p_direction integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rule public.coverage_rule%rowtype;
  v_other public.coverage_rule%rowtype;
begin
  if not private.require_rules_editor(p_institution_id) then
    return false;
  end if;
  if p_direction not in (-1, 1) then
    raise exception 'Una regla se mueve de a un lugar.';
  end if;
  select * into v_rule from public.coverage_rule
  where institution_id = p_institution_id and id = p_rule_id and deleted_at is null for update;
  if v_rule.id is null then
    raise exception 'Esa regla no existe o ya se dio de baja.';
  end if;
  select * into v_other from public.coverage_rule
  where institution_id = p_institution_id and deleted_at is null and position = v_rule.position + p_direction for update;
  if v_other.id is null then
    return false;
  end if;
  update public.coverage_rule set position = 0 - v_rule.position where id = v_rule.id;
  update public.coverage_rule set position = v_rule.position where id = v_other.id;
  update public.coverage_rule set position = v_other.position where id = v_rule.id;
  perform private.write_audit(p_institution_id, 'coverage_rule_changed', 'coverage_rule', p_rule_id,
    jsonb_build_object('change', 'moved', 'from', v_rule.position, 'to', v_other.position));
  return true;
end;
$$;

-- La posición 0 - n se usa un instante al mover; la restricción la deja pasar dentro del update.
alter table public.coverage_rule drop constraint coverage_rule_position_check;
alter table public.coverage_rule add constraint coverage_rule_position_check check (position <> 0);

-- Prestación de cada estado (Dirección).
create function public.set_patient_status_billing(p_institution_id uuid, p_status_id uuid, p_service_id uuid, p_is_billable boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
begin
  if not private.require_rules_editor(p_institution_id) then
    return false;
  end if;
  if p_service_id is not null and not exists (select 1 from public.service where institution_id = p_institution_id and id = p_service_id and deleted_at is null) then
    raise exception 'Elegí una prestación vigente.';
  end if;
  select jsonb_build_object('status', name, 'service', (select name from public.service where id = service_id), 'isBillable', is_billable)
    into v_before
  from public.patient_status where institution_id = p_institution_id and id = p_status_id and deleted_at is null;
  if v_before is null then
    raise exception 'Ese estado no existe.';
  end if;
  update public.patient_status set service_id = p_service_id, is_billable = coalesce(p_is_billable, false)
   where institution_id = p_institution_id and id = p_status_id;
  perform private.write_audit(p_institution_id, 'coverage_rule_changed', 'patient_status', p_status_id,
    jsonb_build_object('change', 'status_billing', 'before', v_before,
                       'after', jsonb_build_object('service', (select name from public.service where id = p_service_id), 'isBillable', coalesce(p_is_billable, false))));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Excepciones (Dirección y Administración)
-- ---------------------------------------------------------------------------
create function public.set_coverage_exception(p_institution_id uuid, p_patient_id uuid, p_service_id uuid, p_reason text, p_valid_from date default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from date := coalesce(p_valid_from, private.local_today());
  v_open public.coverage_exception%rowtype;
  v_id uuid;
begin
  if auth.uid() is null or not private.can_manage_prices(p_institution_id) then
    perform private.deny_professional_management(p_institution_id, 'coverage_exception', 'Intentó cargar una excepción de cobertura sin permiso');
    return null;
  end if;
  perform private.require_coverage_module(p_institution_id);
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Escribí el motivo de la excepción.';
  end if;
  if not exists (select 1 from public.patient where institution_id = p_institution_id and id = p_patient_id and deleted_at is null) then
    raise exception 'Ese paciente no existe.';
  end if;
  if not exists (select 1 from public.service where institution_id = p_institution_id and id = p_service_id and deleted_at is null) then
    raise exception 'Elegí una prestación vigente.';
  end if;

  select * into v_open from public.coverage_exception
  where institution_id = p_institution_id and patient_id = p_patient_id and valid_to is null for update;
  if v_open.id is not null then
    if v_from <= v_open.valid_from then
      raise exception 'La excepción nueva tiene que regir después del %, que es desde cuando rige la actual.', to_char(v_open.valid_from, 'DD/MM/YYYY');
    end if;
    update public.coverage_exception set valid_to = v_from - 1, ended_at = clock_timestamp(), ended_by = auth.uid(), end_reason = 'Reemplazada por otra excepción'
     where id = v_open.id;
  end if;

  insert into public.coverage_exception (institution_id, patient_id, service_id, reason, valid_from, created_by)
  values (p_institution_id, p_patient_id, p_service_id, trim(p_reason), v_from, auth.uid())
  returning id into v_id;

  perform private.write_audit(p_institution_id, 'coverage_exception_changed', 'patient', p_patient_id,
    jsonb_build_object('change', 'set', 'service', (select name from public.service where id = p_service_id),
                       'reason', trim(p_reason), 'validFrom', v_from));
  return v_id;
end;
$$;

-- Termina la excepción: rige hasta ayer (o hasta hoy si empezó hoy no rige ningún día).
create function public.end_coverage_exception(p_institution_id uuid, p_exception_id uuid, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.coverage_exception%rowtype;
begin
  if auth.uid() is null or not private.can_manage_prices(p_institution_id) then
    return private.deny_professional_management(p_institution_id, 'coverage_exception', 'Intentó terminar una excepción de cobertura sin permiso');
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Escribí por qué se termina la excepción.';
  end if;
  update public.coverage_exception
     set valid_to = greatest(valid_from - 1, private.local_today() - 1), ended_at = clock_timestamp(), ended_by = auth.uid(), end_reason = trim(p_reason)
   where institution_id = p_institution_id and id = p_exception_id and valid_to is null
  returning * into v_row;
  if v_row.id is null then
    raise exception 'Esa excepción no existe o ya terminó.';
  end if;
  perform private.write_audit(p_institution_id, 'coverage_exception_changed', 'patient', v_row.patient_id,
    jsonb_build_object('change', 'ended', 'reason', trim(p_reason)));
  return true;
end;
$$;

revoke all on function public.patient_service_on(uuid, uuid, date) from public, anon;
revoke all on function public.save_coverage_rule(uuid, text, uuid, uuid[], text, integer, text, uuid, uuid) from public, anon;
revoke all on function public.delete_coverage_rule(uuid, uuid) from public, anon;
revoke all on function public.move_coverage_rule(uuid, uuid, integer) from public, anon;
revoke all on function public.set_patient_status_billing(uuid, uuid, uuid, boolean) from public, anon;
revoke all on function public.set_coverage_exception(uuid, uuid, uuid, text, date) from public, anon;
revoke all on function public.end_coverage_exception(uuid, uuid, text) from public, anon;
grant execute on function public.patient_service_on(uuid, uuid, date) to authenticated;
grant execute on function public.save_coverage_rule(uuid, text, uuid, uuid[], text, integer, text, uuid, uuid) to authenticated;
grant execute on function public.delete_coverage_rule(uuid, uuid) to authenticated;
grant execute on function public.move_coverage_rule(uuid, uuid, integer) to authenticated;
grant execute on function public.set_patient_status_billing(uuid, uuid, uuid, boolean) to authenticated;
grant execute on function public.set_coverage_exception(uuid, uuid, uuid, text, date) to authenticated;
grant execute on function public.end_coverage_exception(uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS: la aplicación solo lee.
-- ---------------------------------------------------------------------------
revoke all on public.coverage_rule, public.coverage_rule_status, public.coverage_exception from anon, authenticated;
grant select on public.coverage_rule, public.coverage_rule_status, public.coverage_exception to authenticated;

alter table public.coverage_rule enable row level security;
alter table public.coverage_rule_status enable row level security;
alter table public.coverage_exception enable row level security;

create policy coverage_rule_select_members on public.coverage_rule
  for select to authenticated
  using (private.is_member(institution_id));

create policy coverage_rule_status_select_members on public.coverage_rule_status
  for select to authenticated
  using (private.is_member(institution_id));

create policy coverage_exception_select on public.coverage_exception
  for select to authenticated
  using (private.can_view_coverage(institution_id, patient_id));
