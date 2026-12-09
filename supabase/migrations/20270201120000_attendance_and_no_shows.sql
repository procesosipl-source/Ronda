-- Semana 15 — Asistencia y ausentes.
-- Flujos 05 y 06. Decisiones del 09/12/2026 (ADR 0013):
--   · Al cerrar el día, los turnos que nadie marcó pasan solos a Ausente, a nombre del sistema.
--     La hora de cierre es de cada institución (23:00 al empezar).
--   · "Corregir: sí vino": un ausente pasa a Atendido, con motivo y auditado, hasta N días después.
--     N es de cada institución (7 al empezar).
--   · El ausente sin aviso descuenta de la autorización: llega con Autorizaciones, como ajuste de cada obra social.

-- ---------------------------------------------------------------------------
-- Configuración de la institución
-- ---------------------------------------------------------------------------
alter table public.institution_setting
  add column day_close_time time not null default '23:00',
  add column no_show_correction_days integer not null default 7 check (no_show_correction_days between 1 and 60);

comment on column public.institution_setting.day_close_time is 'Hora (de Mendoza) en que se cierra el día: los turnos que nadie marcó pasan a Ausente.';
comment on column public.institution_setting.no_show_correction_days is 'Cuántos días después del turno se puede corregir un ausente ("sí vino").';

-- ---------------------------------------------------------------------------
-- Turno: quién marcó el ausente y su corrección
-- ---------------------------------------------------------------------------
alter table public.appointment
  add column no_show_by_system boolean not null default false,
  add column no_show_corrected_at timestamptz,
  add column no_show_corrected_by uuid references auth.users (id),
  add column no_show_correction_reason text,
  add constraint appointment_no_show_correction_complete check (
    (no_show_corrected_at is null) = (no_show_correction_reason is null)
  );

comment on column public.appointment.no_show_by_system is 'El ausente lo marcó el sistema al cerrar el día, no una persona.';
comment on column public.appointment.no_show_corrected_at is 'Cuándo se corrigió el ausente: el paciente sí vino y el turno pasó a Atendido.';

-- Los saltos de estado. Se suma la corrección de un ausente, que solo la hace correct_no_show
-- prendiendo la marca local ronda.correct_no_show.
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
  if old.no_show_corrected_at is not null
     and (new.no_show_corrected_at, new.no_show_corrected_by, new.no_show_correction_reason)
         is distinct from (old.no_show_corrected_at, old.no_show_corrected_by, old.no_show_correction_reason) then
    raise exception 'La corrección de un ausente no se modifica' using errcode = 'insufficient_privilege';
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
    if not v_allowed and coalesce(current_setting('ronda.correct_no_show', true), '') = 'on' then
      v_allowed := (old.status, new.status) = ('no_show', 'attended');
    end if;
    if not v_allowed then
      raise exception 'Un turno % no puede pasar a %.', lower(v_labels ->> old.status), lower(v_labels ->> new.status)
        using errcode = 'check_violation';
    end if;
    -- Si se deshace el ausente, deja de ser "del sistema".
    if old.status = 'no_show' and new.status in ('scheduled', 'confirmed') then
      new.no_show_by_system := false;
    end if;
  end if;

  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  return new;
end;
$$;

insert into public.audit_action (code, name) values
  ('no_show_corrected', 'Corrigió un ausente: el paciente sí vino');

-- ---------------------------------------------------------------------------
-- Cerrar el día (flujo 06, "Ausente automático"). La corre la base sola, cada 15 minutos:
-- marca Ausente los turnos Programados o Confirmados que ya terminaron, si su día ya pasó
-- o si hoy ya es la hora de cierre de su institución. Devuelve cuántos marcó.
-- La aplicación no la puede llamar.
-- ---------------------------------------------------------------------------
create function private.close_day(p_now timestamptz default clock_timestamp())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appointment record;
  v_count integer := 0;
  v_local_now timestamp := p_now at time zone 'America/Argentina/Mendoza';
