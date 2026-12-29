-- Semanas 38 y 39 — Ronda de administración, hora real de la toma y corrección con el registro anterior a la vista
-- (flujo 15, ADR 0027). Reglas 1, 2, 3, 5, 6, 7, 10 y 11 de CLAUDE.md.
--   · medication_administration es de solo inserción: una toma no se edita. Corregir la hora agrega un registro que
--     reemplaza al anterior (replaces_id); el anterior queda a la vista, tachado.
--   · Cada toma apunta a la VERSIÓN del esquema que regía en el horario previsto (ADR 0026).
--   · Tres horas: prevista (fecha + horario del esquema), de administración (la carga Enfermería) y de registro (la pone
--     el servidor).
--   · Ventanas, configurables por institución: se registra desde 60 minutos antes; pasados 30 minutos la toma está
--     atrasada; la hora de administración no es futura ni anterior a 120 minutos antes de la prevista.
--   · Registran Dirección y Enfermería. Ven la ronda Dirección, Enfermería y el equipo tratante (can_view_medication).

alter table public.institution_setting
  add column medication_early_minutes integer not null default 60 check (medication_early_minutes between 0 and 240),
  add column medication_late_minutes integer not null default 30 check (medication_late_minutes between 5 and 240),
  add column medication_backdate_minutes integer not null default 120 check (medication_backdate_minutes between 15 and 720);

comment on column public.institution_setting.medication_early_minutes is 'Cuántos minutos antes del horario previsto se puede registrar una toma.';
comment on column public.institution_setting.medication_late_minutes is 'Pasados estos minutos del horario previsto, la toma figura atrasada y se pide la hora real.';
comment on column public.institution_setting.medication_backdate_minutes is 'La hora de administración no puede ser anterior a esta cantidad de minutos antes del horario previsto.';

create table public.medication_administration (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  patient_id uuid not null,
  admission_id uuid not null,
  order_id uuid not null,
  -- Fecha y horario previstos (hora de Mendoza). Vacíos en una toma a demanda.
  scheduled_date date,
  scheduled_time time,
  status text not null check (status in ('administered', 'not_administered')),
  reason_code text check (reason_code in ('refused', 'leave', 'suspended_by_shift', 'other')),
  reason_note text,
  administered_at timestamptz,
  recorded_at timestamptz not null default clock_timestamp(),
  recorded_by uuid not null references public.user_profile (id),
  replaces_id uuid,
  correction_reason text,
  unique (institution_id, id),
  check ((scheduled_date is null) = (scheduled_time is null)),
  check ((status = 'administered') = (administered_at is not null)),
  check (status = 'administered' or reason_code is not null),
  check (reason_code is distinct from 'other' or length(trim(coalesce(reason_note, ''))) > 0),
  check ((replaces_id is null) = (correction_reason is null)),
  foreign key (institution_id, patient_id) references public.patient (institution_id, id),
  foreign key (institution_id, admission_id) references public.admission (institution_id, id),
  foreign key (institution_id, order_id) references public.medication_order (institution_id, id),
  foreign key (institution_id, replaces_id) references public.medication_administration (institution_id, id)
);

comment on table public.medication_administration is 'Cada toma registrada (flujo 15). Solo inserción: una corrección es un registro nuevo que reemplaza al anterior.';

-- Una toma prevista se registra una vez; las correcciones forman una cadena sin ramas.
create unique index medication_administration_one_per_dose on public.medication_administration (order_id, scheduled_date, scheduled_time)
  where replaces_id is null and scheduled_date is not null;
create unique index medication_administration_one_correction on public.medication_administration (replaces_id) where replaces_id is not null;
create index medication_administration_patient_idx on public.medication_administration (institution_id, patient_id, recorded_at);

create trigger reject_change before update or delete on public.medication_administration for each row execute function private.reject_change();

insert into public.audit_action (code, name) values
  ('medication_administered',              'Registró una toma de medicación'),
  ('medication_administration_corrected',  'Corrigió la hora de una toma de medicación');

-- ---------------------------------------------------------------------------
-- Auxiliares
-- ---------------------------------------------------------------------------
create function private.can_administer(p_institution_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_institution_id, array['director', 'nursing']);
$$;

