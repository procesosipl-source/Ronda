-- Tests de documentos del paciente (flujo 24; reglas 1, 2, 3, 6 y 7).
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(35);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'direccion.a@ronda.test', '{"full_name":"Dirección A"}'),
  ('a0000000-0000-0000-0000-000000000002', 'coord.a@ronda.test',     '{"full_name":"Coordinación A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'recep.a@ronda.test',     '{"full_name":"Recepción A"}'),
  ('a0000000-0000-0000-0000-000000000004', 'prof1.a@ronda.test',     '{"full_name":"Profesional uno"}'),
  ('a0000000-0000-0000-0000-000000000005', 'prof2.a@ronda.test',     '{"full_name":"Profesional dos"}'),
  ('a0000000-0000-0000-0000-000000000006', 'admin.a@ronda.test',     '{"full_name":"Administración A"}'),
  ('b0000000-0000-0000-0000-000000000001', 'direccion.b@ronda.test', '{"full_name":"Dirección B"}');

insert into public.institution (id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Institución A'),
  ('22222222-2222-2222-2222-222222222222', 'Institución B');

insert into public.membership (id, institution_id, user_id, role_id)
select m, i, u, (select id from public.role where code = r)
from (values
  ('c0000000-0000-0000-0000-000000000001'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000001'::uuid, 'director'),
  ('c0000000-0000-0000-0000-000000000002'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000002'::uuid, 'coordinator'),
  ('c0000000-0000-0000-0000-000000000003'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'reception'),
  ('c0000000-0000-0000-0000-000000000004'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000004'::uuid, 'professional'),
  ('c0000000-0000-0000-0000-000000000005'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000005'::uuid, 'professional'),
  ('c0000000-0000-0000-0000-000000000006'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000006'::uuid, 'administration'),
  ('c0000000-0000-0000-0000-000000000007'::uuid, '22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid, 'director')
) as t(m, i, u, r);

insert into public.professional (id, institution_id, first_name, last_name, discipline_id, user_id, license_kind, license_province, license_number)
select p.id, '11111111-1111-1111-1111-111111111111', p.first_name, 'Ficticia',
       (select id from public.discipline where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'psychology'),
       p.usr, 'provincial', 'AR-M', p.number
from (values
  ('71000000-0000-0000-0000-000000000001'::uuid, 'Ana', 'a0000000-0000-0000-0000-000000000004'::uuid, '1234'),
  ('71000000-0000-0000-0000-000000000002'::uuid, 'Bea', 'a0000000-0000-0000-0000-000000000005'::uuid, '5678')
) as p(id, first_name, usr, number);

insert into public.patient (id, institution_id, first_name, last_name, document_type, document_number, birth_date, status_id)
values ('61000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Pac', 'Ficticio', 'dni', '30000001', date '1990-01-01',
        (select id from public.patient_status where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'admission'));

-- Solo Ana integra el equipo tratante.
insert into public.care_team_member (id, institution_id, patient_id, professional_id, team_role, valid_from)
values ('91000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001',
        '71000000-0000-0000-0000-000000000001', 'lead', '2026-01-01');

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

-- Ruta del archivo de un documento del paciente de A.
create function pg_temp.path(p_doc text) returns text language sql as $$
  select '11111111-1111-1111-1111-111111111111/61000000-0000-0000-0000-000000000001/' || p_doc;
$$;

-- Sube un archivo como lo haría la API de Storage con la sesión de esa persona.
create function pg_temp.upload(p_user uuid, p_doc text) returns void language sql as $$
  select pg_temp.login(p_user);
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('patient-documents', pg_temp.path(p_doc), p_user::text, '{"mimetype":"application/pdf","size":1234}');
$$;

create function pg_temp.type_id(p_name text) returns uuid language sql as $$
  select id from public.document_type where institution_id = '11111111-1111-1111-1111-111111111111' and name = p_name;
$$;

create function pg_temp.register(p_user uuid, p_doc text, p_type text, p_date date default current_date - 1) returns boolean language sql as $$
  select pg_temp.login(p_user);
  select public.register_patient_document('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001',
    p_doc::uuid, pg_temp.type_id(p_type), p_date, 'escaneo.pdf');
$$;

create function pg_temp.visible(p_user uuid) returns integer language sql as $$
  select pg_temp.login(p_user);
  select count(*)::int from public.patient_document where institution_id = '11111111-1111-1111-1111-111111111111';
$$;

create function pg_temp.audits(p_code text, p_user uuid) returns integer language sql as $$
  select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id
  where a.code = p_code and l.user_id = p_user;
$$;

-- ---------------------------------------------------------------------------
-- Tipos de documento
-- ---------------------------------------------------------------------------
select is((select count(*)::int from public.document_type where institution_id = '11111111-1111-1111-1111-111111111111' and is_clinical_record),
          5, 'Cada institución arranca con cinco tipos, todos de la HC');

select pg_temp.login('a0000000-0000-0000-0000-000000000002');
select is(public.save_document_type('11111111-1111-1111-1111-111111111111', 'DNI', false), null, 'Coordinación no configura los tipos');

select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select isnt(public.save_document_type('11111111-1111-1111-1111-111111111111', 'DNI o credencial', false), null, 'Dirección crea un tipo administrativo');
select throws_ok($$ select public.save_document_type('11111111-1111-1111-1111-111111111111', 'dni o credencial', true) $$,
                 'P0001', 'Ya hay un tipo de documento con ese nombre.', 'No se repite el nombre de un tipo');

reset role;
select is(pg_temp.audits('document_type_changed', 'a0000000-0000-0000-0000-000000000001'), 1, 'Crear el tipo queda en la auditoría');

-- ---------------------------------------------------------------------------
-- Subir al bucket
-- ---------------------------------------------------------------------------
select lives_ok($$ select pg_temp.upload('a0000000-0000-0000-0000-000000000004', 'd1000000-0000-0000-0000-000000000001') $$,
                'La profesional del equipo sube un archivo del paciente');
select lives_ok($$ select pg_temp.upload('a0000000-0000-0000-0000-000000000003', 'd1000000-0000-0000-0000-000000000002') $$,
                'Recepción sube un archivo del paciente');
select throws_ok($$ select pg_temp.upload('a0000000-0000-0000-0000-000000000005', 'd1000000-0000-0000-0000-000000000003') $$,
                 '42501', null, 'Una profesional fuera del equipo no sube archivos del paciente');
select throws_ok($$ select pg_temp.upload('b0000000-0000-0000-0000-000000000001', 'd1000000-0000-0000-0000-000000000004') $$,
                 '42501', null, 'Dirección de otra institución no sube archivos a un paciente de A');
select throws_ok($$ select pg_temp.login('a0000000-0000-0000-0000-000000000004');
                    insert into storage.objects (bucket_id, name, owner_id, metadata)
                    values ('patient-documents', '11111111-1111-1111-1111-111111111111/cualquier-cosa.pdf', 'a0000000-0000-0000-0000-000000000004',
                            '{"mimetype":"application/pdf","size":10}') $$,
                 '42501', null, 'No se sube a una ruta que no sea institución/paciente/documento');

-- ---------------------------------------------------------------------------
-- Registrar
-- ---------------------------------------------------------------------------
select ok(pg_temp.register('a0000000-0000-0000-0000-000000000004', 'd1000000-0000-0000-0000-000000000001', 'Estudio'),
          'La profesional registra un estudio (de la HC)');
select is(pg_temp.register('a0000000-0000-0000-0000-000000000003', 'd1000000-0000-0000-0000-000000000002', 'Estudio'), false,
          'Recepción no registra un documento de la HC');
reset role;
select is(pg_temp.audits('access_denied', 'a0000000-0000-0000-0000-000000000003'), 1, 'El intento de Recepción queda como acceso denegado');
select throws_ok($$ select pg_temp.register('a0000000-0000-0000-0000-000000000003', 'd1000000-0000-0000-0000-000000000002', 'DNI o credencial', current_date + 400) $$,
                 'P0001', 'La fecha del documento no puede ser posterior a hoy.', 'La fecha del documento no puede ser futura');
select ok(pg_temp.register('a0000000-0000-0000-0000-000000000003', 'd1000000-0000-0000-0000-000000000002', 'DNI o credencial'),
          'Recepción registra un documento administrativo');

select lives_ok($$ select pg_temp.upload('a0000000-0000-0000-0000-000000000003', 'd1000000-0000-0000-0000-000000000005') $$, 'Recepción sube otro archivo');
select throws_ok($$ select pg_temp.register('a0000000-0000-0000-0000-000000000004', 'd1000000-0000-0000-0000-000000000005', 'Estudio') $$,
                 'P0001', 'No encontramos el archivo. Subilo de nuevo.', 'Nadie registra un archivo que subió otra persona');
select throws_ok($$ select pg_temp.register('a0000000-0000-0000-0000-000000000004', 'd1000000-0000-0000-0000-000000000009', 'Estudio') $$,
                 'P0001', 'No encontramos el archivo. Subilo de nuevo.', 'No se registra un documento sin archivo');

reset role;
select is((select mime_type || ' ' || size_bytes from public.patient_document where id = 'd1000000-0000-0000-0000-000000000001'),
          'application/pdf 1234', 'El tipo de archivo y el tamaño los toma el servidor del archivo subido');

-- ---------------------------------------------------------------------------
-- Quién ve qué
-- ---------------------------------------------------------------------------
select is(pg_temp.visible('a0000000-0000-0000-0000-000000000004'), 2, 'La profesional del equipo ve los dos documentos');
select is(pg_temp.visible('a0000000-0000-0000-0000-000000000003'), 1, 'Recepción ve solo el administrativo');
select is(pg_temp.visible('a0000000-0000-0000-0000-000000000006'), 1, 'Administración ve solo el administrativo');
select is(pg_temp.visible('a0000000-0000-0000-0000-000000000005'), 0, 'Una profesional fuera del equipo no ve ninguno');
select is(pg_temp.visible('b0000000-0000-0000-0000-000000000001'), 0, 'Dirección de otra institución no ve ninguno');

select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select is(public.hidden_clinical_document_count('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001'), 1,
          'A Recepción se le avisa que hay un documento de la HC que no puede ver');

-- ---------------------------------------------------------------------------
-- Abrir: pase de dos minutos y auditoría
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000002');
select is((select count(*)::int from storage.objects where bucket_id = 'patient-documents'), 0,
          'Sin pase, ni Coordinación ve los archivos del bucket');

select pg_temp.login('a0000000-0000-0000-0000-000000000004');
select is(public.open_patient_document('11111111-1111-1111-1111-111111111111', 'd1000000-0000-0000-0000-000000000001'),
          pg_temp.path('d1000000-0000-0000-0000-000000000001'), 'La profesional abre el estudio');
select is((select count(*)::int from storage.objects where bucket_id = 'patient-documents'), 1,
          'Con el pase ve ese archivo y ningún otro');

select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select is(public.open_patient_document('11111111-1111-1111-1111-111111111111', 'd1000000-0000-0000-0000-000000000001'), null,
          'Recepción no abre un documento de la HC');
select isnt(public.open_patient_document('11111111-1111-1111-1111-111111111111', 'd1000000-0000-0000-0000-000000000002'), null,
            'Recepción abre el administrativo');

reset role;
select results_eq(
  $$ select a.code, l.user_id::text from public.audit_log l join public.audit_action a on a.id = l.action_id
     where a.code in ('document_viewed', 'access_denied') and l.details ? 'document_id' order by a.code $$,
  $$ values ('access_denied', 'a0000000-0000-0000-0000-000000000003'), ('document_viewed', 'a0000000-0000-0000-0000-000000000004') $$,
  'Abrir el de la HC queda en la auditoría, el intento de Recepción como acceso denegado, y el administrativo no se registra'
);

-- ---------------------------------------------------------------------------
-- Anular
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000002');
select is(public.void_patient_document('11111111-1111-1111-1111-111111111111', 'd1000000-0000-0000-0000-000000000002', 'Error'), false,
          'Coordinación no anula lo que no subió');
select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select ok(public.void_patient_document('11111111-1111-1111-1111-111111111111', 'd1000000-0000-0000-0000-000000000002', 'Era de otro paciente'),
          'Quien lo subió lo anula con motivo');

reset role;
select throws_ok($$ update public.patient_document set title = 'Otro' where id = 'd1000000-0000-0000-0000-000000000002' $$,
                 '42501', null, 'Un documento anulado no se modifica, ni desde la base');
select throws_ok($$ delete from public.patient_document where id = 'd1000000-0000-0000-0000-000000000001' $$,
                 null, null, 'Un documento no se borra');

select * from finish();
rollback;
