-- Semana 16 — Evolución en borrador y firma.
-- Flujo 08 y regla 5 de CLAUDE.md. Decisiones del 09/12/2026 (ADR 0014):
--   · Escribe y firma el profesional del equipo tratante vigente, solo la propia.
--   · Una evolución firmada no se modifica ni se borra: lo impide un trigger. Las correcciones (adendas) llegan en la semana 17.
--   · El borrador lo ve y lo edita solo su autor; queda hasta que lo firme o lo descarte (se marca, no se borra).
--   · La firmada la leen el equipo tratante, Dirección y Coordinación. Administración y Recepción, nunca.
--   · Se puede escribir sin turno ("Registro sin turno"), con la fecha de hoy.

-- ---------------------------------------------------------------------------
-- clinical_note
-- ---------------------------------------------------------------------------
create table public.clinical_note (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  patient_id uuid not null,
  professional_id uuid not null,
  appointment_id uuid,
  session_date date not null,
  body text not null,
  -- De dónde salió el texto. 'ai_draft' llega con la etapa 8.4 (la IA propone, el profesional firma).
  origin text not null default 'manual' check (origin in ('manual', 'ai_draft')),
  -- Firma: se completan juntos y no cambian más. Copia del profesional en el momento de firmar.
  signed_at timestamptz,
  signed_by uuid references auth.users (id),
  signed_professional_name text,
  signed_discipline_name text,
  signed_license_kind text,
  signed_license_province text,
  signed_license_number text,
  content_hash text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz,
  updated_by uuid references auth.users (id),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id),
  unique (institution_id, id),
  foreign key (institution_id, patient_id) references public.patient (institution_id, id),
  foreign key (institution_id, professional_id) references public.professional (institution_id, id),
  foreign key (institution_id, appointment_id) references public.appointment (institution_id, id),
  check (length(trim(body)) > 0),
  check ((signed_at is null) = (signed_by is null)
     and (signed_at is null) = (content_hash is null)
     and (signed_at is null) = (signed_professional_name is null)),
  -- Una firmada no se descarta.
  check (signed_at is null or deleted_at is null)
);

comment on table public.clinical_note is 'Evoluciones. Borrador (solo su autor) o firmada (no se modifica ni se borra nunca). Se escriben con funciones del servidor.';
comment on column public.clinical_note.content_hash is 'Huella SHA-256 del texto firmado y sus datos: prueba que no cambió desde la firma.';

create index clinical_note_patient_idx on public.clinical_note (institution_id, patient_id, session_date desc);
create index clinical_note_author_idx on public.clinical_note (institution_id, created_by) where signed_at is null and deleted_at is null;

-- Un turno tiene a lo sumo una evolución activa de cada profesional.
create unique index clinical_note_one_per_appointment
  on public.clinical_note (institution_id, appointment_id, professional_id)
  where appointment_id is not null and deleted_at is null;

create trigger set_audit_columns
  before insert or update on public.clinical_note
  for each row execute function private.set_audit_columns();

create trigger reject_delete
  before delete on public.clinical_note
  for each row execute function private.reject_delete();

-- La regla 5: una firmada no se toca, aunque lo intente la base misma. Un descartado tampoco.
-- Del borrador cambian solo el texto, el origen, la firma (una vez) y el descarte.
create function private.guard_clinical_note()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.signed_at is not null then
    raise exception 'Una evolución firmada no se modifica. Las correcciones se agregan como adenda.'
      using errcode = 'insufficient_privilege';
  end if;
  if old.deleted_at is not null then
    raise exception 'Un borrador descartado no se modifica.' using errcode = 'insufficient_privilege';
  end if;
  if (new.institution_id, new.patient_id, new.professional_id, new.appointment_id, new.session_date)
     is distinct from (old.institution_id, old.patient_id, old.professional_id, old.appointment_id, old.session_date) then
    raise exception 'El paciente, el profesional, el turno y la fecha de una evolución no se cambian.'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger guard_clinical_note
  before update on public.clinical_note
  for each row execute function private.guard_clinical_note();

-- La huella: SHA-256 de los datos que no pueden cambiar después de la firma.
create function private.clinical_note_hash(p_id uuid, p_patient_id uuid, p_professional_id uuid, p_session_date date, p_signed_at timestamptz, p_body text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest(convert_to(
    concat_ws('|', p_id::text, p_patient_id::text, p_professional_id::text, p_session_date::text,
              to_char(p_signed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), p_body),
    'UTF8'), 'sha256'), 'hex');
