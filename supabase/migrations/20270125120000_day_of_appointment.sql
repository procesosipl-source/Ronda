-- Semana 13 — El día del turno: confirmar, marcar llegada, hacer pasar, finalizar y ausente.
-- Flujo 05 y pantalla docs/pantallas/panel-del-dia.md. Decisiones del 04/12/2026 (ADR 0011):
--   · Cada paso guarda su hora (de ahí salen la espera y la duración de la consulta).
--   · Se puede deshacer el último paso, el mismo día y con motivo. Atendido no se deshace.
--   · Marcar llegada: quien maneja la agenda de la institución. El resto: también el profesional, en sus turnos.

alter table public.appointment
  add column confirmed_at timestamptz,
  add column confirmed_via text check (confirmed_via in ('phone', 'front_desk', 'whatsapp')),
  add column arrived_at timestamptz,
  add column started_at timestamptz,
  add column finished_at timestamptz,
  add column no_show_at timestamptz,
  add constraint appointment_confirmation_complete check ((confirmed_at is null) = (confirmed_via is null));

comment on column public.appointment.confirmed_via is 'De dónde vino la confirmación: teléfono, mostrador o WhatsApp (etapa 8.1).';

-- Los saltos de estado (flujos 05 y 06). Para deshacer el último paso, la función de deshacer
-- prende la marca local ronda.undo_step: sin ella, un turno nunca vuelve atrás.
create or replace function private.guard_appointment()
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
    if not v_allowed and coalesce(current_setting('ronda.undo_step', true), '') = 'on' then
      v_allowed := (old.status, new.status) in (
        ('confirmed', 'scheduled'),
        ('waiting', 'scheduled'), ('waiting', 'confirmed'),
        ('in_progress', 'waiting'),
        ('no_show', 'scheduled'), ('no_show', 'confirmed')
      );
    end if;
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

insert into public.audit_action (code, name) values
  ('appointment_status_changed', 'Cambió el estado de un turno'),
  ('appointment_step_undone',    'Deshizo un paso de un turno');

