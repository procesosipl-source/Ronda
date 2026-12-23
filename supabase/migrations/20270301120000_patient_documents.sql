-- Semana 19 — Documentos: subir, ver y anular.
-- Flujos 24 y 10; reglas 2, 3, 6, 7 y 11 de CLAUDE.md. Decisiones del 15/12/2026 y 23/12/2026 (ADR 0017):
--   · Tipos por defecto: Estudio, Consentimiento, Orden médica, Informe y Otro. Los cinco forman parte de la HC.
--     Administración y Recepción ven documentos solo si la institución crea un tipo administrativo.
--   · Documentos administrativos: los ve y los sube quien ve al paciente. De la HC: quien lee la HC
--     (Dirección, Coordinación y el equipo tratante vigente).
--   · Anulan quien lo subió y Dirección, con motivo. El archivo y el registro se conservan.
--   · Configura los tipos solo Dirección; cambiar "forma parte de la HC" queda en la auditoría.
--   · Abrir un documento pasa por open_patient_document(): controla el permiso, registra en la auditoría
--     (los de la HC) y deja un pase de dos minutos. La política del bucket solo deja firmar el enlace
--     a quien tiene un pase vigente: no se puede bajar un archivo sin pasar por la función.

-- ---------------------------------------------------------------------------
-- document_type — tipos de documento de cada institución
-- ---------------------------------------------------------------------------
create table public.document_type (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  name text not null check (length(trim(name)) > 0),
  is_clinical_record boolean not null default true,
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz,
  updated_by uuid references auth.users (id),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id),
  unique (institution_id, id)
);

comment on table public.document_type is 'Tipos de documento de cada institución. Dicen si sus documentos forman parte de la historia clínica.';
comment on column public.document_type.is_clinical_record is 'Si es true, los documentos de este tipo forman parte de la HC: solo los ve quien lee la HC.';

create unique index document_type_name_unique_per_institution
  on public.document_type (institution_id, lower(name))
  where deleted_at is null;

create trigger set_audit_columns
  before insert or update on public.document_type
  for each row execute function private.set_audit_columns();

create trigger prevent_institution_change
  before update on public.document_type
  for each row execute function private.prevent_institution_change();

create trigger reject_delete
  before delete on public.document_type
  for each row execute function private.reject_delete();

create function private.insert_default_document_types(p_institution_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.document_type (institution_id, name, is_clinical_record, sort_order)
  values (p_institution_id, 'Estudio',       true, 1),
         (p_institution_id, 'Consentimiento', true, 2),
         (p_institution_id, 'Orden médica',  true, 3),
         (p_institution_id, 'Informe',       true, 4),
         (p_institution_id, 'Otro',          true, 5);
$$;

revoke all on function private.insert_default_document_types(uuid) from public;

create function private.create_default_document_types()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.insert_default_document_types(new.id);
  return new;
end;
$$;

create trigger create_default_document_types
  after insert on public.institution
  for each row execute function private.create_default_document_types();

select private.insert_default_document_types(id) from public.institution;

-- ---------------------------------------------------------------------------
-- patient_document — documentos de un paciente
-- ---------------------------------------------------------------------------
create table public.patient_document (
  id uuid primary key,
  institution_id uuid not null references public.institution (id),
  patient_id uuid not null,
  document_type_id uuid not null,
  title text not null check (length(trim(title)) > 0),
  -- La fecha que figura en el papel. Con ella se ordena en la HC. No puede ser futura (se controla al cargar).
  document_date date not null,
  storage_path text not null unique,
  original_name text not null,
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  updated_at timestamptz,
  updated_by uuid references auth.users (id),
  -- Anulado (regla 6): se marca con motivo; el registro y el archivo se conservan.
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id),
  void_reason text,
  unique (institution_id, id),
  foreign key (institution_id, patient_id) references public.patient (institution_id, id),
  foreign key (institution_id, document_type_id) references public.document_type (institution_id, id),
  check ((deleted_at is null) = (void_reason is null)),
  check (storage_path = institution_id::text || '/' || patient_id::text || '/' || id::text)
);

comment on table public.patient_document is 'Documentos de un paciente. Se cargan con register_patient_document y se anulan con void_patient_document; no se borran.';
comment on column public.patient_document.document_date is 'Fecha que figura en el papel. La de carga es created_at.';