$$;

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------
-- Lee las evoluciones firmadas: Dirección, Coordinación (decidido el 09/12/2026) y el equipo tratante vigente.
create function private.can_read_clinical_notes(p_institution_id uuid, p_patient_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_institution_id, array['director', 'coordinator'])
      or private.is_on_care_team(p_institution_id, p_patient_id);
$$;

revoke all on function private.can_read_clinical_notes(uuid, uuid) from public;
grant execute on function private.can_read_clinical_notes(uuid, uuid) to authenticated;

-- La ficha de profesional de quien está conectado, si integra hoy el equipo tratante del paciente.
create function private.my_care_team_professional(p_institution_id uuid, p_patient_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select pr.id
  from public.professional pr
  join public.care_team_member c on c.institution_id = pr.institution_id and c.professional_id = pr.id
  where pr.institution_id = p_institution_id
    and pr.user_id = auth.uid()
    and pr.deleted_at is null
    and c.patient_id = p_patient_id
    and c.valid_to is null
    and private.has_role(p_institution_id, array['professional'])
  limit 1;
$$;

revoke all on function private.my_care_team_professional(uuid, uuid) from public;

insert into public.audit_action (code, name) values
  ('clinical_note_signed',          'Firmó una evolución'),
  ('clinical_note_draft_discarded', 'Descartó un borrador de evolución');

-- ---------------------------------------------------------------------------
-- Guardar un borrador: nuevo (sin p_note_id) o uno propio que ya existe.
-- Devuelve el id de la evolución, o null si la persona no tiene permiso (queda como acceso denegado).
-- ---------------------------------------------------------------------------
create function public.save_clinical_note_draft(
  p_institution_id uuid,
  p_patient_id uuid,
  p_body text,
  p_note_id uuid default null,
  p_appointment_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_professional_id uuid := private.my_care_team_professional(p_institution_id, p_patient_id);
  v_body text := trim(coalesce(p_body, ''));
  v_note public.clinical_note%rowtype;
  v_appointment public.appointment%rowtype;
  v_session_date date := private.local_today();
begin
  if auth.uid() is null or v_professional_id is null then
    perform private.deny_professional_management(p_institution_id, 'clinical_note',
      'Intentó escribir una evolución sin integrar el equipo tratante');
    return null;
  end if;
  if v_body = '' then
    raise exception 'Escribí la evolución antes de guardar.';
  end if;

  if p_note_id is not null then
    select * into v_note from public.clinical_note
    where institution_id = p_institution_id and id = p_note_id and patient_id = p_patient_id
    for update;
    if v_note.id is null or v_note.created_by is distinct from auth.uid() then
      perform private.deny_professional_management(p_institution_id, 'clinical_note',
        'Intentó editar una evolución de otra persona');
      return null;
    end if;
    if v_note.signed_at is not null then
      raise exception 'Esta evolución ya está firmada: no se modifica. Las correcciones se agregan como adenda.';
    end if;
    if v_note.deleted_at is not null then
      raise exception 'Este borrador se descartó.';
    end if;
    update public.clinical_note set body = v_body where id = p_note_id;
    return p_note_id;
  end if;

  if p_appointment_id is not null then
    select * into v_appointment from public.appointment
    where institution_id = p_institution_id and id = p_appointment_id;
    if v_appointment.id is null or v_appointment.patient_id <> p_patient_id or v_appointment.professional_id <> v_professional_id then
      raise exception 'Ese turno no es tuyo con este paciente.';
    end if;
    if v_appointment.status not in ('in_progress', 'attended') then
      raise exception 'La evolución se escribe de un turno en consulta o atendido.';
    end if;
    if exists (select 1 from public.clinical_note
               where institution_id = p_institution_id and appointment_id = p_appointment_id
                 and professional_id = v_professional_id and deleted_at is null) then
      raise exception 'Ese turno ya tiene tu evolución. Seguí con esa.';
    end if;
    v_session_date := (v_appointment.starts_at at time zone 'America/Argentina/Mendoza')::date;
  end if;

  insert into public.clinical_note (institution_id, patient_id, professional_id, appointment_id, session_date, body)
  values (p_institution_id, p_patient_id, v_professional_id, p_appointment_id, v_session_date, v_body)
  returning id into v_note.id;
  return v_note.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Firmar (regla 10): guarda el texto final y firma en un solo paso. Solo el autor, si sigue en el equipo.
-- ---------------------------------------------------------------------------
create function public.sign_clinical_note(p_institution_id uuid, p_note_id uuid, p_body text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note public.clinical_note%rowtype;
  v_body text := trim(coalesce(p_body, ''));
  v_professional public.professional%rowtype;
  v_now timestamptz := clock_timestamp();
begin
  select * into v_note from public.clinical_note
  where institution_id = p_institution_id and id = p_note_id
  for update;

  if auth.uid() is null or v_note.id is null or v_note.created_by is distinct from auth.uid()
     or private.my_care_team_professional(p_institution_id, v_note.patient_id) is distinct from v_note.professional_id then
    return private.deny_professional_management(p_institution_id, 'clinical_note',
      'Intentó firmar una evolución sin ser su autor o sin integrar el equipo tratante');
  end if;
  if v_note.signed_at is not null then
    raise exception 'Esta evolución ya está firmada.';
  end if;
  if v_note.deleted_at is not null then
    raise exception 'Este borrador se descartó.';
  end if;
  if v_body = '' then
    raise exception 'Escribí la evolución antes de firmar.';
  end if;

  select * into v_professional from public.professional where id = v_note.professional_id;

  update public.clinical_note
     set body = v_body,
         signed_at = v_now,
         signed_by = auth.uid(),
         signed_professional_name = v_professional.first_name || ' ' || v_professional.last_name,
         signed_discipline_name = (select name from public.discipline where id = v_professional.discipline_id),
         signed_license_kind = v_professional.license_kind,
         signed_license_province = v_professional.license_province,
         signed_license_number = v_professional.license_number,
         content_hash = private.clinical_note_hash(v_note.id, v_note.patient_id, v_note.professional_id, v_note.session_date, v_now, v_body)
   where id = p_note_id;

  perform private.write_audit(p_institution_id, 'clinical_note_signed', 'patient', v_note.patient_id,
    jsonb_build_object('clinical_note_id', p_note_id,
                       'professional', v_professional.first_name || ' ' || v_professional.last_name,
                       'session_date', v_note.session_date,
                       'appointment_id', v_note.appointment_id));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Descartar un borrador propio: se marca, no se borra (regla 6).
-- ---------------------------------------------------------------------------
create function public.discard_clinical_note_draft(p_institution_id uuid, p_note_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note public.clinical_note%rowtype;
begin
  select * into v_note from public.clinical_note
  where institution_id = p_institution_id and id = p_note_id
  for update;
  if auth.uid() is null or v_note.id is null or v_note.created_by is distinct from auth.uid() then
    return private.deny_professional_management(p_institution_id, 'clinical_note',
      'Intentó descartar una evolución de otra persona');
  end if;
  if v_note.signed_at is not null then
    raise exception 'Una evolución firmada no se descarta.';
  end if;
  if v_note.deleted_at is not null then
    raise exception 'Este borrador ya se descartó.';
  end if;

  update public.clinical_note set deleted_at = clock_timestamp() where id = p_note_id;

  perform private.write_audit(p_institution_id, 'clinical_note_draft_discarded', 'patient', v_note.patient_id,
    jsonb_build_object('clinical_note_id', p_note_id, 'session_date', v_note.session_date));
  return true;
end;
$$;

revoke all on function public.save_clinical_note_draft(uuid, uuid, text, uuid, uuid) from public, anon;
revoke all on function public.sign_clinical_note(uuid, uuid, text) from public, anon;
revoke all on function public.discard_clinical_note_draft(uuid, uuid) from public, anon;
grant execute on function public.save_clinical_note_draft(uuid, uuid, text, uuid, uuid) to authenticated;
grant execute on function public.sign_clinical_note(uuid, uuid, text) to authenticated;
grant execute on function public.discard_clinical_note_draft(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS: la aplicación solo lee. Firmadas: quien puede leer la HC. Borradores: solo su autor.
-- ---------------------------------------------------------------------------
revoke all on public.clinical_note from anon, authenticated;
grant select on public.clinical_note to authenticated;

alter table public.clinical_note enable row level security;

create policy clinical_note_select on public.clinical_note
  for select to authenticated
  using (
    (signed_at is not null and private.can_read_clinical_notes(institution_id, patient_id))
    or (signed_at is null and deleted_at is null and created_by = auth.uid())
  );
