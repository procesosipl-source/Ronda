-- Semana 21 — Exportar la historia clínica a PDF.
-- Flujo 10; reglas 2, 3, 5 y 7 de CLAUDE.md. Decisiones del 23/12/2026 (ADR 0019):
--   · Exporta quien lee la HC completa: Dirección, Coordinación y el equipo tratante vigente.
--   · La exportación se registra en la auditoría ANTES de generar el PDF, con cuántas evoluciones,
--     adendas y documentos incluye. El intento sin permiso queda como acceso denegado.
--   · El PDF es una foto fechada: cada exportación es un archivo nuevo, con su huella, en un bucket privado.
--     No lo baja nadie directamente: lo entrega la Edge Function con un enlace de dos minutos.

insert into public.audit_action (code, name) values
  ('clinical_record_exported', 'Exportó la historia clínica');

create table public.clinical_record_export (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  patient_id uuid not null,
  requested_by uuid not null references public.user_profile (id),
  requested_at timestamptz not null default clock_timestamp(),
  note_count integer not null,
  addendum_count integer not null,
  document_count integer not null,
  storage_path text,
  file_hash text,
  completed_at timestamptz,
  unique (institution_id, id),
  foreign key (institution_id, patient_id) references public.patient (institution_id, id),
  check ((completed_at is null) = (storage_path is null) and (completed_at is null) = (file_hash is null))
);

comment on table public.clinical_record_export is 'Cada exportación de una HC a PDF: quién, cuándo, qué incluyó y la huella del archivo. No se modifica salvo al completarse.';

create index clinical_record_export_patient_idx on public.clinical_record_export (institution_id, patient_id, requested_at desc);

create trigger reject_delete before delete on public.clinical_record_export
  for each row execute function private.reject_delete();

-- Solo se completa una vez, y nada más cambia.
create function private.guard_clinical_record_export()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.completed_at is not null then
    raise exception 'Una exportación terminada no se modifica.' using errcode = 'insufficient_privilege';
  end if;
  if (new.institution_id, new.patient_id, new.requested_by, new.requested_at, new.note_count, new.addendum_count, new.document_count)
     is distinct from (old.institution_id, old.patient_id, old.requested_by, old.requested_at, old.note_count, old.addendum_count, old.document_count) then
    raise exception 'De una exportación solo se completa el archivo.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger guard_clinical_record_export before update on public.clinical_record_export
  for each row execute function private.guard_clinical_record_export();

-- ---------------------------------------------------------------------------
-- Empezar una exportación: controla el permiso y registra en la auditoría antes de generar.
-- Devuelve el id de la exportación, o null si la persona no puede (queda como acceso denegado).
-- ---------------------------------------------------------------------------
create function public.start_clinical_record_export(p_institution_id uuid, p_patient_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_notes integer;
  v_addenda integer;
  v_documents integer;
  v_id uuid;
begin
  if auth.uid() is null then
    return null;
  end if;
  if not exists (select 1 from public.patient where institution_id = p_institution_id and id = p_patient_id) then
    return null;
  end if;
  if not private.can_read_clinical_notes(p_institution_id, p_patient_id) then
    perform private.write_audit(p_institution_id, 'access_denied', 'patient', p_patient_id,
      jsonb_build_object('reason', 'Intentó exportar la historia clínica sin permiso'));
    return null;
  end if;

  select count(*) into v_notes from public.clinical_note
  where institution_id = p_institution_id and patient_id = p_patient_id and signed_at is not null;
  select count(*) into v_addenda from public.clinical_note_addendum
  where institution_id = p_institution_id and patient_id = p_patient_id and signed_at is not null;
  select count(*) into v_documents from public.patient_document d join public.document_type t on t.id = d.document_type_id
  where d.institution_id = p_institution_id and d.patient_id = p_patient_id and d.deleted_at is null and t.is_clinical_record;

  insert into public.clinical_record_export (institution_id, patient_id, requested_by, note_count, addendum_count, document_count)
  values (p_institution_id, p_patient_id, auth.uid(), v_notes, v_addenda, v_documents)
  returning id into v_id;

  perform private.write_audit(p_institution_id, 'clinical_record_exported', 'patient', p_patient_id,
    jsonb_build_object('export_id', v_id, 'notes', v_notes, 'addenda', v_addenda, 'documents', v_documents));
  return v_id;
end;
$$;

-- Completar: lo llama solo la Edge Function, con la clave del servidor.
create function public.complete_clinical_record_export(p_export_id uuid, p_storage_path text, p_file_hash text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.clinical_record_export
     set storage_path = p_storage_path, file_hash = p_file_hash, completed_at = clock_timestamp()
   where id = p_export_id and completed_at is null;
$$;

revoke all on function public.start_clinical_record_export(uuid, uuid) from public, anon;
revoke all on function public.complete_clinical_record_export(uuid, text, text) from public, anon, authenticated;
grant execute on function public.start_clinical_record_export(uuid, uuid) to authenticated;
grant execute on function public.complete_clinical_record_export(uuid, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- RLS: cada uno ve sus exportaciones; Dirección, todas las de su institución.
-- ---------------------------------------------------------------------------
revoke all on public.clinical_record_export from anon, authenticated;
grant select on public.clinical_record_export to authenticated;
alter table public.clinical_record_export enable row level security;

create policy clinical_record_export_select on public.clinical_record_export
  for select to authenticated
  using ((requested_by = auth.uid() and private.is_member(institution_id)) or private.has_role(institution_id, array['director']));

-- ---------------------------------------------------------------------------
-- Bucket privado de las exportaciones. Sin políticas para la aplicación: lo maneja solo el servidor.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clinical-record-exports', 'clinical-record-exports', false, 209715200, array['application/pdf']);
