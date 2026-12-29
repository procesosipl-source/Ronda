-- Tests de autorizaciones (flujo 18; reglas 1, 2, 3, 6, 7 y 10).
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(24);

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
  ('80000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'OSEP', 'social_security');
insert into public.service (id, institution_id, name, unit) values
  ('90000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Consulta', 'session');

-- El mes en curso y sus vecinos, en hora de Mendoza.
select set_config('test.m0', date_trunc('month', private.local_today())::date::text, true);
create function pg_temp.m(p_offset integer) returns date language sql as $$
  select (current_setting('test.m0')::date + make_interval(months => p_offset))::date;
$$;

-- Dos pacientes En tratamiento con OSEP; uno Particular.
insert into public.patient (id, institution_id, first_name, last_name, document_type, document_number, birth_date, status_id)
select v.id, '11111111-1111-1111-1111-111111111111', v.fn, 'Prueba', 'dni', v.doc, '1990-01-01',
       (select id from public.patient_status where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'in_treatment')
from (values ('70000000-0000-0000-0000-000000000001'::uuid, 'Ana', '30111222'),
             ('70000000-0000-0000-0000-000000000002'::uuid, 'Bruno', '30111223'),
             ('70000000-0000-0000-0000-000000000003'::uuid, 'Carla', '30111224')) v(id, fn, doc);
insert into public.patient_coverage (institution_id, patient_id, payer_id, member_number, valid_from)
values ('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '80000000-0000-0000-0000-000000000001', '1', '2025-01-01'),
       ('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000002', '80000000-0000-0000-0000-000000000001', '2', '2025-01-01');
insert into public.patient_coverage (institution_id, patient_id, payer_id, valid_from)
select '11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000003', id, '2025-01-01'
from public.payer where institution_id = '11111111-1111-1111-1111-111111111111' and kind = 'private';

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.request_authorization('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.m(0)) $$,
                 'P0001', 'La prestación da No definido: resolvelo con una regla o una excepción antes de pedir la autorización.',
                 'Con No definido no se pide la autorización');

select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select public.save_coverage_rule('11111111-1111-1111-1111-111111111111', 'any', null, null, 'any', null, 'service', '90000000-0000-0000-0000-000000000001');

select pg_temp.login('a0000000-0000-0000-0000-000000000006');
select is(public.request_authorization('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.m(0)), null,
          'Recepción no pide autorizaciones');

select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select is((public.authorization_board('11111111-1111-1111-1111-111111111111', pg_temp.m(0)) -> 'toRequest' -> 0 ->> 'patientName'), 'Ana Prueba',
          'Antes de pedir, Ana aparece en A pedir');
select is(jsonb_array_length(public.authorization_board('11111111-1111-1111-1111-111111111111', pg_temp.m(0)) -> 'toRequest'), 2,
          'Particular no aparece en A pedir');
select set_config('test.auth', public.request_authorization('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.m(0))::text, true);
select isnt(current_setting('test.auth'), '', 'Administración pide la autorización del mes: la prestación sale de la regla');
select throws_ok($$ select public.request_authorization('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.m(0)) $$,
                 'P0001', 'Ya hay un pedido de esa prestación para ese mes.', 'No se pide dos veces');
select throws_ok($$ select public.request_authorization('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000003', pg_temp.m(0)) $$,
                 'P0001', 'Particular no lleva autorización.', 'Particular no lleva autorización');
select throws_ok($$ select public.request_authorization('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000002', pg_temp.m(4)) $$,
                 'P0001', 'Se puede mirar de 5 meses atrás a 3 adelante.', 'Más de 3 meses adelante, no');
select isnt(public.request_authorization('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000002', pg_temp.m(2)), null,
            'Se puede pedir con anticipación');
select is((public.authorization_board('11111111-1111-1111-1111-111111111111', pg_temp.m(2)) -> 'items' -> 0 ->> 'awaiting')::boolean, false,
          'Un pedido de un mes futuro no cuenta como sin respuesta');

reset role;
select throws_ok($$ update public.payer_authorization set status = 'paid', paid_on = current_date where id = current_setting('test.auth')::uuid $$,
                 '23514', null, 'La base no deja pasar de Solicitada a Cobrada');

select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.respond_authorization('11111111-1111-1111-1111-111111111111', current_setting('test.auth')::uuid, false) $$,
                 'P0001', 'Escribí el motivo del rechazo.', 'Rechazar pide motivo');
select ok(public.respond_authorization('11111111-1111-1111-1111-111111111111', current_setting('test.auth')::uuid, false, null, null, null, 'Falta el resumen de historia clínica'),
          'Registra el rechazo');
select ok(public.rerequest_authorization('11111111-1111-1111-1111-111111111111', current_setting('test.auth')::uuid, 'Se adjuntó el resumen'),
          'Se vuelve a pedir con más respaldo');
select throws_ok($$ select public.respond_authorization('11111111-1111-1111-1111-111111111111', current_setting('test.auth')::uuid, true, null, pg_temp.m(1)) $$,
                 'P0001', 'Cargá la cantidad autorizada.', 'Autorizar pide la cantidad');
select ok(public.respond_authorization('11111111-1111-1111-1111-111111111111', current_setting('test.auth')::uuid, true, 2, private.local_today() + 10, 'OS-555'),
          'Autoriza 2 sesiones');

-- Consumo: 2 atendidos y un ausente (OSEP descuenta el ausente) → 3 de 2, excedida.
reset role;
insert into public.professional (id, institution_id, first_name, last_name, discipline_id)
select '60000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Laura', 'Funes',
       (select id from public.discipline where institution_id = '11111111-1111-1111-1111-111111111111' limit 1);
insert into public.site (id, institution_id, name) values ('50000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Sede');
insert into public.appointment (institution_id, patient_id, professional_id, site_id, session_type_id, starts_at, ends_at, status)
select '11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001',
       '50000000-0000-0000-0000-000000000001',
       (select id from public.session_type where institution_id = '11111111-1111-1111-1111-111111111111' limit 1),
       (pg_temp.m(0)::timestamp + make_interval(hours => 12 + n * 2)) at time zone 'America/Argentina/Mendoza',
       (pg_temp.m(0)::timestamp + make_interval(hours => 13 + n * 2)) at time zone 'America/Argentina/Mendoza',
       s
from (values (0, 'attended'), (1, 'attended'), (2, 'no_show')) v(n, s);

select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select results_eq(
  $$ select (i ->> 'consumed')::int, (i ->> 'exceeded')::boolean, (i ->> 'expiringSoon')::boolean
     from jsonb_array_elements(public.authorization_board('11111111-1111-1111-1111-111111111111', pg_temp.m(0)) -> 'items') i
     where i ->> 'id' = current_setting('test.auth') $$,
  $$ values (3, true, true) $$,
  'Atendidos más ausentes: 3 de 2, marcada como exceso y con aviso de vencimiento');

reset role;
update public.payer set no_show_consumes_authorization = false where id = '80000000-0000-0000-0000-000000000001';
select is(private.authorization_consumed('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '80000000-0000-0000-0000-000000000001', pg_temp.m(0)), 2,
          'Si la obra social no descuenta el ausente, cuentan solo los atendidos');

select results_eq(
  $$ select from_status, to_status, reason from public.payer_authorization_history
     where authorization_id = current_setting('test.auth')::uuid order by changed_at $$,
  $$ values (null::text, 'requested', null::text), ('requested', 'rejected', 'Falta el resumen de historia clínica'),
            ('rejected', 'requested', 'Se adjuntó el resumen'), ('requested', 'authorized', null) $$,
  'Cada cambio de estado queda en el historial con su motivo');
select is((select count(*)::integer from public.audit_log l join public.audit_action a on a.id = l.action_id
           where a.code = 'authorization_status_changed' and l.record_id = current_setting('test.auth')::uuid), 4,
          'Y en la auditoría');

select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.register_authorization_payment('11111111-1111-1111-1111-111111111111', current_setting('test.auth')::uuid, current_date) $$,
                 'P0001', 'El cobro se registra en una autorización Presentada.', 'No se cobra lo que no se presentó');

-- Aislamiento.
select pg_temp.login('b0000000-0000-0000-0000-000000000001');
select is((select count(*)::integer from public.payer_authorization) + (select count(*)::integer from public.payer_authorization_history), 0,
          'Dirección de B no ve las autorizaciones de A');
select is(public.authorization_board('11111111-1111-1111-1111-111111111111', pg_temp.m(0)), null, 'Ni su tablero');
select throws_ok($$ select public.request_authorization('22222222-2222-2222-2222-222222222222', '70000000-0000-0000-0000-000000000001', pg_temp.m(0), '90000000-0000-0000-0000-000000000001') $$,
                 'P0001', 'Ese paciente no existe.', 'Ni pide una autorización con un paciente de A');

select * from finish();
rollback;
