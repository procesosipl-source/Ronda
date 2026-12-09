-- Semana 17 — Adendas y quién ve la historia clínica según el equipo tratante.
-- Flujo 08 y regla 5 de CLAUDE.md. Decisiones del 09/12/2026 (ADR 0015):
--   · La adenda tiene borrador y firma, como la evolución. El borrador lo ve solo su autor.
--   · Agrega adendas solo el autor de la evolución, aunque ya no integre el equipo tratante.
--   · Quien deja el equipo tratante sigue viendo solo las evoluciones que firmó (y sus adendas), no el resto de la HC.
--   · Abrir la ficha de un paciente sin permiso queda como acceso denegado en la auditoría.

-- ---------------------------------------------------------------------------
-- Quien firmó una evolución la sigue viendo, mientras sea profesional de la institución.
-- ---------------------------------------------------------------------------
create index clinical_note_signer_idx on public.clinical_note (institution_id, signed_by, patient_id) where signed_at is not null;

-- Para atar la adenda al mismo paciente de su evolución con una clave foránea.
alter table public.clinical_note add constraint clinical_note_institution_id_id_patient_key unique (institution_id, id, patient_id);

create function private.written_by_me(p_institution_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id is not null
     and p_user_id = auth.uid()
     and private.has_role(p_institution_id, array['professional']);
$$;

revoke all on function private.written_by_me(uuid, uuid) from public;
grant execute on function private.written_by_me(uuid, uuid) to authenticated;

-- El borrador, además, solo mientras su autor siga siendo profesional de la institución.
drop policy clinical_note_select on public.clinical_note;
create policy clinical_note_select on public.clinical_note
  for select to authenticated
  using (
    (signed_at is not null and (private.can_read_clinical_notes(institution_id, patient_id) or private.written_by_me(institution_id, signed_by)))
    or (signed_at is null and deleted_at is null and private.written_by_me(institution_id, created_by))
  );

-- ---------------------------------------------------------------------------
-- clinical_note_addendum
-- ---------------------------------------------------------------------------
create table public.clinical_note_addendum (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  clinical_note_id uuid not null,
  patient_id uuid not null,
  professional_id uuid not null,
  body text not null,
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
  foreign key (institution_id, clinical_note_id, patient_id) references public.clinical_note (institution_id, id, patient_id),
  foreign key (institution_id, professional_id) references public.professional (institution_id, id),
  check (length(trim(body)) > 0),
  check ((signed_at is null) = (signed_by is null)
     and (signed_at is null) = (content_hash is null)
     and (signed_at is null) = (signed_professional_name is null)),
  check (signed_at is null or deleted_at is null)
);

comment on table public.clinical_note_addendum is 'Adendas: correcciones o agregados a una evolución firmada, de su autor. Borrador (solo su autor) o firmada (no se modifica ni se borra).';
comment on column public.clinical_note_addendum.content_hash is 'Huella SHA-256 del texto de la adenda, atada a la huella de la evolución que corrige.';

create index clinical_note_addendum_note_idx on public.clinical_note_addendum (institution_id, clinical_note_id);
create index clinical_note_addendum_patient_idx on public.clinical_note_addendum (institution_id, patient_id);

-- Una evolución tiene a lo sumo un borrador de adenda a la vez.
create unique index clinical_note_addendum_one_draft
  on public.clinical_note_addendum (institution_id, clinical_note_id)
  where signed_at is null and deleted_at is null;

create trigger set_audit_columns
  before insert or update on public.clinical_note_addendum
  for each row execute function private.set_audit_columns();

create trigger reject_delete
  before delete on public.clinical_note_addendum
  for each row execute function private.reject_delete();

create function private.guard_clinical_note_addendum()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.signed_at is not null then
    raise exception 'Una adenda firmada no se modifica. Si hace falta otra corrección, agregá otra adenda.'
      using errcode = 'insufficient_privilege';
  end if;
  if old.deleted_at is not null then
    raise exception 'Un borrador descartado no se modifica.' using errcode = 'insufficient_privilege';
  end if;
  if (new.institution_id, new.clinical_note_id, new.patient_id, new.professional_id)
     is distinct from (old.institution_id, old.clinical_note_id, old.patient_id, old.professional_id) then
    raise exception 'La evolución, el paciente y el profesional de una adenda no se cambian.'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger guard_clinical_note_addendum
  before update on public.clinical_note_addendum
  for each row execute function private.guard_clinical_note_addendum();

-- La huella de la adenda incluye la huella de la evolución: queda atada a ese texto firmado.
create function private.clinical_note_addendum_hash(p_id uuid, p_note_id uuid, p_note_hash text, p_professional_id uuid, p_signed_at timestamptz, p_body text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest(convert_to(
    concat_ws('|', p_id::text, p_note_id::text, p_note_hash, p_professional_id::text,
              to_char(p_signed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), p_body),
    'UTF8'), 'sha256'), 'hex');
$$;

insert into public.audit_action (code, name) values
  ('clinical_note_addendum_signed',          'Firmó una adenda'),
  ('clinical_note_addendum_draft_discarded', 'Descartó un borrador de adenda');

-- ---------------------------------------------------------------------------
-- Guardar el borrador de una adenda: nuevo (sin p_addendum_id) o uno propio.
-- Solo el autor de la evolución firmada, aunque ya no integre el equipo tratante (decidido el 09/12/2026).
-- Devuelve el id, o null si no tiene permiso (queda como acceso denegado).
-- ---------------------------------------------------------------------------
create function public.save_clinical_note_addendum_draft(
  p_institution_id uuid,
  p_note_id uuid,
  p_body text,
  p_addendum_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note public.clinical_note%rowtype;
  v_addendum public.clinical_note_addendum%rowtype;
  v_body text := trim(coalesce(p_body, ''));
begin
  select * into v_note from public.clinical_note
  where institution_id = p_institution_id and id = p_note_id;

  if auth.uid() is null or v_note.id is null or not private.written_by_me(p_institution_id, v_note.signed_by) then
    perform private.deny_professional_management(p_institution_id, 'clinical_note_addendum',
      'Intentó agregar una adenda a una evolución que no firmó');
    return null;
  end if;
  if v_body = '' then
    raise exception 'Escribí la adenda antes de guardar.';
  end if;

  if p_addendum_id is not null then
    select * into v_addendum from public.clinical_note_addendum
    where institution_id = p_institution_id and id = p_addendum_id and clinical_note_id = p_note_id
    for update;
    if v_addendum.id is null or v_addendum.created_by is distinct from auth.uid() then
      perform private.deny_professional_management(p_institution_id, 'clinical_note_addendum',
        'Intentó editar una adenda de otra persona');
      return null;
    end if;
    if v_addendum.signed_at is not null then
      raise exception 'Esta adenda ya está firmada: no se modifica.';
    end if;
    if v_addendum.deleted_at is not null then
      raise exception 'Este borrador se descartó.';
    end if;
    update public.clinical_note_addendum set body = v_body where id = p_addendum_id;
    return p_addendum_id;
  end if;

  if exists (select 1 from public.clinical_note_addendum
             where institution_id = p_institution_id and clinical_note_id = p_note_id
               and signed_at is null and deleted_at is null) then
    raise exception 'Esta evolución ya tiene una adenda en borrador. Seguí con esa.';
  end if;

  insert into public.clinical_note_addendum (institution_id, clinical_note_id, patient_id, professional_id, body)
  values (p_institution_id, p_note_id, v_note.patient_id, v_note.professional_id, v_body)
  returning id into v_addendum.id;
  return v_addendum.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Firmar una adenda (regla 10): texto final y firma en un solo paso. Solo su autor.
-- ---------------------------------------------------------------------------
create function public.sign_clinical_note_addendum(p_institution_id uuid, p_addendum_id uuid, p_body text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_addendum public.clinical_note_addendum%rowtype;
  v_note public.clinical_note%rowtype;
  v_professional public.professional%rowtype;
  v_body text := trim(coalesce(p_body, ''));
  v_now timestamptz := clock_timestamp();
begin
  select * into v_addendum from public.clinical_note_addendum
  where institution_id = p_institution_id and id = p_addendum_id
  for update;
  select * into v_note from public.clinical_note
  where institution_id = p_institution_id and id = v_addendum.clinical_note_id;

  if auth.uid() is null or v_addendum.id is null or v_addendum.created_by is distinct from auth.uid()
     or not private.written_by_me(p_institution_id, v_note.signed_by) then
    return private.deny_professional_management(p_institution_id, 'clinical_note_addendum',
      'Intentó firmar una adenda sin ser su autor');
  end if;
  if v_addendum.signed_at is not null then
    raise exception 'Esta adenda ya está firmada.';
  end if;
  if v_addendum.deleted_at is not null then
    raise exception 'Este borrador se descartó.';
  end if;
  if v_body = '' then
    raise exception 'Escribí la adenda antes de firmar.';
  end if;

  select * into v_professional from public.professional where id = v_addendum.professional_id;

  update public.clinical_note_addendum
     set body = v_body,
         signed_at = v_now,
         signed_by = auth.uid(),
         signed_professional_name = v_professional.first_name || ' ' || v_professional.last_name,
         signed_discipline_name = (select name from public.discipline where id = v_professional.discipline_id),
         signed_license_kind = v_professional.license_kind,
         signed_license_province = v_professional.license_province,
         signed_license_number = v_professional.license_number,
         content_hash = private.clinical_note_addendum_hash(v_addendum.id, v_note.id, v_note.content_hash, v_addendum.professional_id, v_now, v_body)
   where id = p_addendum_id;

  perform private.write_audit(p_institution_id, 'clinical_note_addendum_signed', 'patient', v_addendum.patient_id,
    jsonb_build_object('clinical_note_addendum_id', p_addendum_id,
                       'clinical_note_id', v_note.id,
                       'professional', v_professional.first_name || ' ' || v_professional.last_name,
                       'session_date', v_note.session_date));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Descartar un borrador de adenda propio: se marca, no se borra (regla 6).
-- ---------------------------------------------------------------------------
create function public.discard_clinical_note_addendum_draft(p_institution_id uuid, p_addendum_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_addendum public.clinical_note_addendum%rowtype;
begin
  select * into v_addendum from public.clinical_note_addendum
  where institution_id = p_institution_id and id = p_addendum_id
  for update;
  if auth.uid() is null or v_addendum.id is null or v_addendum.created_by is distinct from auth.uid() then
    return private.deny_professional_management(p_institution_id, 'clinical_note_addendum',
      'Intentó descartar una adenda de otra persona');
  end if;
  if v_addendum.signed_at is not null then
    raise exception 'Una adenda firmada no se descarta.';
  end if;
  if v_addendum.deleted_at is not null then
    raise exception 'Este borrador ya se descartó.';
  end if;

  update public.clinical_note_addendum set deleted_at = clock_timestamp() where id = p_addendum_id;

  perform private.write_audit(p_institution_id, 'clinical_note_addendum_draft_discarded', 'patient', v_addendum.patient_id,
    jsonb_build_object('clinical_note_addendum_id', p_addendum_id, 'clinical_note_id', v_addendum.clinical_note_id));
  return true;
end;
$$;

revoke all on function public.save_clinical_note_addendum_draft(uuid, uuid, text, uuid) from public, anon;
revoke all on function public.sign_clinical_note_addendum(uuid, uuid, text) from public, anon;
revoke all on function public.discard_clinical_note_addendum_draft(uuid, uuid) from public, anon;
grant execute on function public.save_clinical_note_addendum_draft(uuid, uuid, text, uuid) to authenticated;
grant execute on function public.sign_clinical_note_addendum(uuid, uuid, text) to authenticated;
grant execute on function public.discard_clinical_note_addendum_draft(uuid, uuid) to authenticated;

-- RLS: la firmada la ve quien ve la evolución que corrige; el borrador, solo su autor.
revoke all on public.clinical_note_addendum from anon, authenticated;
grant select on public.clinical_note_addendum to authenticated;

alter table public.clinical_note_addendum enable row level security;

create policy clinical_note_addendum_select on public.clinical_note_addendum
  for select to authenticated
  using (
    (signed_at is not null and (
       private.can_read_clinical_notes(institution_id, patient_id)
       or exists (select 1 from public.clinical_note n
                  where n.institution_id = clinical_note_addendum.institution_id
                    and n.id = clinical_note_addendum.clinical_note_id
                    and private.written_by_me(n.institution_id, n.signed_by))))
    or (signed_at is null and deleted_at is null and private.written_by_me(institution_id, created_by))
  );

-- ---------------------------------------------------------------------------
-- Abrir la ficha de un paciente: qué puede ver quien la abre.
--   'full'      → la ficha completa (lo decide la RLS de cada tabla).
--   'own_notes' → ya no integra el equipo tratante: solo las evoluciones que firmó, con el nombre del paciente.
--   'denied'    → nada. Queda como acceso denegado en la auditoría, con el paciente.
-- ---------------------------------------------------------------------------
create function public.open_patient_record(p_institution_id uuid, p_patient_id uuid)
returns table (access text, display_name text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return query select 'denied'::text, null::text;
    return;
  end if;
  if private.can_read_patient(p_institution_id, p_patient_id) then
    return query select 'full'::text, null::text;
    return;
  end if;
  if exists (select 1 from public.clinical_note n
             where n.institution_id = p_institution_id and n.patient_id = p_patient_id
               and n.signed_at is not null and private.written_by_me(n.institution_id, n.signed_by)) then
    return query
      select 'own_notes'::text, coalesce(nullif(trim(p.chosen_name), ''), p.first_name) || ' ' || p.last_name
      from public.patient p
      where p.institution_id = p_institution_id and p.id = p_patient_id;
    return;
  end if;
  if exists (select 1 from public.institution where id = p_institution_id) then
    perform private.write_audit(p_institution_id, 'access_denied', 'patient',
      (select id from public.patient where institution_id = p_institution_id and id = p_patient_id),
      jsonb_build_object('reason', 'Intentó abrir la ficha de un paciente sin integrar su equipo tratante'));
  end if;
  return query select 'denied'::text, null::text;
end;
$$;

-- Pacientes que la persona atendió y ya no puede ver enteros: los de las evoluciones que firmó.
create function public.my_former_patients(p_institution_id uuid)
returns table (patient_id uuid, display_name text, last_session_date date)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id,
         coalesce(nullif(trim(p.chosen_name), ''), p.first_name) || ' ' || p.last_name,
         max(n.session_date)
  from public.clinical_note n
  join public.patient p on p.institution_id = n.institution_id and p.id = n.patient_id
  where n.institution_id = p_institution_id
    and n.signed_at is not null
    and private.written_by_me(n.institution_id, n.signed_by)
    and not private.can_read_patient(p_institution_id, p.id)
    and p.deleted_at is null
  group by p.id, p.chosen_name, p.first_name, p.last_name
  order by max(n.session_date) desc;
$$;

revoke all on function public.open_patient_record(uuid, uuid) from public, anon;
revoke all on function public.my_former_patients(uuid) from public, anon;
grant execute on function public.open_patient_record(uuid, uuid) to authenticated;
grant execute on function public.my_former_patients(uuid) to authenticated;