create index patient_document_patient_idx on public.patient_document (institution_id, patient_id, document_date desc);

-- Quién lo subió y quién lo anuló, para mostrar su nombre.
alter table public.patient_document
  add constraint patient_document_created_by_profile_fkey foreign key (created_by) references public.user_profile (id),
  add constraint patient_document_deleted_by_profile_fkey foreign key (deleted_by) references public.user_profile (id);

create trigger set_audit_columns
  before insert or update on public.patient_document
  for each row execute function private.set_audit_columns();

create trigger reject_delete
  before delete on public.patient_document
  for each row execute function private.reject_delete();

-- Lo único que cambia de un documento es su anulación, y una sola vez.
create function private.guard_patient_document()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.deleted_at is not null then
    raise exception 'Un documento anulado no se modifica.' using errcode = 'insufficient_privilege';
  end if;
  if (new.institution_id, new.patient_id, new.document_type_id, new.title, new.document_date, new.storage_path,
      new.original_name, new.mime_type, new.size_bytes, new.created_at, new.created_by)
     is distinct from (old.institution_id, old.patient_id, old.document_type_id, old.title, old.document_date, old.storage_path,
      old.original_name, old.mime_type, old.size_bytes, old.created_at, old.created_by) then
    raise exception 'Un documento no se modifica: si se cargó mal, se anula y se carga de nuevo.'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger guard_patient_document
  before update on public.patient_document
  for each row execute function private.guard_patient_document();

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------
-- Ver o subir documentos de un tipo: los de la HC, quien lee la HC; los administrativos, quien ve al paciente.
create function private.can_access_document_kind(p_institution_id uuid, p_patient_id uuid, p_is_clinical_record boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_is_clinical_record
              then private.can_read_clinical_notes(p_institution_id, p_patient_id)
              else private.can_read_patient(p_institution_id, p_patient_id)
         end;
$$;

revoke all on function private.can_access_document_kind(uuid, uuid, boolean) from public;
grant execute on function private.can_access_document_kind(uuid, uuid, boolean) to authenticated;

create function private.can_read_document(p_institution_id uuid, p_patient_id uuid, p_document_type_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_access_document_kind(p_institution_id, p_patient_id,
           (select t.is_clinical_record from public.document_type t where t.institution_id = p_institution_id and t.id = p_document_type_id));
$$;

revoke all on function private.can_read_document(uuid, uuid, uuid) from public;
grant execute on function private.can_read_document(uuid, uuid, uuid) to authenticated;

insert into public.audit_action (code, name) values
  ('document_uploaded',     'Subió un documento'),
  ('document_viewed',       'Abrió un documento de la historia clínica'),
  ('document_voided',       'Anuló un documento'),
  ('document_type_changed', 'Cambió un tipo de documento');

-- ---------------------------------------------------------------------------
-- Tipos de documento: los configura solo Dirección (decidido el 15/12/2026).
-- Cambiar "forma parte de la HC" cambia quién ve todos los documentos de ese tipo: queda en la auditoría.
-- ---------------------------------------------------------------------------
create function public.save_document_type(p_institution_id uuid, p_name text, p_is_clinical_record boolean, p_type_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := trim(coalesce(p_name, ''));
  v_old public.document_type%rowtype;
  v_id uuid;
begin
  if not private.require_director(p_institution_id, 'Intentó configurar los tipos de documento') then
    return null;
  end if;
  if v_name = '' then
    raise exception 'Escribí el nombre del tipo de documento.';
  end if;
  if p_is_clinical_record is null then
    raise exception 'Elegí si forma parte de la historia clínica.';
  end if;
  if exists (select 1 from public.document_type
             where institution_id = p_institution_id and lower(name) = lower(v_name) and deleted_at is null
               and id is distinct from p_type_id) then
    raise exception 'Ya hay un tipo de documento con ese nombre.';
  end if;

  if p_type_id is null then
    insert into public.document_type (institution_id, name, is_clinical_record)
    values (p_institution_id, v_name, p_is_clinical_record)
    returning id into v_id;
    perform private.write_audit(p_institution_id, 'document_type_changed', 'document_type', v_id,
      jsonb_build_object('name', v_name, 'is_clinical_record', p_is_clinical_record, 'change', 'created'));
    return v_id;
  end if;

  select * into v_old from public.document_type
  where institution_id = p_institution_id and id = p_type_id and deleted_at is null
  for update;
  if v_old.id is null then
    raise exception 'Ese tipo de documento no existe o se dio de baja.';
  end if;

  update public.document_type set name = v_name, is_clinical_record = p_is_clinical_record where id = p_type_id;
  if v_old.name <> v_name or v_old.is_clinical_record <> p_is_clinical_record then
    perform private.write_audit(p_institution_id, 'document_type_changed', 'document_type', p_type_id,
      jsonb_build_object('before', jsonb_build_object('name', v_old.name, 'is_clinical_record', v_old.is_clinical_record),
                         'after',  jsonb_build_object('name', v_name, 'is_clinical_record', p_is_clinical_record)));
  end if;
  return p_type_id;
end;
$$;

-- Dar de baja un tipo: no se ofrece para documentos nuevos. Los ya cargados no cambian.
create function public.deactivate_document_type(p_institution_id uuid, p_type_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type public.document_type%rowtype;
begin
  if not private.require_director(p_institution_id, 'Intentó dar de baja un tipo de documento') then
    return false;
  end if;
  select * into v_type from public.document_type
  where institution_id = p_institution_id and id = p_type_id and deleted_at is null
  for update;
  if v_type.id is null then
    raise exception 'Ese tipo de documento no existe o ya se dio de baja.';
  end if;
  update public.document_type set deleted_at = clock_timestamp() where id = p_type_id;
  perform private.write_audit(p_institution_id, 'document_type_changed', 'document_type', p_type_id,
    jsonb_build_object('name', v_type.name, 'change', 'deactivated'));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Registrar un documento ya subido al bucket (regla 10).
-- El archivo se sube primero a {institution_id}/{patient_id}/{document_id}; la función verifica que
-- exista, que lo haya subido la misma persona y que el tipo de archivo y el tamaño sean válidos.
-- Devuelve true, o false si la persona no puede subir documentos de ese tipo (queda como acceso denegado).
-- ---------------------------------------------------------------------------
create function public.register_patient_document(
  p_institution_id uuid,
  p_patient_id uuid,
  p_document_id uuid,
  p_document_type_id uuid,
  p_document_date date,
  p_original_name text,
  p_title text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type public.document_type%rowtype;
  v_path text := p_institution_id::text || '/' || p_patient_id::text || '/' || p_document_id::text;
  v_object record;
  v_title text;
begin
  if auth.uid() is null or not exists (select 1 from public.patient where institution_id = p_institution_id and id = p_patient_id) then
    return private.deny_professional_management(p_institution_id, 'patient_document', 'Intentó subir un documento a un paciente que no existe');
  end if;

  select * into v_type from public.document_type
  where institution_id = p_institution_id and id = p_document_type_id and deleted_at is null;
  if v_type.id is null then
    raise exception 'Elegí el tipo de documento.';
  end if;

  if not private.can_access_document_kind(p_institution_id, p_patient_id, v_type.is_clinical_record) then
    perform private.write_audit(p_institution_id, 'access_denied', 'patient', p_patient_id,
      jsonb_build_object('reason', case when v_type.is_clinical_record
                                        then 'Intentó subir un documento de la historia clínica sin permiso'
                                        else 'Intentó subir un documento sin permiso' end));
    return false;
  end if;

  if p_document_date is null then
    raise exception 'Cargá la fecha del documento.';
  end if;
  if p_document_date > private.local_today() then
    raise exception 'La fecha del documento no puede ser posterior a hoy.';
  end if;

  select o.owner_id, o.metadata into v_object
  from storage.objects o
  where o.bucket_id = 'patient-documents' and o.name = v_path;
  if not found or v_object.owner_id is distinct from auth.uid()::text then
    raise exception 'No encontramos el archivo. Subilo de nuevo.';
  end if;
  if exists (select 1 from public.patient_document where storage_path = v_path) then
    raise exception 'Ese documento ya está cargado.';
  end if;

  v_title := coalesce(nullif(trim(coalesce(p_title, '')), ''), v_type.name);

  insert into public.patient_document (id, institution_id, patient_id, document_type_id, title, document_date,
                                       storage_path, original_name, mime_type, size_bytes)
  values (p_document_id, p_institution_id, p_patient_id, p_document_type_id, v_title, p_document_date,
          v_path, left(coalesce(nullif(trim(p_original_name), ''), 'archivo'), 200),
          v_object.metadata ->> 'mimetype', (v_object.metadata ->> 'size')::bigint);

  perform private.write_audit(p_institution_id, 'document_uploaded', 'patient', p_patient_id,
    jsonb_build_object('document_id', p_document_id, 'title', v_title, 'document_type', v_type.name,
                       'is_clinical_record', v_type.is_clinical_record, 'document_date', p_document_date));
  return true;
exception
  when check_violation then
    raise exception 'El archivo tiene que ser un PDF o una imagen (JPG, PNG o WebP) de hasta 10 MB.';
end;
$$;

-- ---------------------------------------------------------------------------
-- Anular (regla 6): quien lo subió (si todavía lo puede ver) o Dirección, con motivo.
-- ---------------------------------------------------------------------------
create function public.void_patient_document(p_institution_id uuid, p_document_id uuid, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document public.patient_document%rowtype;
  v_reason text := trim(coalesce(p_reason, ''));
begin
  select * into v_document from public.patient_document
  where institution_id = p_institution_id and id = p_document_id
  for update;

  if auth.uid() is null or v_document.id is null
     or not private.can_read_document(p_institution_id, v_document.patient_id, v_document.document_type_id)
     or not (v_document.created_by = auth.uid() or private.has_role(p_institution_id, array['director'])) then
    return private.deny_professional_management(p_institution_id, 'patient_document',
      'Intentó anular un documento sin haberlo subido ni ser Dirección');
  end if;
  if v_document.deleted_at is not null then
    raise exception 'Este documento ya está anulado.';
  end if;
  if v_reason = '' then
    raise exception 'Escribí por qué lo anulás.';
  end if;

  update public.patient_document
     set deleted_at = clock_timestamp(), deleted_by = auth.uid(), void_reason = v_reason
   where id = p_document_id;

  perform private.write_audit(p_institution_id, 'document_voided', 'patient', v_document.patient_id,
    jsonb_build_object('document_id', p_document_id, 'title', v_document.title, 'reason', v_reason));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Abrir un documento: pase de dos minutos para firmar el enlace del archivo.
-- ---------------------------------------------------------------------------
create table public.patient_document_access (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  document_id uuid not null,
  user_id uuid not null references auth.users (id),
  storage_path text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (institution_id, document_id) references public.patient_document (institution_id, id)
);

comment on table public.patient_document_access is 'Pases de corta duración para abrir un documento. Los crea open_patient_document; la política del bucket los exige.';

create index patient_document_access_lookup on public.patient_document_access (storage_path, user_id, expires_at);

create trigger reject_update_delete
  before update or delete on public.patient_document_access
  for each row execute function private.reject_change();

-- Devuelve la ruta del archivo si la persona puede abrirlo, o null (queda como acceso denegado).
-- Los documentos de la HC quedan en la auditoría cada vez que se abren.
create function public.open_patient_document(p_institution_id uuid, p_document_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document public.patient_document%rowtype;
  v_is_clinical boolean;
begin
  if auth.uid() is null then
    return null;
  end if;
  select * into v_document from public.patient_document where institution_id = p_institution_id and id = p_document_id;
  if v_document.id is null then
    perform private.deny_professional_management(p_institution_id, 'patient_document', 'Intentó abrir un documento que no existe');
    return null;
  end if;

  select is_clinical_record into v_is_clinical from public.document_type where id = v_document.document_type_id;

  if not private.can_access_document_kind(p_institution_id, v_document.patient_id, v_is_clinical) then
    perform private.write_audit(p_institution_id, 'access_denied', 'patient', v_document.patient_id,
      jsonb_build_object('reason', 'Intentó abrir un documento sin permiso', 'document_id', p_document_id));
    return null;
  end if;

  if v_is_clinical then
    perform private.write_audit(p_institution_id, 'document_viewed', 'patient', v_document.patient_id,
      jsonb_build_object('document_id', p_document_id, 'title', v_document.title));
  end if;

  insert into public.patient_document_access (institution_id, document_id, user_id, storage_path, expires_at)
  values (p_institution_id, p_document_id, auth.uid(), v_document.storage_path, now() + interval '2 minutes');
  return v_document.storage_path;
end;
$$;

-- Cuántos documentos de la HC del paciente no puede ver la persona (para avisarlo, flujo 24).
create function public.hidden_clinical_document_count(p_institution_id uuid, p_patient_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not private.can_read_patient(p_institution_id, p_patient_id) then 0
    when private.can_read_clinical_notes(p_institution_id, p_patient_id) then 0
    else (select count(*)::int
          from public.patient_document d
          join public.document_type t on t.id = d.document_type_id
          where d.institution_id = p_institution_id and d.patient_id = p_patient_id
            and d.deleted_at is null and t.is_clinical_record)
  end;
$$;

revoke all on function public.save_document_type(uuid, text, boolean, uuid) from public, anon;
revoke all on function public.deactivate_document_type(uuid, uuid) from public, anon;
revoke all on function public.register_patient_document(uuid, uuid, uuid, uuid, date, text, text) from public, anon;
revoke all on function public.void_patient_document(uuid, uuid, text) from public, anon;
revoke all on function public.open_patient_document(uuid, uuid) from public, anon;
revoke all on function public.hidden_clinical_document_count(uuid, uuid) from public, anon;
grant execute on function public.save_document_type(uuid, text, boolean, uuid) to authenticated;
grant execute on function public.deactivate_document_type(uuid, uuid) to authenticated;
grant execute on function public.register_patient_document(uuid, uuid, uuid, uuid, date, text, text) to authenticated;
grant execute on function public.void_patient_document(uuid, uuid, text) to authenticated;
grant execute on function public.open_patient_document(uuid, uuid) to authenticated;
grant execute on function public.hidden_clinical_document_count(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS: la aplicación solo lee; todo cambio pasa por las funciones de arriba.
-- ---------------------------------------------------------------------------
revoke all on public.document_type, public.patient_document, public.patient_document_access from anon, authenticated;
grant select on public.document_type, public.patient_document, public.patient_document_access to authenticated;

alter table public.document_type enable row level security;
alter table public.patient_document enable row level security;
alter table public.patient_document_access enable row level security;

create policy document_type_select_members on public.document_type
  for select to authenticated
  using (private.is_member(institution_id));

create policy patient_document_select on public.patient_document
  for select to authenticated
  using (private.can_read_document(institution_id, patient_id, document_type_id));

create policy patient_document_access_select_own on public.patient_document_access
  for select to authenticated
  using (user_id = auth.uid() and private.is_member(institution_id));

-- ---------------------------------------------------------------------------
-- Storage: bucket privado, PDF o imagen hasta 10 MB.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('patient-documents', 'patient-documents', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

-- Subir: solo a {institution_id}/{patient_id}/{document_id} de un paciente que la persona ve.
-- Qué tipo de documento es se controla al registrarlo; un archivo sin registrar no lo puede abrir nadie.
create function private.can_upload_patient_object(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_parts text[];
begin
  if p_name is null or p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  v_parts := string_to_array(p_name, '/');
  return private.can_read_patient(v_parts[1]::uuid, v_parts[2]::uuid);
end;
$$;

-- Bajar o firmar el enlace: solo con un pase vigente de open_patient_document.
create function private.has_document_access(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.patient_document_access a
    where a.storage_path = p_name and a.user_id = auth.uid() and a.expires_at > now()
  );
$$;

revoke all on function private.can_upload_patient_object(text) from public;
revoke all on function private.has_document_access(text) from public;
grant execute on function private.can_upload_patient_object(text) to authenticated;
grant execute on function private.has_document_access(text) to authenticated;

create policy patient_documents_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'patient-documents' and private.can_upload_patient_object(name));

create policy patient_documents_select on storage.objects
  for select to authenticated
  using (bucket_id = 'patient-documents' and private.has_document_access(name));

-- Sin políticas de update ni delete: los archivos no se reemplazan ni se borran.
