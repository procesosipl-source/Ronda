-- Tests del importador (flujo 23; reglas 1, 2, 3, 7 y 10). Datos ficticios (regla 8).
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(16);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'direccion.a@ronda.test', '{"full_name":"Dirección A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'admin.a@ronda.test',     '{"full_name":"Administración A"}'),
  ('b0000000-0000-0000-0000-000000000001', 'direccion.b@ronda.test', '{"full_name":"Dirección B"}');

insert into public.institution (id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Institución A'),
  ('22222222-2222-2222-2222-222222222222', 'Institución B');

insert into public.membership (institution_id, user_id, role_id)
select i, u, (select id from public.role where code = r)
from (values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000001'::uuid, 'director'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'administration'),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid, 'director')
) as t(i, u, r);

select private.activate_module('11111111-1111-1111-1111-111111111111', 'coverage');

insert into public.payer (id, institution_id, name, kind, national_code) values
  ('80000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'OSEP', 'social_security', '921001');
insert into public.service (id, institution_id, name, code, unit) values
  ('90000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Consulta', '420101', 'session');

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

create function pg_temp.rows() returns jsonb language sql as $$
  select '[
    {"document_number":"30.111.222","last_name":"Prueba","first_name":"Ana","birth_date":"01/02/1990","payer":"O.S.E.P.","member_number":"A-1","status":"En tratamiento"},
    {"document_number":"30111223","last_name":"Prueba","first_name":"Bruno","birth_date":"1985-05-10","payer":"Obra Social Empleados Publicos","member_number":"B-2","status":"PREADMISON"},
    {"document_number":"30111222","last_name":"Prueba","first_name":"Ana bis","birth_date":"01/02/1990"},
    {"document_number":"123","last_name":"Prueba","first_name":"Carla","birth_date":"31/13/1990"}
  ]'::jsonb;
$$;

-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select is(public.import_patients('11111111-1111-1111-1111-111111111111', 'pacientes.csv', pg_temp.rows(), false), null, 'Administración no corre el importador');

select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select set_config('test.r', public.import_patients('11111111-1111-1111-1111-111111111111', 'pacientes.csv', pg_temp.rows(), true)::text, true);
select is((current_setting('test.r')::jsonb ->> 'applied')::boolean, false, 'Con errores no se carga nada: todo o nada');
select is((select count(*)::integer from public.patient where institution_id = '11111111-1111-1111-1111-111111111111'), 0, 'Ningún paciente quedó a medias');
select results_eq(
  $$ select (r ->> 'row')::int, r ->> 'result', jsonb_array_length(r -> 'problems') from jsonb_array_elements(current_setting('test.r')::jsonb -> 'rows') r $$,
  $$ values (1, 'create', 0), (2, 'error', 2), (3, 'error', 1), (4, 'error', 2) $$,
  'O.S.E.P. se reconoce sola; el resto de los conflictos se reportan por fila');
select is(current_setting('test.r')::jsonb -> 'unmappedPayers', '["Obra Social Empleados Publicos"]'::jsonb, 'Lista las obras sociales sin mapear');
select is(current_setting('test.r')::jsonb -> 'unmappedStatuses', '["PREADMISON"]'::jsonb, 'Y los estados sin mapear');

-- Se mapean y se corrige el origen: sin la fila repetida ni la inválida.
select ok(public.save_import_mapping('11111111-1111-1111-1111-111111111111', 'payer', 'Obra Social Empleados Publicos', '80000000-0000-0000-0000-000000000001'), 'Mapea la obra social');
select ok(public.save_import_mapping('11111111-1111-1111-1111-111111111111', 'status', 'PREADMISON',
          (select id from public.patient_status where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'pre_admission')), 'Mapea el estado');
select set_config('test.r', public.import_patients('11111111-1111-1111-1111-111111111111', 'pacientes.csv',
          jsonb_path_query_array(pg_temp.rows(), '$[0 to 1]'), true)::text, true);
select is((current_setting('test.r')::jsonb ->> 'applied')::boolean, true, 'Sin conflictos, se carga');
select results_eq(
  $$ select p.first_name, s.code, py.name, c.member_number from public.patient p
     join public.patient_status s on s.id = p.status_id
     join public.patient_coverage c on c.patient_id = p.id join public.payer py on py.id = c.payer_id order by 1 $$,
  $$ values ('Ana', 'in_treatment', 'OSEP', 'A-1'), ('Bruno', 'pre_admission', 'OSEP', 'B-2') $$,
  'Los pacientes quedan con su estado y su cobertura mapeados');

select set_config('test.r', public.import_patients('11111111-1111-1111-1111-111111111111', 'pacientes.csv',
          jsonb_path_query_array(pg_temp.rows(), '$[0 to 1]'), true)::text, true);
select is((current_setting('test.r')::jsonb ->> 'existing')::int, 2, 'Es repetible: la segunda corrida saltea los que ya están');
select is((select count(*)::integer from public.patient where institution_id = '11111111-1111-1111-1111-111111111111'), 2, 'Y no duplica');

-- Autorizaciones.
select set_config('test.r', public.import_authorizations('11111111-1111-1111-1111-111111111111', 'autorizaciones.csv', jsonb_build_array(
  jsonb_build_object('document_number', '30111222', 'period', to_char(private.local_today(), 'MM/YYYY'), 'service', '420101', 'status', 'Autorizada', 'quantity', '8', 'expires_on', to_char(private.local_today() + 20, 'DD/MM/YYYY')),
  jsonb_build_object('document_number', '99999999', 'period', to_char(private.local_today(), 'MM/YYYY'), 'service', 'Consulta', 'status', 'Solicitada')
), true)::text, true);
select is((current_setting('test.r')::jsonb ->> 'errors')::int, 1, 'Reporta la autorización de un paciente que no existe');
select set_config('test.r', public.import_authorizations('11111111-1111-1111-1111-111111111111', 'autorizaciones.csv', jsonb_build_array(
  jsonb_build_object('document_number', '30111222', 'period', to_char(private.local_today(), 'MM/YYYY'), 'service', '420101', 'status', 'Autorizada', 'quantity', '8', 'expires_on', to_char(private.local_today() + 20, 'DD/MM/YYYY'))
), true)::text, true);
reset role;
select results_eq($$ select status, quantity, (select reason from public.payer_authorization_history h where h.authorization_id = a.id) from public.payer_authorization a $$,
                  $$ values ('authorized', 8, 'Importado') $$, 'La autorización entra con su estado y el historial dice Importado');
select is((select count(*)::integer from public.import_run), 5, 'Cada corrida queda registrada con su reporte');

select pg_temp.login('b0000000-0000-0000-0000-000000000001');
select is((select count(*)::integer from public.import_run) + (select count(*)::integer from public.import_mapping), 0, 'Dirección de B no ve las corridas ni los mapeos de A');

select * from finish();
rollback;
