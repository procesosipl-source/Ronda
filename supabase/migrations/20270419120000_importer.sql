-- Semana 28 — Importador de pacientes y autorizaciones, con reporte de conflictos (flujo 23).
-- Reglas 1, 2, 3, 7, 8, 10 y 11 de CLAUDE.md. Decisiones del 29/12/2026 (ADR 0024):
--   · Repetible: se corre, se mira el reporte, se corrige el origen y se vuelve a correr. Lo que ya está se saltea.
--   · Todo o nada: si una fila tiene error no se carga ninguna ("nunca a mitad de camino").
--   · Obras sociales y estados escritos de muchas formas se mapean al catálogo; el mapeo queda guardado para la próxima corrida.
--   · Cada corrida queda registrada con su reporte (import_run) y en la auditoría. Lo corre Dirección.
--   · El archivo lo lee la pantalla (CSV) y manda las filas como JSON: la validación es toda de la base.

create table public.import_mapping (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  kind text not null check (kind in ('payer', 'status')),
  source_key text not null check (length(source_key) > 0),
  source_text text not null,
  target_id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid references public.user_profile (id),
  updated_at timestamptz,
  updated_by uuid references public.user_profile (id),
  unique (institution_id, id),
  unique (institution_id, kind, source_key)
);

comment on table public.import_mapping is 'Cómo se traduce un texto del sistema viejo (una obra social o un estado escrito de otra forma) al catálogo de la institución.';

create trigger prevent_institution_change before update on public.import_mapping
  for each row execute function private.prevent_institution_change();

create table public.import_run (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  kind text not null check (kind in ('patients', 'authorizations')),
  file_name text,
  applied boolean not null,
  total_rows integer not null,
  created_count integer not null,
  existing_count integer not null,
  error_count integer not null,
  report jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid references public.user_profile (id),
  unique (institution_id, id)
);

comment on table public.import_run is 'Cada corrida del importador, con su reporte de conflictos. Solo inserción.';

create trigger reject_change before update or delete on public.import_run
  for each row execute function private.reject_change();

insert into public.audit_action (code, name) values
  ('import_run',             'Corrió el importador'),
  ('import_mapping_changed', 'Cambió un mapeo del importador');

-- ---------------------------------------------------------------------------
-- Auxiliares
-- ---------------------------------------------------------------------------
-- "31/12/2026", "31-12-2026" o "2026-12-31" → fecha. Vacío o inválido → null.
create function private.parse_import_date(p_text text)
returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := trim(coalesce(p_text, ''));
begin
  if v ~ '^\d{4}-\d{1,2}-\d{1,2}$' then
    return to_date(v, 'YYYY-MM-DD');
  elsif v ~ '^\d{1,2}[/-]\d{1,2}[/-]\d{4}$' then
    return to_date(replace(v, '-', '/'), 'DD/MM/YYYY');
  end if;
  return null;
exception when others then
  return null;
end;
$$;

-- "11/2026", "2026-11" o "noviembre 2026" → 2026-11-01.
create function private.parse_import_month(p_text text)
returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := lower(trim(coalesce(p_text, '')));
  v_names text[] := array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  v_month integer;
begin
  if v ~ '^\d{4}-\d{1,2}$' then
    return to_date(v || '-01', 'YYYY-MM-DD');
  elsif v ~ '^\d{1,2}/\d{4}$' then
    return to_date('01/' || v, 'DD/MM/YYYY');
  elsif v ~ '^[a-z]+ \d{4}$' then
    v_month := array_position(v_names, split_part(v, ' ', 1));
    if v_month is not null then
      return make_date(split_part(v, ' ', 2)::integer, v_month, 1);
    end if;
  end if;
  return null;
exception when others then
  return null;
end;
$$;

