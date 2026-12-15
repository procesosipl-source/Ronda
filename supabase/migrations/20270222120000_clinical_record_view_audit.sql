-- Semana 18 — Historia clínica cronológica y auditoría de lectura.
-- Flujos 10 y 22; reglas 2, 3 y 7 de CLAUDE.md. Decisiones del 15/12/2026 (ADR 0016):
--   · "Vio la historia clínica" se registra al abrir el panel de la HC de un paciente.
--   · Si la misma persona la vuelve a abrir dentro de un rato (30 minutos por defecto, configurable
--     por institución) con el mismo acceso, no se registra de nuevo: la auditoría tiene que poder leerse.
--   · El registro lo pide la pantalla al abrir el panel. Quién puede leer lo sigue decidiendo RLS;
--     una lectura hecha por fuera de la pantalla no queda registrada (pendiente en el ADR 0016).
--   · Dirección filtra la auditoría por paciente y por persona.

-- ---------------------------------------------------------------------------
-- Configuración: cada cuánto se vuelve a registrar que alguien vio la misma HC
-- ---------------------------------------------------------------------------
alter table public.institution_setting
  add column record_view_audit_minutes integer not null default 30 check (record_view_audit_minutes between 1 and 1440);

comment on column public.institution_setting.record_view_audit_minutes is
  'Minutos durante los cuales volver a abrir la misma historia clínica no se registra otra vez en la auditoría.';

-- ---------------------------------------------------------------------------
-- Índices para filtrar la auditoría por paciente (registro afectado) y por persona
-- ---------------------------------------------------------------------------
create index audit_log_record_idx on public.audit_log (institution_id, record_id, occurred_at desc) where record_id is not null;
create index audit_log_user_idx on public.audit_log (institution_id, user_id, occurred_at desc);

insert into public.audit_action (code, name) values
  ('clinical_record_viewed', 'Vio la historia clínica');

-- ---------------------------------------------------------------------------
-- Registrar que alguien abrió la historia clínica de un paciente.
-- Devuelve true si la persona puede verla (y quedó registrado, o ya estaba dentro del rato),
-- false si no puede: en ese caso queda como acceso denegado.
--   access = 'full'      → equipo tratante, Dirección o Coordinación.
--   access = 'own_notes' → dejó el equipo tratante: solo ve las evoluciones que firmó.
-- ---------------------------------------------------------------------------
create function public.record_clinical_record_view(p_institution_id uuid, p_patient_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_access text;
  v_minutes integer;
begin
  if auth.uid() is null then
    return false;
  end if;
  if not exists (select 1 from public.patient where institution_id = p_institution_id and id = p_patient_id) then
    return false;
  end if;

  if private.can_read_clinical_notes(p_institution_id, p_patient_id) then
    v_access := 'full';
  elsif exists (select 1 from public.clinical_note n
                where n.institution_id = p_institution_id and n.patient_id = p_patient_id
                  and n.signed_at is not null and private.written_by_me(n.institution_id, n.signed_by)) then
    v_access := 'own_notes';
  else
    perform private.write_audit(p_institution_id, 'access_denied', 'patient', p_patient_id,
      jsonb_build_object('reason', 'Intentó ver la historia clínica sin permiso'));
    return false;
  end if;

  select record_view_audit_minutes into v_minutes from public.institution_setting where institution_id = p_institution_id;

  if exists (
    select 1
    from public.audit_log l
    join public.audit_action a on a.id = l.action_id and a.code = 'clinical_record_viewed'
    where l.institution_id = p_institution_id
      and l.record_id = p_patient_id
      and l.user_id = auth.uid()
      and l.details ->> 'access' = v_access
      and l.occurred_at > now() - make_interval(mins => coalesce(v_minutes, 30))
  ) then
    return true;
  end if;

  perform private.write_audit(p_institution_id, 'clinical_record_viewed', 'patient', p_patient_id,
    jsonb_build_object('access', v_access));
  return true;
end;
$$;

revoke all on function public.record_clinical_record_view(uuid, uuid) from public, anon;
grant execute on function public.record_clinical_record_view(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Personas que aparecen en la auditoría de la institución, para el filtro "Persona".
-- Incluye a quienes ya no son miembros. Corre con los permisos de quien llama:
-- RLS de audit_log hace que solo Dirección reciba algo.
-- ---------------------------------------------------------------------------
create function public.audit_people(p_institution_id uuid)
returns table (user_id uuid, user_name text)
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct on (l.user_id) l.user_id, l.user_name
  from public.audit_log l
  where l.institution_id = p_institution_id and l.user_id is not null
  order by l.user_id, l.occurred_at desc;
$$;

revoke all on function public.audit_people(uuid) from public, anon;
grant execute on function public.audit_people(uuid) to authenticated;