begin
  for v_appointment in
    select a.id, a.institution_id, a.patient_id, a.professional_id, a.starts_at, a.status
    from public.appointment a
    join public.institution_setting s on s.institution_id = a.institution_id
    where a.status in ('scheduled', 'confirmed')
      and a.ends_at <= p_now
      and (
        (a.starts_at at time zone 'America/Argentina/Mendoza')::date < v_local_now::date
        or v_local_now::time >= s.day_close_time
      )
    order by a.starts_at
    for update of a skip locked
  loop
    update public.appointment
       set status = 'no_show', no_show_at = p_now, no_show_by_system = true
     where id = v_appointment.id;

    perform private.write_audit(v_appointment.institution_id, 'appointment_status_changed', 'patient', v_appointment.patient_id,
      jsonb_build_object('appointment_id', v_appointment.id,
                         'professional', private.professional_name(v_appointment.professional_id),
                         'starts_at', v_appointment.starts_at,
                         'from', private.appointment_status_name(v_appointment.status),
                         'to', private.appointment_status_name('no_show'),
                         'automatic', true));
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function private.close_day(timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- "Corregir: sí vino" (decidido el 09/12/2026). El ausente pasa a Atendido, con motivo.
-- La hacen quien maneja la agenda y el profesional del turno, hasta los días que fije la institución.
-- ---------------------------------------------------------------------------
create function public.correct_no_show(p_institution_id uuid, p_appointment_id uuid, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appointment public.appointment%rowtype;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_days integer;
  v_now timestamptz := clock_timestamp();
begin
  select * into v_appointment from public.appointment
  where institution_id = p_institution_id and id = p_appointment_id
  for update;

  if auth.uid() is null or v_appointment.id is null or not private.can_book(p_institution_id, v_appointment.professional_id) then
    if auth.uid() is not null and exists (select 1 from public.institution where id = p_institution_id) then
      perform private.write_audit(p_institution_id, 'access_denied', 'appointment', p_appointment_id,
        jsonb_build_object('reason', 'Intentó corregir un ausente sin permiso'));
    end if;
    return false;
  end if;

  if v_appointment.status <> 'no_show' then
    raise exception 'Solo se corrige un turno ausente.';
  end if;
  if v_reason is null then
    raise exception 'Escribí por qué se corrige.';
  end if;
  select no_show_correction_days into v_days from public.institution_setting where institution_id = p_institution_id;
  if private.local_today() - (v_appointment.starts_at at time zone 'America/Argentina/Mendoza')::date > v_days then
    raise exception 'Pasaron más de % días desde el turno: ya no se puede corregir.', v_days;
  end if;

  perform set_config('ronda.correct_no_show', 'on', true);
  update public.appointment
     set status = 'attended',
         no_show_corrected_at = v_now,
         no_show_corrected_by = auth.uid(),
         no_show_correction_reason = v_reason
   where id = p_appointment_id;
  perform set_config('ronda.correct_no_show', '', true);

  perform private.write_audit(p_institution_id, 'no_show_corrected', 'patient', v_appointment.patient_id,
    jsonb_build_object('appointment_id', p_appointment_id,
                       'professional', private.professional_name(v_appointment.professional_id),
                       'starts_at', v_appointment.starts_at,
                       'by_system', v_appointment.no_show_by_system,
                       'reason', v_reason));
  return true;
end;
$$;

revoke all on function public.correct_no_show(uuid, uuid, text) from public, anon;
grant execute on function public.correct_no_show(uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Cambiar la hora de cierre y el plazo para corregir: solo Dirección, y queda en la auditoría.
-- ---------------------------------------------------------------------------
create function public.set_attendance_settings(p_institution_id uuid, p_day_close_time time, p_correction_days integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before public.institution_setting%rowtype;
begin
  if auth.uid() is null or not private.has_role(p_institution_id, array['director']) then
    if auth.uid() is not null and exists (select 1 from public.institution where id = p_institution_id) then
      perform private.write_audit(p_institution_id, 'access_denied', 'institution_setting', null,
        jsonb_build_object('reason', 'Intentó cambiar el cierre del día sin permiso'));
    end if;
    return false;
  end if;
  if p_day_close_time is null then
    raise exception 'Elegí la hora de cierre del día.';
  end if;
  if p_correction_days is null or p_correction_days not between 1 and 60 then
    raise exception 'El plazo para corregir un ausente tiene que estar entre 1 y 60 días.';
  end if;

  select * into v_before from public.institution_setting where institution_id = p_institution_id for update;
  if v_before.day_close_time = p_day_close_time and v_before.no_show_correction_days = p_correction_days then
    raise exception 'No hay nada que cambiar.';
  end if;

  update public.institution_setting
     set day_close_time = p_day_close_time, no_show_correction_days = p_correction_days
   where institution_id = p_institution_id;

  perform private.write_audit(p_institution_id, 'institution_setting_changed', 'institution_setting', null,
    jsonb_build_object('setting', 'Cierre del día y corrección de ausentes',
                       'before', jsonb_build_object('day_close_time', to_char(v_before.day_close_time, 'HH24:MI'),
                                                    'correction_days', v_before.no_show_correction_days),
                       'after', jsonb_build_object('day_close_time', to_char(p_day_close_time, 'HH24:MI'),
                                                   'correction_days', p_correction_days)));
  return true;
end;
$$;

revoke all on function public.set_attendance_settings(uuid, time, integer) from public, anon;
grant execute on function public.set_attendance_settings(uuid, time, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- El reloj: pg_cron, incluido en Supabase. Cada 15 minutos; cada institución cierra a su hora.
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule('ronda-close-day', '*/15 * * * *', 'select private.close_day()');
