-- Semana 40 — Controles de enfermería (flujo 16, ADR 0028). Reglas 1, 2, 3, 5, 7, 10 y 11 de CLAUDE.md.
--   · Un control ES una evolución: firmar crea una clinical_note firmada de Enfermería (con huella) y, junto, la fila de
--     nursing_control con los signos vitales para marcar los fuera de rango. No se modifica: se corrige por adenda.
--   · Lo registra Enfermería, con su ficha de profesional (disciplina Enfermería), solo de pacientes internados.
--     Con otro paciente se rechaza y queda como acceso denegado.
--   · Los rangos que disparan el aviso son configuración de cada institución (vital_sign_range), los cambia Dirección.

-- ---------------------------------------------------------------------------
-- Rangos de alerta (regla 11)
-- ---------------------------------------------------------------------------
create table public.vital_sign_range (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  sign text not null check (sign in ('systolic', 'diastolic', 'temperature', 'heart_rate', 'spo2')),
  min_value numeric(5, 1),
  max_value numeric(5, 1),
  updated_at timestamptz,
  updated_by uuid references auth.users (id),
  unique (institution_id, id),
  unique (institution_id, sign),
  check (min_value is null or max_value is null or min_value < max_value)
);

comment on table public.vital_sign_range is 'Rangos de cada signo vital fuera de los cuales un control se marca y se avisa (flujo 16). Configuración de la institución.';

create trigger reject_delete before delete on public.vital_sign_range for each row execute function private.reject_delete();
create trigger prevent_institution_change before update on public.vital_sign_range for each row execute function private.prevent_institution_change();