-- Clave para comparar textos: sin acentos, sin puntos ni espacios de más, en minúscula ("O.S.E.P." = "osep").
create function private.import_key(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(private.normalize_text(coalesce(p_text, '')), '[^a-z0-9]', '', 'g');
$$;

create function private.import_field(p_row jsonb, p_key text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(trim(coalesce(p_row ->> p_key, '')), '');
$$;

-- Obra social por nombre, código RNOS o mapeo guardado.
create function private.import_payer(p_institution_id uuid, p_text text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.id from public.payer p where p.institution_id = p_institution_id and p.deleted_at is null
       and (private.import_key(p.name) = private.import_key(p_text) or (p.national_code is not null and private.import_key(p.national_code) = private.import_key(p_text)))
     limit 1),
    (select m.target_id from public.import_mapping m join public.payer p on p.id = m.target_id and p.deleted_at is null
     where m.institution_id = p_institution_id and m.kind = 'payer' and m.source_key = private.import_key(p_text)));
$$;

create function private.import_status(p_institution_id uuid, p_text text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select s.id from public.patient_status s where s.institution_id = p_institution_id and s.deleted_at is null
       and (private.import_key(s.name) = private.import_key(p_text) or private.import_key(s.code) = private.import_key(p_text))
     limit 1),
    (select m.target_id from public.import_mapping m join public.patient_status s on s.id = m.target_id and s.deleted_at is null
     where m.institution_id = p_institution_id and m.kind = 'status' and m.source_key = private.import_key(p_text)));
$$;

revoke all on function private.parse_import_date(text) from public;
revoke all on function private.parse_import_month(text) from public;
revoke all on function private.import_key(text) from public;
revoke all on function private.import_field(jsonb, text) from public;
revoke all on function private.import_payer(uuid, text) from public;
revoke all on function private.import_status(uuid, text) from public;