revoke all on function private.can_administer(uuid) from public;
grant execute on function private.can_administer(uuid) to authenticated;

-- El instante de un horario previsto, en hora de Mendoza.
create function private.dose_instant(p_date date, p_time time)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select (p_date + p_time) at time zone 'America/Argentina/Mendoza';
$$;

create function private.medication_windows(p_institution_id uuid, out early_m integer, out late_m integer, out backdate_m integer)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(max(s.medication_early_minutes), 60), coalesce(max(s.medication_late_minutes), 30), coalesce(max(s.medication_backdate_minutes), 120)
  from public.institution_setting s where s.institution_id = p_institution_id;
$$;

revoke all on function private.dose_instant(date, time) from public;
revoke all on function private.medication_windows(uuid) from public;

-- Tomas previstas de un día para los internados: la versión que rige en cada horario, con su registro vigente.
create function private.scheduled_doses(p_institution_id uuid, p_date date)
returns table (order_id uuid, patient_id uuid, admission_id uuid, scheduled_time time, scheduled_at timestamptz, administration_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, o.patient_id, a.id, t.time_of_day, private.dose_instant(p_date, t.time_of_day),
         (select ma.id from public.medication_administration ma
          where ma.order_id = o.id and ma.scheduled_date = p_date and ma.scheduled_time = t.time_of_day
            and not exists (select 1 from public.medication_administration c where c.replaces_id = ma.id)
          order by ma.recorded_at desc limit 1)
  from public.medication_order o
  join public.medication_order_time t on t.order_id = o.id
  join public.admission a on a.institution_id = o.institution_id and a.patient_id = o.patient_id
  where o.institution_id = p_institution_id
    and not o.is_prn
    and o.valid_from <= private.dose_instant(p_date, t.time_of_day)
    and (o.valid_to is null or o.valid_to > private.dose_instant(p_date, t.time_of_day))
    and a.admitted_at <= private.dose_instant(p_date, t.time_of_day)
    and (a.discharged_at is null or a.discharged_at > private.dose_instant(p_date, t.time_of_day));
$$;

revoke all on function private.scheduled_doses(uuid, date) from public;

-- Valida la hora de administración contra las ventanas.
create function private.validate_administered_at(p_institution_id uuid, p_order public.medication_order, p_scheduled_at timestamptz, p_at timestamptz)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  w record := private.medication_windows(p_institution_id);
begin
  if p_at > clock_timestamp() + interval '1 minute' then
    raise exception 'La hora de administración no puede ser futura.';
  end if;
  if p_scheduled_at is not null and p_at < p_scheduled_at - make_interval(mins => w.backdate_m) then
    raise exception 'La hora es demasiado anterior al horario previsto: revisala.';
  end if;
  if p_scheduled_at is null and (p_at < p_order.valid_from or p_at < clock_timestamp() - interval '24 hours') then
    raise exception 'La hora tiene que ser de las últimas 24 horas y posterior a la indicación.';
  end if;
end;
$$;

revoke all on function private.validate_administered_at(uuid, public.medication_order, timestamptz, timestamptz) from public;

create function private.administration_summary(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('order', private.medication_order_summary(ma.order_id), 'status', ma.status, 'reason', ma.reason_code, 'note', ma.reason_note,
                            'scheduled', case when ma.scheduled_date is null then null else to_char(ma.scheduled_date + ma.scheduled_time, 'YYYY-MM-DD HH24:MI') end,
                            'administeredAt', ma.administered_at, 'recordedAt', ma.recorded_at)
  from public.medication_administration ma where ma.id = p_id;
$$;

revoke all on function private.administration_summary(uuid) from public;

-- ---------------------------------------------------------------------------
-- Registrar una toma (regla 10: una operación del servidor)
-- ---------------------------------------------------------------------------
create function public.record_administration(
  p_institution_id uuid,
  p_order_id uuid,
  p_status text,
  p_scheduled_date date default null,
  p_scheduled_time time default null,
  p_administered_at timestamptz default null,
  p_reason_code text default null,
  p_reason_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.medication_order%rowtype;
  v_admission uuid;
  v_scheduled_at timestamptz;
  v_at timestamptz;
  v_id uuid;
  w record := private.medication_windows(p_institution_id);
begin
  if auth.uid() is null then
    return null;
  end if;
  if not private.can_administer(p_institution_id) then
    perform private.deny_professional_management(p_institution_id, 'medication_administration', 'Intentó registrar una toma sin ser Dirección ni Enfermería');
    return null;
  end if;
  perform private.require_medication_module(p_institution_id);
  select * into v_order from public.medication_order where institution_id = p_institution_id and id = p_order_id;
  if v_order.id is null then
    raise exception 'Ese esquema no existe.';
  end if;
  v_admission := private.open_admission(p_institution_id, v_order.patient_id);
  if v_admission is null then
    raise exception 'El paciente no está internado: la ronda es de internación.';
  end if;
  if p_status not in ('administered', 'not_administered') then
    raise exception 'Elegí si se administró o no.';
  end if;

  if v_order.is_prn then
    if p_scheduled_date is not null or p_scheduled_time is not null then
      raise exception 'Una toma a demanda no tiene horario previsto.';
    end if;
    if v_order.valid_to is not null then
      raise exception 'Ese esquema ya no está vigente.';
    end if;
  else
    if p_scheduled_date is null or p_scheduled_time is null then
      raise exception 'Falta el horario previsto de la toma.';
    end if;
    v_scheduled_at := private.dose_instant(p_scheduled_date, p_scheduled_time);
    if not exists (select 1 from private.scheduled_doses(p_institution_id, p_scheduled_date) d
                   where d.order_id = v_order.id and d.scheduled_time = p_scheduled_time) then
      raise exception 'Ese horario no corresponde a un esquema vigente: revisá la ronda.';
    end if;
    if clock_timestamp() < v_scheduled_at - make_interval(mins => w.early_m) then
      raise exception 'Todavía no: se registra desde las %.',
        to_char((v_scheduled_at - make_interval(mins => w.early_m)) at time zone 'America/Argentina/Mendoza', 'HH24:MI');
    end if;
    if exists (select 1 from public.medication_administration
               where order_id = v_order.id and scheduled_date = p_scheduled_date and scheduled_time = p_scheduled_time) then
      raise exception 'Esa toma ya está registrada. Si la hora está mal, corregila.';
    end if;
  end if;

  if p_status = 'administered' then
    v_at := coalesce(p_administered_at, clock_timestamp());
    perform private.validate_administered_at(p_institution_id, v_order, v_scheduled_at, v_at);
  else
    if p_reason_code is null or p_reason_code not in ('refused', 'leave', 'suspended_by_shift', 'other') then
      raise exception 'Elegí el motivo por el que no se administró.';
    end if;
    if p_reason_code = 'other' and length(trim(coalesce(p_reason_note, ''))) = 0 then
      raise exception 'Escribí el motivo.';
    end if;
  end if;

  insert into public.medication_administration (institution_id, patient_id, admission_id, order_id, scheduled_date, scheduled_time, status,
                                                reason_code, reason_note, administered_at, recorded_by)
  values (p_institution_id, v_order.patient_id, v_admission, v_order.id, p_scheduled_date, p_scheduled_time, p_status,
          case when p_status = 'not_administered' then p_reason_code end,
          case when p_status = 'not_administered' then nullif(trim(coalesce(p_reason_note, '')), '') end,
          v_at, auth.uid())
  returning id into v_id;

  perform private.write_audit(p_institution_id, 'medication_administered', 'patient', v_order.patient_id,
    jsonb_build_object('administration_id', v_id) || private.administration_summary(v_id));
  return v_id;
end;
$$;

-- Corregir la hora: registro nuevo que reemplaza al anterior, con motivo.
create function public.correct_administration_time(p_institution_id uuid, p_administration_id uuid, p_administered_at timestamptz, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.medication_administration%rowtype;
  v_order public.medication_order%rowtype;
  v_id uuid;
begin
  if auth.uid() is null then
    return null;
  end if;
  if not private.can_administer(p_institution_id) then
    perform private.deny_professional_management(p_institution_id, 'medication_administration', 'Intentó corregir una toma sin ser Dirección ni Enfermería');
    return null;
  end if;
  select * into v_old from public.medication_administration where institution_id = p_institution_id and id = p_administration_id for update;
  if v_old.id is null then
    raise exception 'Esa toma no existe.';
  end if;
  if exists (select 1 from public.medication_administration where replaces_id = v_old.id) then
    raise exception 'Esa toma ya fue corregida: corregí el registro vigente.';
  end if;
  if v_old.status <> 'administered' then
    raise exception 'Solo se corrige la hora de una toma administrada.';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Escribí el motivo de la corrección.';
  end if;
  if p_administered_at is null or p_administered_at = v_old.administered_at then
    raise exception 'Elegí la hora correcta.';
  end if;
  select * into v_order from public.medication_order where id = v_old.order_id;
  perform private.validate_administered_at(p_institution_id, v_order,
    case when v_old.scheduled_date is null then null else private.dose_instant(v_old.scheduled_date, v_old.scheduled_time) end, p_administered_at);

  insert into public.medication_administration (institution_id, patient_id, admission_id, order_id, scheduled_date, scheduled_time, status,
                                                administered_at, recorded_by, replaces_id, correction_reason)
  values (p_institution_id, v_old.patient_id, v_old.admission_id, v_old.order_id, v_old.scheduled_date, v_old.scheduled_time, 'administered',
          p_administered_at, auth.uid(), v_old.id, trim(p_reason))
  returning id into v_id;

  perform private.write_audit(p_institution_id, 'medication_administration_corrected', 'patient', v_old.patient_id,
    jsonb_build_object('administration_id', v_id, 'replaces_id', v_old.id, 'before', v_old.administered_at, 'after', p_administered_at, 'reason', trim(p_reason)));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- La ronda de un día: internados que la persona ve, con sus tomas previstas y a demanda.
-- ---------------------------------------------------------------------------
create function private.administration_json(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', ma.id, 'status', ma.status, 'reasonCode', ma.reason_code, 'reasonNote', ma.reason_note,
    'administeredAt', ma.administered_at, 'recordedAt', ma.recorded_at,
    'recordedBy', (select full_name from public.user_profile where id = ma.recorded_by),
    -- Los registros reemplazados, del más nuevo al más viejo, para mostrarlos tachados.
    'history', coalesce((
      with recursive chain as (
        select prev.* from public.medication_administration prev where prev.id = ma.replaces_id
        union all
        select prev.* from public.medication_administration prev join chain on prev.id = chain.replaces_id
      )
      select jsonb_agg(jsonb_build_object('administeredAt', c.administered_at, 'recordedAt', c.recorded_at,
                                          'recordedBy', (select full_name from public.user_profile where id = c.recorded_by)) order by c.recorded_at desc)
      from chain c), '[]'::jsonb),
    'correctionReason', ma.correction_reason)
  from public.medication_administration ma where ma.id = p_id;
$$;

revoke all on function private.administration_json(uuid) from public;

create function public.medication_round(p_institution_id uuid, p_date date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_date date := coalesce(p_date, private.local_today());
  w record := private.medication_windows(p_institution_id);
begin
  if auth.uid() is null or not (private.can_administer(p_institution_id) or private.has_role(p_institution_id, array['professional'])) then
    return null;
  end if;
  return jsonb_build_object(
    'date', v_date,
    'now', clock_timestamp(),
    'canRecord', private.can_administer(p_institution_id),
    'earlyMinutes', w.early_m, 'lateMinutes', w.late_m, 'backdateMinutes', w.backdate_m,
    'patients', coalesce((
      select jsonb_agg(jsonb_build_object(
        'patientId', p.id, 'admissionId', a.id,
        'patientName', coalesce(p.chosen_name, p.first_name) || ' ' || p.last_name,
        'bed', (select r.name || ' · ' || b.name from public.bed_occupancy bo join public.bed b on b.id = bo.bed_id join public.room r on r.id = b.room_id
                where bo.admission_id = a.id and bo.ended_at is null),
        'doses', coalesce((
          select jsonb_agg(jsonb_build_object(
            'orderId', d.order_id, 'scheduledTime', to_char(d.scheduled_time, 'HH24:MI'), 'scheduledAt', d.scheduled_at,
            'medication', m.name || coalesce(' ' || m.presentation, ''), 'dose', o.dose, 'route', rt.code, 'version', o.version,
            'instructions', o.instructions,
            'administration', case when d.administration_id is null then null else private.administration_json(d.administration_id) end)
            order by d.scheduled_time, m.name)
          from private.scheduled_doses(p_institution_id, v_date) d
          join public.medication_order o on o.id = d.order_id
          join public.medication m on m.id = o.medication_id
          join public.medication_route rt on rt.id = o.route_id
          where d.patient_id = p.id and d.admission_id = a.id), '[]'::jsonb),
        'prn', coalesce((
          select jsonb_agg(jsonb_build_object(
            'orderId', o.id, 'medication', m.name || coalesce(' ' || m.presentation, ''), 'dose', o.dose, 'route', rt.code,
            'indication', o.prn_indication, 'version', o.version,
            'given', coalesce((select jsonb_agg(private.administration_json(ma.id) order by ma.recorded_at)
                               from public.medication_administration ma
                               where ma.order_id = o.id and ma.scheduled_date is null
                                 and not exists (select 1 from public.medication_administration c where c.replaces_id = ma.id)
                                 and (ma.administered_at at time zone 'America/Argentina/Mendoza')::date = v_date), '[]'::jsonb))
            order by m.name)
          from public.medication_order o
          join public.medication m on m.id = o.medication_id
          join public.medication_route rt on rt.id = o.route_id
          where o.institution_id = p_institution_id and o.patient_id = p.id and o.is_prn and o.valid_to is null), '[]'::jsonb))
        order by p.last_name, p.first_name)
      from public.admission a
      join public.patient p on p.id = a.patient_id
      where a.institution_id = p_institution_id and a.discharged_at is null
        and private.can_view_medication(p_institution_id, p.id)), '[]'::jsonb));
end;
$$;

-- Tomas de un paciente para la ficha (últimos días), incluidas las corregidas.
create function public.patient_administrations(p_institution_id uuid, p_patient_id uuid, p_days integer default 7)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when auth.uid() is null or not private.can_view_medication(p_institution_id, p_patient_id) then null else
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', ma.id, 'medication', m.name || coalesce(' ' || m.presentation, ''), 'dose', o.dose, 'route', rt.code, 'version', o.version,
        'scheduledTime', to_char(ma.scheduled_time, 'HH24:MI'), 'scheduledDate', ma.scheduled_date,
        'status', ma.status, 'reasonCode', ma.reason_code, 'reasonNote', ma.reason_note,
        'administeredAt', ma.administered_at, 'recordedAt', ma.recorded_at,
        'recordedBy', (select full_name from public.user_profile where id = ma.recorded_by),
        'replaced', exists (select 1 from public.medication_administration c where c.replaces_id = ma.id),
        'correctionReason', ma.correction_reason)
        order by coalesce(ma.administered_at, private.dose_instant(ma.scheduled_date, ma.scheduled_time), ma.recorded_at) desc, ma.recorded_at desc)
      from public.medication_administration ma
      join public.medication_order o on o.id = ma.order_id
      join public.medication m on m.id = o.medication_id
      join public.medication_route rt on rt.id = o.route_id
      where ma.institution_id = p_institution_id and ma.patient_id = p_patient_id
        and ma.recorded_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 90)))), '[]'::jsonb)
  end;
$$;

-- Dosis previstas de hoy, hasta ahora, sin registrar: el egreso las avisa (flujo 13).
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
    'pendingDoses', (select count(*) from private.scheduled_doses(p_institution_id, private.local_today()) d
                     where d.patient_id = p_patient_id and d.administration_id is null and d.scheduled_at <= clock_timestamp()));
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.record_administration(uuid, uuid, text, date, time, timestamptz, text, text)',
    'public.correct_administration_time(uuid, uuid, timestamptz, text)',
    'public.medication_round(uuid, date)',
    'public.patient_administrations(uuid, uuid, integer)']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS: la aplicación solo lee.
-- ---------------------------------------------------------------------------
revoke all on public.medication_administration from anon, authenticated;
grant select on public.medication_administration to authenticated;
alter table public.medication_administration enable row level security;

create policy medication_administration_select on public.medication_administration for select to authenticated
  using (private.can_view_medication(institution_id, patient_id));
