-- Tests de reglas de cobertura (flujo 17; reglas 1, 2, 3, 6, 7 y 11).
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(22);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'direccion.a@ronda.test', '{"full_name":"Dirección A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'admin.a@ronda.test',     '{"full_name":"Administración A"}'),
  ('a0000000-0000-0000-0000-000000000006', 'recep.a@ronda.test',     '{"full_name":"Recepción A"}'),
  ('b0000000-0000-0000-0000-000000000001', 'direccion.b@ronda.test', '{"full_name":"Dirección B"}');

insert into public.institution (id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Institución A'),
  ('22222222-2222-2222-2222-222222222222', 'Institución B');

insert into public.membership (institution_id, user_id, role_id)
select i, u, (select id from public.role where code = r)
from (values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000001'::uuid, 'director'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'administration'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000006'::uuid, 'reception'),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid, 'director')
) as t(i, u, r);

select private.activate_module('11111111-1111-1111-1111-111111111111', 'coverage');
select private.activate_module('22222222-2222-2222-2222-222222222222', 'coverage');

insert into public.payer (id, institution_id, name, kind) values
  ('80000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'OSEP', 'social_security'),
  ('80000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'PAMI', 'social_security'),
  ('80000000-0000-0000-0000-000000000009', '22222222-2222-2222-2222-222222222222', 'OSEP B', 'social_security');

insert into public.service (id, institution_id, name, unit) values
  ('90000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Consulta', 'session'),
  ('90000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Módulo intensivo', 'module'),
  ('90000000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'Admisión', 'session'),
  ('90000000-0000-0000-0000-000000000009', '22222222-2222-2222-2222-222222222222', 'Consulta B', 'session');

-- Paciente con OSEP, En tratamiento.
insert into public.patient (id, institution_id, first_name, last_name, document_type, document_number, birth_date, status_id)
select '70000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Ana', 'Prueba', 'dni', '30111222', '1990-01-01',
       (select id from public.patient_status where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'in_treatment');
insert into public.patient_coverage (institution_id, patient_id, payer_id, member_number, valid_from)
values ('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '80000000-0000-0000-0000-000000000001', '123', '2026-01-01');

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

create function pg_temp.st(p_code text) returns uuid language sql as $$
  select id from public.patient_status where institution_id = '11111111-1111-1111-1111-111111111111' and code = p_code;
$$;

create function pg_temp.resolved() returns text language sql as $$
  select coalesce(r.source || ':' || (select name from public.service where id = r.service_id), r.source)
  from private.resolve_coverage('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '2027-01-15') r;
$$;

-- ---------------------------------------------------------------------------
select is(pg_temp.resolved(), 'undefined', 'Sin reglas, la respuesta es No definido');

select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select is(public.save_coverage_rule('11111111-1111-1111-1111-111111111111', 'any', null, null, 'any', null, 'service', '90000000-0000-0000-0000-000000000001'),
          null, 'Administración no edita las reglas');

select pg_temp.login('a0000000-0000-0000-0000-000000000001');
-- Regla 1: PAMI → Módulo intensivo. Regla 2: Admisión (estado) → Admisión. Regla 3: En tratamiento con 2 por semana → Módulo.
select set_config('test.r1', public.save_coverage_rule('11111111-1111-1111-1111-111111111111', 'equals', '80000000-0000-0000-0000-000000000002', null, 'any', null, 'service', '90000000-0000-0000-0000-000000000002')::text, true);
select set_config('test.r2', public.save_coverage_rule('11111111-1111-1111-1111-111111111111', 'any', null, array[pg_temp.st('admission')], 'any', null, 'service', '90000000-0000-0000-0000-000000000003')::text, true);
select set_config('test.r3', public.save_coverage_rule('11111111-1111-1111-1111-111111111111', 'any', null, array[pg_temp.st('in_treatment')], 'outpatient', 2, 'service', '90000000-0000-0000-0000-000000000002')::text, true);
select results_eq($$ select position from public.coverage_rule where deleted_at is null order by position $$, $$ values (1), (2), (3) $$,
                  'Las reglas quedan numeradas en orden');
reset role;
select is(pg_temp.resolved(), 'undefined', 'En tratamiento con 0 turnos por semana no coincide con la regla 3');

reset role;
-- Dos turnos por semana en las 4 semanas anteriores al 15/1.
insert into public.professional (id, institution_id, first_name, last_name, discipline_id)
select '60000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Laura', 'Funes', (select id from public.discipline where institution_id = '11111111-1111-1111-1111-111111111111' limit 1);
insert into public.site (id, institution_id, name) values ('50000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Sede');
insert into public.appointment (institution_id, patient_id, professional_id, site_id, session_type_id, starts_at, ends_at, status)
select '11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001',
       '50000000-0000-0000-0000-000000000001',
       (select id from public.session_type where institution_id = '11111111-1111-1111-1111-111111111111' limit 1),
       d, d + interval '45 minutes', 'attended'
from generate_series(timestamptz '2026-12-21 13:00Z', timestamptz '2027-01-14 13:00Z', interval '3 days 12 hours') d;

select is(private.patient_weekly_frequency('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '2027-01-15'), 2,
          'Ocho turnos en cuatro semanas son dos por semana');
select is(pg_temp.resolved(), 'rule:Módulo intensivo', 'Con dos por semana coincide la regla 3');

-- Cambia a PAMI: gana la regla 1 aunque la 3 también coincide.
update public.patient_coverage set valid_to = '2027-01-10' where payer_id = '80000000-0000-0000-0000-000000000001';
insert into public.patient_coverage (institution_id, patient_id, payer_id, valid_from)
select '11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '80000000-0000-0000-0000-000000000002', '2027-01-10';
select is((select rule_position from private.resolve_coverage('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '2027-01-15')), 1,
          'Gana la primera regla que coincide');
select is((select rule_position from private.resolve_coverage('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '2027-01-05')), 3,
          'En una fecha anterior al cambio de obra social se usa la obra social de ese día');

select pg_temp.login('a0000000-0000-0000-0000-000000000001');
-- Mover la regla 3 arriba de todo.
select ok(public.move_coverage_rule('11111111-1111-1111-1111-111111111111', current_setting('test.r3')::uuid, -1), 'Baja una regla un lugar');
select ok(public.move_coverage_rule('11111111-1111-1111-1111-111111111111', current_setting('test.r3')::uuid, -1), 'Y otro');
select is((select position from public.coverage_rule where id = current_setting('test.r3')::uuid), 1, 'La regla 3 queda primera');
select is(public.move_coverage_rule('11111111-1111-1111-1111-111111111111', current_setting('test.r3')::uuid, -1), false, 'La primera no sube más');

-- Reemplazar: la vieja queda dada de baja y la nueva toma su lugar.
select set_config('test.r3b', public.save_coverage_rule('11111111-1111-1111-1111-111111111111', 'any', null, array[pg_temp.st('in_treatment')], 'outpatient', 3, 'service', '90000000-0000-0000-0000-000000000002', current_setting('test.r3')::uuid)::text, true);
select results_eq(
  $$ select position, replaces_id is not null, deleted_at is null from public.coverage_rule
     where id in (current_setting('test.r3')::uuid, current_setting('test.r3b')::uuid) order by created_at $$,
  $$ values (1, false, false), (1, true, true) $$,
  'Editar una regla la reemplaza en su lugar y la vieja queda en la historia');

reset role;
select throws_ok($$ update public.coverage_rule set min_weekly_frequency = 1 where id = current_setting('test.r3b')::uuid $$,
                 '42501', 'Una regla no se edita: se reemplaza por otra.', 'La base no deja editar una regla');

select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select ok(public.delete_coverage_rule('11111111-1111-1111-1111-111111111111', current_setting('test.r1')::uuid), 'Da de baja una regla');
select results_eq($$ select position from public.coverage_rule where deleted_at is null order by position $$, $$ values (1), (2) $$,
                  'Las de abajo suben un lugar');

-- Excepción: la carga Administración, con motivo.
select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.set_coverage_exception('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001', '  ', '2027-01-01') $$,
                 'P0001', 'Escribí el motivo de la excepción.', 'Sin motivo no hay excepción');
select isnt(public.set_coverage_exception('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001', 'Acordado con la auditoría de PAMI', '2027-01-01'),
            null, 'Administración carga una excepción');
reset role;
select is(pg_temp.resolved(), 'exception:Consulta', 'La excepción gana sobre las reglas');
select is((select count(*)::integer from public.audit_log l join public.audit_action a on a.id = l.action_id where a.code = 'coverage_exception_changed'), 1,
          'La excepción queda en la auditoría');

-- Aislamiento.
select pg_temp.login('b0000000-0000-0000-0000-000000000001');
select is((select count(*)::integer from public.coverage_rule) + (select count(*)::integer from public.coverage_exception), 0,
          'Dirección de B no ve las reglas ni las excepciones de A');
select is(public.patient_service_on('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001'), null,
          'Ni la prestación de un paciente de A');

select * from finish();
rollback;