-- ---------------------------------------------------------------------------
-- Mapeos
-- ---------------------------------------------------------------------------
create function public.save_import_mapping(p_institution_id uuid, p_kind text, p_source_text text, p_target_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := private.import_key(p_source_text);
begin
  if not private.require_director(p_institution_id, 'Intentó cambiar un mapeo del importador') then
    return false;
  end if;
  if p_kind not in ('payer', 'status') then
    raise exception 'El mapeo es de obras sociales o de estados.';
  end if;
  if v_key = '' then
    raise exception 'Falta el texto a mapear.';
  end if;
  if p_kind = 'payer' and not exists (select 1 from public.payer where institution_id = p_institution_id and id = p_target_id and deleted_at is null) then
    raise exception 'Elegí una obra social del catálogo.';
  end if;
  if p_kind = 'status' and not exists (select 1 from public.patient_status where institution_id = p_institution_id and id = p_target_id and deleted_at is null) then
    raise exception 'Elegí un estado del catálogo.';
  end if;
  insert into public.import_mapping (institution_id, kind, source_key, source_text, target_id, created_by)
  values (p_institution_id, p_kind, v_key, trim(p_source_text), p_target_id, auth.uid())
  on conflict (institution_id, kind, source_key)
  do update set target_id = excluded.target_id, source_text = excluded.source_text, updated_at = clock_timestamp(), updated_by = auth.uid();
  perform private.write_audit(p_institution_id, 'import_mapping_changed', 'import_mapping', null,
    jsonb_build_object('kind', p_kind, 'source', trim(p_source_text),
                       'target', coalesce((select name from public.payer where id = p_target_id), (select name from public.patient_status where id = p_target_id))));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Pacientes. Columnas (claves del JSON): document_type, document_number, last_name, first_name, birth_date,
-- registered_sex, phone, email, payer, member_number, status.
-- ---------------------------------------------------------------------------
create function public.import_patients(p_institution_id uuid, p_file_name text, p_rows jsonb, p_apply boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_index integer := 0;
  v_seen text[] := '{}';
  v_report jsonb := '[]'::jsonb;
  v_problems text[];
  v_result text;
  v_doc_type text;
  v_doc text;
  v_key text;
  v_birth date;
  v_sex text;
  v_payer uuid;
  v_payer_row public.payer%rowtype;
  v_status uuid;
  v_initial uuid;
  v_unmapped_payers text[] := '{}';
  v_unmapped_statuses text[] := '{}';
  v_created integer := 0;
  v_existing integer := 0;
  v_errors integer := 0;
  v_patient uuid;
  v_applied boolean := false;
  v_run uuid;
  v_plan jsonb := '[]'::jsonb;
begin
  if not private.require_director(p_institution_id, 'Intentó correr el importador') then
    return null;
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'El archivo no tiene filas.';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception 'Hasta 5.000 filas por corrida: partí el archivo.';
  end if;
  select id into v_initial from public.patient_status where institution_id = p_institution_id and is_initial and deleted_at is null;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_index := v_index + 1;
    v_problems := '{}';
    v_result := 'create';
    v_doc_type := case private.import_key(private.import_field(v_row, 'document_type'))
                    when '' then 'dni' when 'dni' then 'dni' when 'pasaporte' then 'passport' when 'passport' then 'passport'
                    when 'otro' then 'other' when 'other' then 'other' else null end;
    v_doc := private.import_field(v_row, 'document_number');
    v_birth := private.parse_import_date(private.import_field(v_row, 'birth_date'));
    v_sex := upper(left(coalesce(private.import_field(v_row, 'registered_sex'), ''), 1));
    v_sex := case v_sex when '' then null when 'F' then 'F' when 'M' then 'M' when 'X' then 'X' else '?' end;

    if v_doc_type is null then
      v_problems := array_append(v_problems, ('Tipo de documento desconocido (DNI, Pasaporte u Otro)')::text);
      v_doc_type := 'dni';
    end if;
    if private.import_field(v_row, 'birth_date') is not null and v_birth is null then
      v_problems := array_append(v_problems, ('Fecha de nacimiento ilegible (usá DD/MM/AAAA)')::text);
    end if;
    if v_sex = '?' then
      v_problems := array_append(v_problems, ('Sexo registral desconocido (F, M o X)')::text);
      v_sex := null;
    end if;
    begin
      perform private.validate_patient_fields(private.import_field(v_row, 'first_name'), private.import_field(v_row, 'last_name'),
                                              v_doc_type, v_doc, coalesce(v_birth, date '1900-01-01'), v_sex, private.import_field(v_row, 'email'));
      if v_birth is null and private.import_field(v_row, 'birth_date') is null then
        v_problems := array_append(v_problems, ('Falta la fecha de nacimiento')::text);
      end if;
    exception when raise_exception then
      v_problems := array_append(v_problems, (sqlerrm)::text);
    end;

    v_key := v_doc_type || ':' || private.normalize_document(coalesce(v_doc, ''));
    if v_doc is not null and v_key = any (v_seen) then
      v_problems := array_append(v_problems, ('Documento repetido en el archivo: unificalo antes de cargar')::text);
    end if;
    v_seen := v_seen || v_key;

    -- Obra social y estado.
    v_payer := null;
    if private.import_field(v_row, 'payer') is not null then
      v_payer := private.import_payer(p_institution_id, private.import_field(v_row, 'payer'));
      if v_payer is null then
        v_problems := array_append(v_problems, (('Obra social sin mapear: ' || private.import_field(v_row, 'payer')))::text);
        if not private.import_field(v_row, 'payer') = any (v_unmapped_payers) then
          v_unmapped_payers := v_unmapped_payers || private.import_field(v_row, 'payer');
        end if;
      else
        select * into v_payer_row from public.payer where id = v_payer;
        if v_payer_row.requires_member_number and private.import_field(v_row, 'member_number') is null then
          v_problems := array_append(v_problems, (('Falta el número de afiliado de ' || v_payer_row.name))::text);
        end if;
      end if;
    end if;
    v_status := v_initial;
    if private.import_field(v_row, 'status') is not null then
      v_status := private.import_status(p_institution_id, private.import_field(v_row, 'status'));
      if v_status is null then
        v_problems := array_append(v_problems, (('Estado sin mapear: ' || private.import_field(v_row, 'status')))::text);
        if not private.import_field(v_row, 'status') = any (v_unmapped_statuses) then
          v_unmapped_statuses := v_unmapped_statuses || private.import_field(v_row, 'status');
        end if;
      end if;
    end if;

    if cardinality(v_problems) > 0 then
      v_result := 'error';
      v_errors := v_errors + 1;
    elsif exists (select 1 from public.patient where institution_id = p_institution_id and document_type = v_doc_type
                    and document_number_normalized = private.normalize_document(v_doc)) then
      v_result := 'exists';
      v_existing := v_existing + 1;
    else
      v_created := v_created + 1;
      v_plan := v_plan || jsonb_build_object('row', v_row, 'docType', v_doc_type, 'birth', v_birth, 'sex', v_sex, 'payer', v_payer, 'status', v_status);
    end if;

    v_report := v_report || jsonb_build_object(
      'row', v_index,
      'name', coalesce(private.import_field(v_row, 'last_name'), '?') || ', ' || coalesce(private.import_field(v_row, 'first_name'), '?'),
      'document', v_doc,
      'result', v_result,
      'problems', to_jsonb(v_problems));
  end loop;

  -- Todo o nada.
  if p_apply and v_errors = 0 then
    for v_row in select * from jsonb_array_elements(v_plan) loop
      insert into public.patient (institution_id, first_name, last_name, document_type, document_number, birth_date, registered_sex, phone, email, status_id)
      values (p_institution_id,
              private.import_field(v_row -> 'row', 'first_name'), private.import_field(v_row -> 'row', 'last_name'),
              v_row ->> 'docType', private.import_field(v_row -> 'row', 'document_number'), (v_row ->> 'birth')::date, v_row ->> 'sex',
              private.import_field(v_row -> 'row', 'phone'), lower(private.import_field(v_row -> 'row', 'email')), (v_row ->> 'status')::uuid)
      returning id into v_patient;
      insert into public.patient_status_history (institution_id, patient_id, from_status_id, to_status_id, changed_by, reason)
      values (p_institution_id, v_patient, null, (v_row ->> 'status')::uuid, auth.uid(), 'Importado');
      if v_row ->> 'payer' is not null then
        perform private.apply_patient_coverage(p_institution_id, v_patient, (v_row ->> 'payer')::uuid,
                                               private.import_field(v_row -> 'row', 'member_number'), private.local_today());
      end if;
      perform private.write_audit(p_institution_id, 'patient_created', 'patient', v_patient, jsonb_build_object('source', 'import'));
    end loop;
    v_applied := true;
  end if;

  insert into public.import_run (institution_id, kind, file_name, applied, total_rows, created_count, existing_count, error_count, report, created_by)
  values (p_institution_id, 'patients', p_file_name, v_applied, v_index, case when v_applied then v_created else 0 end, v_existing, v_errors, v_report, auth.uid())
  returning id into v_run;
  perform private.write_audit(p_institution_id, 'import_run', 'import_run', v_run,
    jsonb_build_object('kind', 'patients', 'file', p_file_name, 'applied', v_applied, 'rows', v_index,
                       'to_create', v_created, 'existing', v_existing, 'errors', v_errors));

  return jsonb_build_object('runId', v_run, 'applied', v_applied, 'total', v_index, 'toCreate', v_created, 'existing', v_existing,
                            'errors', v_errors, 'rows', v_report,
                            'unmappedPayers', to_jsonb(v_unmapped_payers), 'unmappedStatuses', to_jsonb(v_unmapped_statuses));
end;
$$;

-- ---------------------------------------------------------------------------
-- Autorizaciones. Columnas: document_number, period, service, status, quantity, expires_on, payer_reference.
-- ---------------------------------------------------------------------------
create function public.import_authorizations(p_institution_id uuid, p_file_name text, p_rows jsonb, p_apply boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_index integer := 0;
  v_report jsonb := '[]'::jsonb;
  v_plan jsonb := '[]'::jsonb;
  v_problems text[];
  v_result text;
  v_patient uuid;
  v_period date;
  v_service uuid;
  v_status text;
  v_quantity integer;
  v_expires date;
  v_payer uuid;
  v_seen text[] := '{}';
  v_created integer := 0;
  v_existing integer := 0;
  v_errors integer := 0;
  v_applied boolean := false;
  v_run uuid;
begin
  if not private.require_director(p_institution_id, 'Intentó correr el importador') then
    return null;
  end if;
  perform private.require_coverage_module(p_institution_id);
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'El archivo no tiene filas.';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception 'Hasta 5.000 filas por corrida: partí el archivo.';
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_index := v_index + 1;
    v_problems := '{}';
    v_result := 'create';
    v_patient := null;
    v_payer := null;

    select p.id into v_patient from public.patient p
    where p.institution_id = p_institution_id and p.document_number_normalized = private.normalize_document(coalesce(private.import_field(v_row, 'document_number'), ''))
    limit 1;
    if v_patient is null then
      v_problems := array_append(v_problems, ('No hay un paciente con ese documento: importá primero los pacientes')::text);
    end if;
    v_period := private.parse_import_month(private.import_field(v_row, 'period'));
    if v_period is null then
      v_problems := array_append(v_problems, ('Mes ilegible (usá MM/AAAA)')::text);
    end if;
    select s.id into v_service from public.service s
    where s.institution_id = p_institution_id and s.deleted_at is null
      and (private.import_key(s.name) = private.import_key(private.import_field(v_row, 'service'))
           or (s.code is not null and private.import_key(s.code) = private.import_key(private.import_field(v_row, 'service'))))
    limit 1;
    if v_service is null then
      v_problems := array_append(v_problems, (('Prestación desconocida: ' || coalesce(private.import_field(v_row, 'service'), '(vacía)')))::text);
    end if;
    v_status := case private.import_key(private.import_field(v_row, 'status'))
                  when '' then 'requested' when 'solicitada' then 'requested' when 'autorizada' then 'authorized'
                  when 'noautorizada' then 'rejected' when 'rechazada' then 'rejected' when 'presentada' then 'submitted'
                  when 'cobrada' then 'paid' else null end;
    if v_status is null then
      v_problems := array_append(v_problems, (('Estado desconocido: ' || private.import_field(v_row, 'status')))::text);
    end if;
    v_quantity := case when coalesce(private.import_field(v_row, 'quantity'), '') ~ '^\d+$' then private.import_field(v_row, 'quantity')::integer end;
    v_expires := private.parse_import_date(private.import_field(v_row, 'expires_on'));
    if v_status in ('authorized', 'submitted', 'paid') and (v_quantity is null or v_quantity = 0 or v_expires is null) then
      v_problems := array_append(v_problems, ('Una autorizada lleva cantidad y vencimiento')::text);
    end if;
    if v_status = 'paid' then
      v_problems := array_append(v_problems, ('Las cobradas se importan como Presentada y el cobro se registra en Ronda')::text);
    end if;
    if v_patient is not null and v_period is not null then
      v_payer := coalesce(private.patient_payer_on(p_institution_id, v_patient, v_period), private.patient_payer_on(p_institution_id, v_patient, private.local_today()));
      if v_payer is null then
        v_problems := array_append(v_problems, ('El paciente no tiene obra social cargada')::text);
      elsif (select kind from public.payer where id = v_payer) = 'private' then
        v_problems := array_append(v_problems, ('Particular no lleva autorización')::text);
      end if;
      if private.period_closed(p_institution_id, v_period) then
        v_problems := array_append(v_problems, ('Ese mes ya está cerrado')::text);
      end if;
      if (v_patient::text || v_period::text || coalesce(v_service::text, '')) = any (v_seen) then
        v_problems := array_append(v_problems, ('Fila repetida en el archivo')::text);
      end if;
      v_seen := v_seen || (v_patient::text || v_period::text || coalesce(v_service::text, ''));
    end if;

    if cardinality(v_problems) > 0 then
      v_result := 'error';
      v_errors := v_errors + 1;
    elsif exists (select 1 from public.payer_authorization where institution_id = p_institution_id and patient_id = v_patient and period = v_period and service_id = v_service) then
      v_result := 'exists';
      v_existing := v_existing + 1;
    else
      v_created := v_created + 1;
      v_plan := v_plan || jsonb_build_object('patient', v_patient, 'payer', v_payer, 'service', v_service, 'period', v_period,
                                             'status', v_status, 'quantity', v_quantity, 'expires', v_expires,
                                             'reference', private.import_field(v_row, 'payer_reference'));
    end if;
    v_report := v_report || jsonb_build_object('row', v_index, 'name', private.import_field(v_row, 'document_number'),
                                               'document', private.import_field(v_row, 'document_number'),
                                               'result', v_result, 'problems', to_jsonb(v_problems));
  end loop;

  if p_apply and v_errors = 0 then
    perform set_config('app.authorization_reason', 'Importado', true);
    insert into public.payer_authorization (institution_id, patient_id, payer_id, service_id, period, status, quantity, expires_on, payer_reference, created_by)
    select p_institution_id, (x ->> 'patient')::uuid, (x ->> 'payer')::uuid, (x ->> 'service')::uuid, (x ->> 'period')::date,
           x ->> 'status', (x ->> 'quantity')::integer, (x ->> 'expires')::date, x ->> 'reference', auth.uid()
    from jsonb_array_elements(v_plan) x;
    perform set_config('app.authorization_reason', '', true);
    v_applied := true;
  end if;

  insert into public.import_run (institution_id, kind, file_name, applied, total_rows, created_count, existing_count, error_count, report, created_by)
  values (p_institution_id, 'authorizations', p_file_name, v_applied, v_index, case when v_applied then v_created else 0 end, v_existing, v_errors, v_report, auth.uid())
  returning id into v_run;
  perform private.write_audit(p_institution_id, 'import_run', 'import_run', v_run,
    jsonb_build_object('kind', 'authorizations', 'file', p_file_name, 'applied', v_applied, 'rows', v_index,
                       'to_create', v_created, 'existing', v_existing, 'errors', v_errors));

  return jsonb_build_object('runId', v_run, 'applied', v_applied, 'total', v_index, 'toCreate', v_created, 'existing', v_existing,
                            'errors', v_errors, 'rows', v_report, 'unmappedPayers', '[]'::jsonb, 'unmappedStatuses', '[]'::jsonb);
end;
$$;

revoke all on function public.save_import_mapping(uuid, text, text, uuid) from public, anon;
revoke all on function public.import_patients(uuid, text, jsonb, boolean) from public, anon;
revoke all on function public.import_authorizations(uuid, text, jsonb, boolean) from public, anon;
grant execute on function public.save_import_mapping(uuid, text, text, uuid) to authenticated;
grant execute on function public.import_patients(uuid, text, jsonb, boolean) to authenticated;
grant execute on function public.import_authorizations(uuid, text, jsonb, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS: la aplicación solo lee, y solo Dirección.
-- ---------------------------------------------------------------------------
revoke all on public.import_mapping, public.import_run from anon, authenticated;
grant select on public.import_mapping, public.import_run to authenticated;

alter table public.import_mapping enable row level security;
alter table public.import_run enable row level security;

create policy import_mapping_select on public.import_mapping
  for select to authenticated using (private.has_role(institution_id, array['director']));
create policy import_run_select on public.import_run
  for select to authenticated using (private.has_role(institution_id, array['director']));