create function private.insert_default_vital_sign_ranges(p_institution_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.vital_sign_range (institution_id, sign, min_value, max_value) values
    (p_institution_id, 'systolic', 90, 160),
    (p_institution_id, 'diastolic', 50, 100),
    (p_institution_id, 'temperature', 35.5, 37.9),
    (p_institution_id, 'heart_rate', 50, 110),
    (p_institution_id, 'spo2', 92, null)
  on conflict (institution_id, sign) do nothing;
$$;

create function private.create_default_vital_sign_ranges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.insert_default_vital_sign_ranges(new.id);
  return new;
end;
$$;

create trigger create_default_vital_sign_ranges after insert on public.institution
  for each row execute function private.create_default_vital_sign_ranges();

select private.insert_default_vital_sign_ranges(id) from public.institution;

-- ---------------------------------------------------------------------------
-- nursing_control — los signos vitales de un control firmado
-- ---------------------------------------------------------------------------
create table public.nursing_control (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  patient_id uuid not null,
  admission_id uuid not null,
  clinical_note_id uuid not null unique,
  taken_at timestamptz not null,
  systolic integer check (systolic between 40 and 300),
  diastolic integer check (diastolic between 20 and 200),
  temperature numeric(4, 1) check (temperature between 30 and 45),
  heart_rate integer check (heart_rate between 20 and 250),
  spo2 integer check (spo2 between 50 and 100),
  -- Signos fuera de rango al firmar, con los rangos de ese momento.
  out_of_range text[] not null default '{}',
  recorded_by uuid not null references public.user_profile (id),
  created_at timestamptz not null default clock_timestamp(),
  unique (institution_id, id),
  check ((systolic is null) = (diastolic is null)),
  foreign key (institution_id, patient_id) references public.patient (institution_id, id),
  foreign key (institution_id, admission_id) references public.admission (institution_id, id),
  foreign key (institution_id, clinical_note_id, patient_id) references public.clinical_note (institution_id, id, patient_id)
);

comment on table public.nursing_control is 'Signos vitales de un control de enfermería. El control es la evolución firmada (clinical_note_id); esta fila no cambia.';

create index nursing_control_patient_idx on public.nursing_control (institution_id, patient_id, taken_at desc);
create trigger reject_change before update or delete on public.nursing_control for each row execute function private.reject_change();

insert into public.audit_action (code, name) values
  ('nursing_control_signed', 'Firmó un control de enfermería'),
  ('vital_sign_alert',       'Un control de enfermería tuvo valores fuera de rango'),
  ('vital_sign_range_changed', 'Cambió los rangos de alerta de los signos vitales');

-- Enfermería firma adendas a sus propios controles (flujo 16), como un profesional a sus evoluciones.
create or replace function private.written_by_me(p_institution_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id is not null
     and p_user_id = auth.uid()
     and private.has_role(p_institution_id, array['professional', 'nursing']);
$$;

-- ---------------------------------------------------------------------------
-- Firmar un control (regla 10: evolución + signos vitales en una operación)
-- ---------------------------------------------------------------------------
create function private.vital_label(p_sign text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_sign when 'systolic' then 'TA máxima' when 'diastolic' then 'TA mínima' when 'temperature' then 'Temperatura'
                     when 'heart_rate' then 'Frecuencia cardíaca' when 'spo2' then 'Saturación' end;
$$;

revoke all on function private.vital_label(text) from public;

create function public.record_nursing_control(
  p_institution_id uuid,
  p_patient_id uuid,
  p_systolic integer default null,
  p_diastolic integer default null,
  p_temperature numeric default null,
  p_heart_rate integer default null,
  p_spo2 integer default null,
  p_note text default null,
  p_taken_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_professional public.professional%rowtype;
  v_discipline text;
  v_admission uuid;
  v_at timestamptz := coalesce(p_taken_at, clock_timestamp());
  v_now timestamptz := clock_timestamp();
  v_date date;
  v_note_id uuid := gen_random_uuid();
  v_control_id uuid;
  v_out text[] := '{}';
  v_vitals text[] := '{}';
  v_body text;
  v_name text;
  r record;
begin
  if auth.uid() is null then
    return null;
  end if;
  if not private.has_role(p_institution_id, array['nursing']) or not private.is_nursing_inpatient(p_institution_id, p_patient_id) then
    perform private.deny_professional_management(p_institution_id, 'nursing_control',
      'Intentó registrar un control de enfermería sin ser Enfermería o de un paciente que no está internado');
    return null;
  end if;
  perform private.require_medication_module(p_institution_id);
  v_admission := private.open_admission(p_institution_id, p_patient_id);

  select pr.* into v_professional from public.professional pr
  join public.discipline d on d.id = pr.discipline_id
  where pr.institution_id = p_institution_id and pr.user_id = auth.uid() and pr.deleted_at is null
  order by (d.code = 'nursing') desc limit 1;
  if v_professional.id is null then
    raise exception 'Tu usuario no tiene ficha de profesional: pedile a Dirección que la cargue para poder firmar controles.';
  end if;
  select name into v_discipline from public.discipline where id = v_professional.discipline_id;
  v_name := v_professional.first_name || ' ' || v_professional.last_name;

  if (p_systolic is null) <> (p_diastolic is null) then
    raise exception 'Cargá la tensión arterial completa, por ejemplo 120/80.';
  end if;
  if p_systolic is not null and p_systolic <= p_diastolic then
    raise exception 'La tensión máxima tiene que ser mayor que la mínima.';
  end if;
  if p_systolic is null and p_temperature is null and p_heart_rate is null and p_spo2 is null and length(trim(coalesce(p_note, ''))) = 0 then
    raise exception 'Cargá al menos un signo vital o la nota.';
  end if;
  if v_at > v_now + interval '1 minute' then
    raise exception 'La hora del control no puede ser futura.';
  end if;
  if v_at < v_now - interval '12 hours' then
    raise exception 'La hora del control tiene que ser de las últimas 12 horas.';
  end if;
  v_date := (v_at at time zone 'America/Argentina/Mendoza')::date;

  -- Fuera de rango, con los rangos de la institución.
  for r in
    select s.sign, s.min_value, s.max_value, v.value
    from public.vital_sign_range s
    join (values ('systolic', p_systolic::numeric), ('diastolic', p_diastolic::numeric), ('temperature', p_temperature),
                 ('heart_rate', p_heart_rate::numeric), ('spo2', p_spo2::numeric)) v(sign, value) on v.sign = s.sign
    where s.institution_id = p_institution_id and v.value is not null
  loop
    if (r.min_value is not null and r.value < r.min_value) or (r.max_value is not null and r.value > r.max_value) then
      v_out := array_append(v_out, r.sign);
    end if;
  end loop;

  -- El texto de la evolución incluye los signos vitales: la huella los cubre.
  if p_systolic is not null then v_vitals := array_append(v_vitals, 'TA ' || p_systolic || '/' || p_diastolic); end if;
  if p_temperature is not null then v_vitals := array_append(v_vitals, 'Temperatura ' || replace(round(p_temperature, 1)::text, '.', ',') || ' °C'); end if;
  if p_heart_rate is not null then v_vitals := array_append(v_vitals, 'FC ' || p_heart_rate); end if;
  if p_spo2 is not null then v_vitals := array_append(v_vitals, 'Saturación ' || p_spo2 || ' %'); end if;
  v_body := 'Control de enfermería · ' || to_char(v_at at time zone 'America/Argentina/Mendoza', 'HH24:MI')
            || case when cardinality(v_vitals) > 0 then E'\n' || array_to_string(v_vitals, ' · ') else '' end
            || case when cardinality(v_out) > 0
                    then E'\nFuera de rango: ' || (select string_agg(private.vital_label(s), ', ') from unnest(v_out) s) else '' end
            || case when length(trim(coalesce(p_note, ''))) > 0 then E'\n\n' || trim(p_note) else '' end;

  insert into public.clinical_note (id, institution_id, patient_id, professional_id, session_date, body,
    signed_at, signed_by, signed_professional_name, signed_discipline_name, signed_license_kind, signed_license_province,
    signed_license_number, content_hash)
  values (v_note_id, p_institution_id, p_patient_id, v_professional.id, v_date, v_body,
    v_now, auth.uid(), v_name, coalesce(v_discipline, 'Enfermería'), v_professional.license_kind, v_professional.license_province,
    v_professional.license_number, private.clinical_note_hash(v_note_id, p_patient_id, v_professional.id, v_date, v_now, v_body));

  insert into public.nursing_control (institution_id, patient_id, admission_id, clinical_note_id, taken_at, systolic, diastolic,
                                      temperature, heart_rate, spo2, out_of_range, recorded_by)
  values (p_institution_id, p_patient_id, v_admission, v_note_id, v_at, p_systolic, p_diastolic, round(p_temperature, 1),
          p_heart_rate, p_spo2, v_out, auth.uid())
  returning id into v_control_id;

  perform private.write_audit(p_institution_id, 'nursing_control_signed', 'patient', p_patient_id,
    jsonb_build_object('control_id', v_control_id, 'clinical_note_id', v_note_id, 'out_of_range', to_jsonb(v_out)));
  if cardinality(v_out) > 0 then
    perform private.write_audit(p_institution_id, 'vital_sign_alert', 'patient', p_patient_id,
      jsonb_build_object('control_id', v_control_id, 'out_of_range', to_jsonb(v_out)));
  end if;
  return jsonb_build_object('id', v_control_id, 'noteId', v_note_id, 'outOfRange', to_jsonb(v_out));
end;
$$;

-- ---------------------------------------------------------------------------
-- Rangos: los cambia Dirección.
-- ---------------------------------------------------------------------------
create function public.save_vital_sign_range(p_institution_id uuid, p_sign text, p_min numeric default null, p_max numeric default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.vital_sign_range%rowtype;
begin
  if auth.uid() is null or not private.require_director(p_institution_id, 'Intentó cambiar los rangos de alerta de los signos vitales') then
    return false;
  end if;
  select * into v_old from public.vital_sign_range where institution_id = p_institution_id and sign = p_sign for update;
  if v_old.id is null then
    raise exception 'Ese signo vital no existe.';
  end if;
  if p_min is null and p_max is null then
    raise exception 'Cargá al menos un límite.';
  end if;
  if p_min is not null and p_max is not null and p_min >= p_max then
    raise exception 'El mínimo tiene que ser menor que el máximo.';
  end if;
  update public.vital_sign_range set min_value = p_min, max_value = p_max, updated_at = now(), updated_by = auth.uid() where id = v_old.id;
  perform private.write_audit(p_institution_id, 'vital_sign_range_changed', 'vital_sign_range', v_old.id,
    jsonb_build_object('sign', p_sign, 'before', jsonb_build_object('min', v_old.min_value, 'max', v_old.max_value),
                       'after', jsonb_build_object('min', p_min, 'max', p_max)));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Lectura
-- ---------------------------------------------------------------------------
create function private.nursing_control_json(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', c.id, 'patientId', c.patient_id, 'clinicalNoteId', c.clinical_note_id, 'takenAt', c.taken_at,
    'systolic', c.systolic, 'diastolic', c.diastolic, 'temperature', c.temperature, 'heartRate', c.heart_rate, 'spo2', c.spo2,
    'outOfRange', to_jsonb(c.out_of_range), 'recordedBy', n.signed_professional_name,
    'note', nullif(split_part(n.body, E'\n\n', 2), ''),
    'addenda', (select count(*) from public.clinical_note_addendum a where a.clinical_note_id = n.id and a.signed_at is not null))
  from public.nursing_control c join public.clinical_note n on n.id = c.clinical_note_id
  where c.id = p_id;
$$;

revoke all on function private.nursing_control_json(uuid) from public;

-- Controles de un paciente para la ficha.
create function public.patient_nursing_controls(p_institution_id uuid, p_patient_id uuid, p_days integer default 7)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when auth.uid() is null or not private.can_read_clinical_notes(p_institution_id, p_patient_id) then null else
    jsonb_build_object(
      'canRecord', private.has_role(p_institution_id, array['nursing']) and private.is_nursing_inpatient(p_institution_id, p_patient_id),
      'controls', coalesce((
        select jsonb_agg(private.nursing_control_json(c.id) order by c.taken_at desc)
        from public.nursing_control c
        where c.institution_id = p_institution_id and c.patient_id = p_patient_id
          and c.taken_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 90)))), '[]'::jsonb))
  end;
$$;

-- Internados con su último control y los fuera de rango de las últimas 24 horas (la guardia).
create function public.nursing_overview(p_institution_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when auth.uid() is null or not (private.has_role(p_institution_id, array['director', 'coordinator', 'nursing', 'professional'])) then null else
    jsonb_build_object(
      'canRecord', private.has_role(p_institution_id, array['nursing']),
      'patients', coalesce((
        select jsonb_agg(jsonb_build_object(
          'patientId', p.id, 'patientName', coalesce(p.chosen_name, p.first_name) || ' ' || p.last_name,
          'bed', (select r.name || ' · ' || b.name from public.bed_occupancy bo join public.bed b on b.id = bo.bed_id join public.room r on r.id = b.room_id
                  where bo.admission_id = a.id and bo.ended_at is null),
          'last', (select private.nursing_control_json(c.id) from public.nursing_control c
                   where c.admission_id = a.id order by c.taken_at desc limit 1),
          'alerts', coalesce((select jsonb_agg(private.nursing_control_json(c.id) order by c.taken_at desc) from public.nursing_control c
                              where c.admission_id = a.id and cardinality(c.out_of_range) > 0 and c.taken_at >= now() - interval '24 hours'), '[]'::jsonb))
          order by p.last_name, p.first_name)
        from public.admission a join public.patient p on p.id = a.patient_id
        where a.institution_id = p_institution_id and a.discharged_at is null
          and private.can_read_clinical_notes(p_institution_id, p.id)), '[]'::jsonb))
  end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.record_nursing_control(uuid, uuid, integer, integer, numeric, integer, integer, text, timestamptz)',
    'public.save_vital_sign_range(uuid, text, numeric, numeric)',
    'public.patient_nursing_controls(uuid, uuid, integer)',
    'public.nursing_overview(uuid)']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS: la aplicación solo lee.
-- ---------------------------------------------------------------------------
revoke all on public.vital_sign_range, public.nursing_control from anon, authenticated;
grant select on public.vital_sign_range, public.nursing_control to authenticated;
alter table public.vital_sign_range enable row level security;
alter table public.nursing_control enable row level security;

create policy vital_sign_range_select_members on public.vital_sign_range for select to authenticated using (private.is_member(institution_id));
create policy nursing_control_select on public.nursing_control for select to authenticated
  using (private.can_read_clinical_notes(institution_id, patient_id));