create function private.appointment_status_name(p_status text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_status
    when 'scheduled' then 'Programado' when 'confirmed' then 'Confirmado' when 'waiting' then 'En sala de espera'
    when 'in_progress' then 'En consulta' when 'attended' then 'Atendido' when 'no_show' then 'Ausente'
    when 'cancelled' then 'Cancelado' when 'rescheduled' then 'Reprogramado' end;
$$;

-- ---------------------------------------------------------------------------
-- Avanzar un paso (flujo 05). p_step: confirm, arrive, start, finish o no_show.
-- Devuelve false si la persona no tiene permiso (y lo registra como acceso denegado).
-- ---------------------------------------------------------------------------
create function public.advance_appointment(p_institution_id uuid, p_appointment_id uuid, p_step text, p_via text default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appointment public.appointment%rowtype;
  v_allowed boolean;
  v_to text;
  v_now timestamptz := clock_timestamp();
begin
  if p_step not in ('confirm', 'arrive', 'start', 'finish', 'no_show') then
    raise exception 'Ese paso no existe.';
  end if;
  select * into v_appointment from public.appointment
  where institution_id = p_institution_id and id = p_appointment_id
  for update;

  -- Marcar llegada es de quien está en el mostrador; lo demás, también del profesional del turno.
  v_allowed := auth.uid() is not null and v_appointment.id is not null and case
    when p_step = 'arrive' then private.can_manage_agenda(p_institution_id)
    else private.can_book(p_institution_id, v_appointment.professional_id) end;
  if not v_allowed then
    if auth.uid() is not null and exists (select 1 from public.institution where id = p_institution_id) then
      perform private.write_audit(p_institution_id, 'access_denied', 'appointment', p_appointment_id,
        jsonb_build_object('reason', 'Intentó cambiar el estado de un turno sin permiso', 'step', p_step));
    end if;
    return false;
  end if;

  if p_step = 'confirm' then
    if v_appointment.status <> 'scheduled' then
      raise exception 'Solo se confirma un turno programado.';
    end if;
    if p_via is null or p_via not in ('phone', 'front_desk', 'whatsapp') then
      raise exception 'Elegí cómo confirmó: por teléfono, en el mostrador o por WhatsApp.';
    end if;
    v_to := 'confirmed';
    update public.appointment set status = v_to, confirmed_at = v_now, confirmed_via = p_via where id = p_appointment_id;
  elsif p_step = 'arrive' then
    if v_appointment.status not in ('scheduled', 'confirmed') then
      raise exception 'Solo se marca la llegada de un turno programado o confirmado.';
    end if;
    if (v_appointment.starts_at at time zone 'America/Argentina/Mendoza')::date <> private.local_today() then
      raise exception 'La llegada se marca el día del turno.';
    end if;
    v_to := 'waiting';
    update public.appointment set status = v_to, arrived_at = v_now where id = p_appointment_id;
  elsif p_step = 'start' then
    if v_appointment.status <> 'waiting' then
      raise exception 'Solo pasa a consulta un paciente que está en la sala de espera.';
    end if;
    v_to := 'in_progress';
    update public.appointment set status = v_to, started_at = v_now where id = p_appointment_id;
  elsif p_step = 'finish' then
    if v_appointment.status <> 'in_progress' then
      raise exception 'Solo se finaliza un turno que está en consulta.';
    end if;
    v_to := 'attended';
    update public.appointment set status = v_to, finished_at = v_now where id = p_appointment_id;
  else
    if v_appointment.status not in ('scheduled', 'confirmed') then
      raise exception 'Solo se marca ausente un turno programado o confirmado.';
    end if;
    if v_appointment.starts_at > v_now then
      raise exception 'Todavía no es la hora del turno: no se puede marcar ausente.';
    end if;
    v_to := 'no_show';
    update public.appointment set status = v_to, no_show_at = v_now where id = p_appointment_id;
  end if;

  perform private.write_audit(p_institution_id, 'appointment_status_changed', 'patient', v_appointment.patient_id,
    jsonb_build_object('appointment_id', p_appointment_id,
                       'professional', private.professional_name(v_appointment.professional_id),
                       'starts_at', v_appointment.starts_at,
                       'from', private.appointment_status_name(v_appointment.status),
                       'to', private.appointment_status_name(v_to),
                       'via', p_via));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Deshacer el último paso (decidido el 04/12/2026): el mismo día en que se hizo, con motivo.
-- Atendido no se deshace (flujo 05). Lo puede deshacer quien podía hacerlo.
-- ---------------------------------------------------------------------------
create function public.undo_appointment_step(p_institution_id uuid, p_appointment_id uuid, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appointment public.appointment%rowtype;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_allowed boolean;
  v_step_at timestamptz;
  v_to text;
begin
  select * into v_appointment from public.appointment
  where institution_id = p_institution_id and id = p_appointment_id
  for update;
  -- La llegada la deshace quien la puede marcar; lo demás, también el profesional del turno.
  v_allowed := auth.uid() is not null and v_appointment.id is not null and case
    when v_appointment.status = 'waiting' then private.can_manage_agenda(p_institution_id)
    else private.can_book(p_institution_id, v_appointment.professional_id) end;
  if not v_allowed then
    if auth.uid() is not null and exists (select 1 from public.institution where id = p_institution_id) then
      perform private.write_audit(p_institution_id, 'access_denied', 'appointment', p_appointment_id,
        jsonb_build_object('reason', 'Intentó deshacer un paso de un turno sin permiso'));
    end if;
    return false;
  end if;

  if v_appointment.status not in ('confirmed', 'waiting', 'in_progress', 'no_show') then
    raise exception 'Ese turno no tiene un paso para deshacer.';
  end if;
  if v_reason is null then
    raise exception 'Escribí por qué se deshace.';
  end if;

  v_step_at := case v_appointment.status
    when 'confirmed' then v_appointment.confirmed_at
    when 'waiting' then v_appointment.arrived_at
    when 'in_progress' then v_appointment.started_at
    else v_appointment.no_show_at end;
  if v_step_at is null or (v_step_at at time zone 'America/Argentina/Mendoza')::date <> private.local_today() then
    raise exception 'Solo se deshace un paso hecho hoy.';
  end if;

  v_to := case v_appointment.status
    when 'confirmed' then 'scheduled'
    when 'in_progress' then 'waiting'
    else case when v_appointment.confirmed_at is not null then 'confirmed' else 'scheduled' end end;

  perform set_config('ronda.undo_step', 'on', true);
  update public.appointment
     set status = v_to,
         confirmed_at = case when v_appointment.status = 'confirmed' then null else confirmed_at end,
         confirmed_via = case when v_appointment.status = 'confirmed' then null else confirmed_via end,
         arrived_at = case when v_appointment.status = 'waiting' then null else arrived_at end,
         started_at = case when v_appointment.status = 'in_progress' then null else started_at end,
         no_show_at = case when v_appointment.status = 'no_show' then null else no_show_at end
   where id = p_appointment_id;
  perform set_config('ronda.undo_step', '', true);

  perform private.write_audit(p_institution_id, 'appointment_step_undone', 'patient', v_appointment.patient_id,
    jsonb_build_object('appointment_id', p_appointment_id,
                       'professional', private.professional_name(v_appointment.professional_id),
                       'starts_at', v_appointment.starts_at,
                       'from', private.appointment_status_name(v_appointment.status),
                       'to', private.appointment_status_name(v_to),
                       'reason', v_reason));
  return true;
end;
$$;

revoke all on function public.advance_appointment(uuid, uuid, text, text) from public, anon;
revoke all on function public.undo_appointment_step(uuid, uuid, text) from public, anon;
grant execute on function public.advance_appointment(uuid, uuid, text, text) to authenticated;
grant execute on function public.undo_appointment_step(uuid, uuid, text) to authenticated;
