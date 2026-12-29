-- Tests de prefacturación y cierre de período (flujo 19; reglas 1, 2, 3, 6, 7 y 10).
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(26);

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
  ('80000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'PAMI', 'social_security');
insert into public.service (id, institution_id, name, code, unit) values
  ('90000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Consulta', '420101', 'session');

select set_config('test.m0', date_trunc('month', private.local_today())::date::text, true);
create function pg_temp.m(p_offset integer) returns date language sql as $$
  select (current_setting('test.m0')::date + make_interval(months => p_offset))::date;
$$;

-- Ana (OSEP) y Carla (PAMI), En tratamiento.
insert into public.patient (id, institution_id, first_name, last_name, document_type, document_number, birth_date, status_id)
select v.id, '11111111-1111-1111-1111-111111111111', v.fn, 'Prueba', 'dni', v.doc, '1990-01-01',
       (select id from public.patient_status where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'in_treatment')
from (values ('70000000-0000-0000-0000-000000000001'::uuid, 'Ana', '30111222'),
             ('70000000-0000-0000-0000-000000000003'::uuid, 'Carla', '30111224')) v(id, fn, doc);
insert into public.patient_coverage (institution_id, patient_id, payer_id, member_number, valid_from)
values ('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '80000000-0000-0000-0000-000000000001', 'A-1', '2025-01-01'),
       ('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000003', '80000000-0000-0000-0000-000000000002', 'C-3', '2025-01-01');

-- Dos sesiones atendidas de Ana el mes pasado.
insert into public.professional (id, institution_id, first_name, last_name, discipline_id)
select '60000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Laura', 'Funes',
       (select id from public.discipline where institution_id = '11111111-1111-1111-1111-111111111111' limit 1);
insert into public.site (id, institution_id, name) values ('50000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Sede');
insert into public.appointment (id, institution_id, patient_id, professional_id, site_id, session_type_id, starts_at, ends_at, status)
select v.id, '11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001',
       '50000000-0000-0000-0000-000000000001',
       (select id from public.session_type where institution_id = '11111111-1111-1111-1111-111111111111' limit 1),
       (pg_temp.m(-1)::timestamp + make_interval(days => v.d, hours => 10)) at time zone 'America/Argentina/Mendoza',
       (pg_temp.m(-1)::timestamp + make_interval(days => v.d, hours => 11)) at time zone 'America/Argentina/Mendoza',
       'attended'
from (values ('40000000-0000-0000-0000-000000000001'::uuid, 3), ('40000000-0000-0000-0000-000000000002'::uuid, 10)) v(id, d);

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

create function pg_temp.preview(p_period date) returns jsonb language sql as $$
  select public.billing_preview('11111111-1111-1111-1111-111111111111', p_period);
$$;

-- Regla: OSEP → Consulta. Precio de Consulta para OSEP: 15.000.
select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select public.save_coverage_rule('11111111-1111-1111-1111-111111111111', 'equals', '80000000-0000-0000-0000-000000000001', null, 'any', null, 'service', '90000000-0000-0000-0000-000000000001');
select public.set_price('11111111-1111-1111-1111-111111111111', '90000000-0000-0000-0000-000000000001', '80000000-0000-0000-0000-000000000001', 15000, '2025-01-01');

-- Autorización de Ana del mes pasado, autorizada.
select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select set_config('test.auth', public.request_authorization('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.m(-1))::text, true);
select public.respond_authorization('11111111-1111-1111-1111-111111111111', current_setting('test.auth')::uuid, true, 4, pg_temp.m(0));

-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000006');
select is(pg_temp.preview(pg_temp.m(-1)), null, 'Recepción no ve la prefacturación');

select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select is(pg_temp.preview(pg_temp.m(-1)) ->> 'state', 'ended', 'El mes pasado figura como terminado, sin cerrar');
select results_eq(
  $$ select l ->> 'patientName', l ->> 'payerName', (l ->> 'quantity')::numeric, (l ->> 'amount')::numeric, l ->> 'problem'
     from jsonb_array_elements(pg_temp.preview(pg_temp.m(-1)) -> 'lines') l order by 1 $$,
  $$ values ('Ana Prueba', 'OSEP', 2::numeric, 30000::numeric, null::text), ('Carla Prueba', 'PAMI', 0::numeric, 0::numeric, 'undefined') $$,
  'Ana: 2 sesiones a 15.000. Carla (PAMI) da No definido');
select throws_ok($$ select public.close_billing_period('11111111-1111-1111-1111-111111111111', pg_temp.m(-1)) $$,
                 'P0001', 'No se puede cerrar: hay 1 paciente(s) para resolver (No definido, sin precio o sin cobertura).',
                 'Con No definido el cierre se bloquea');
select throws_ok($$ select public.close_billing_period('11111111-1111-1111-1111-111111111111', pg_temp.m(0)) $$,
                 'P0001', 'Un mes se cierra cuando terminó.', 'El mes en curso no se cierra');
select is(pg_temp.preview(pg_temp.m(1)) ->> 'state', 'estimate', 'Un mes futuro es una estimación');
select throws_ok($$ select public.record_billing_export('11111111-1111-1111-1111-111111111111', pg_temp.m(1)) $$,
                 'P0001', 'Una estimación no se exporta: no es una prefacturación.', 'La estimación no se exporta');

-- Se resuelve Carla con una excepción (sin sesiones: no factura nada) y se cierra.
select public.set_coverage_exception('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000003', '90000000-0000-0000-0000-000000000001',
                                     'Acordado con PAMI', pg_temp.m(-1));
select is(jsonb_array_length(pg_temp.preview(pg_temp.m(-1)) -> 'lines'), 1, 'Resuelta y sin sesiones, Carla no tiene nada que facturar');
select ok(public.record_billing_export('11111111-1111-1111-1111-111111111111', pg_temp.m(-1), '80000000-0000-0000-0000-000000000001'), 'Exporta la de OSEP');
select is(public.close_billing_period('11111111-1111-1111-1111-111111111111', pg_temp.m(-1)),
          '{"patients": 1, "total": 30000.00, "submittedAuthorizations": 1}'::jsonb, 'Cierra el mes: 1 paciente, $30.000, 1 autorización presentada');
select is((select status from public.payer_authorization where id = current_setting('test.auth')::uuid), 'submitted', 'Cerrar es presentar');
select throws_ok($$ select public.close_billing_period('11111111-1111-1111-1111-111111111111', pg_temp.m(-1)) $$,
                 'P0001', 'Ese mes ya está cerrado.', 'No se cierra dos veces');

reset role;
select is((select count(*)::integer from public.billing_snapshot_line), 1, 'Queda la foto del cierre');
select throws_ok($$ update public.appointment set starts_at = starts_at where id = '40000000-0000-0000-0000-000000000001' $$,
                 '42501', null, 'Los turnos del mes cerrado no se tocan');
select throws_ok($$ update public.billing_snapshot_line set amount = 1 $$, '42501', null, 'La foto no cambia');

select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.set_price('11111111-1111-1111-1111-111111111111', '90000000-0000-0000-0000-000000000001', '80000000-0000-0000-0000-000000000001', 20000, pg_temp.m(-1) + 10) $$,
                 '42501', null, 'Los precios del mes cerrado quedan congelados');
select throws_ok($$ select public.request_authorization('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000003', pg_temp.m(-1)) $$,
                 '42501', null, 'No se registran pedidos nuevos en un mes cerrado');
select ok(public.register_authorization_payment('11111111-1111-1111-1111-111111111111', current_setting('test.auth')::uuid, private.local_today(), 30000),
          'En un mes cerrado sí se registra el cobro');
select is(pg_temp.preview(pg_temp.m(-1)) ->> 'state', 'closed', 'El mes se ve cerrado');
select is((pg_temp.preview(pg_temp.m(-1)) -> 'lines' -> 0 ->> 'amount')::numeric, 30000::numeric, 'Y muestra la foto');

-- Reabrir: solo Dirección, con motivo.
select is(public.reopen_billing_period('11111111-1111-1111-1111-111111111111', pg_temp.m(-1), 'Error'), false, 'Administración no reabre');
select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select throws_ok($$ select public.reopen_billing_period('11111111-1111-1111-1111-111111111111', pg_temp.m(-1), ' ') $$,
                 'P0001', 'Escribí por qué se reabre el período.', 'Reabrir pide motivo');
select ok(public.reopen_billing_period('11111111-1111-1111-1111-111111111111', pg_temp.m(-1), 'Faltó una sesión'), 'Dirección reabre con motivo');
reset role;
select results_eq(
  $$ select a.code from public.audit_log l join public.audit_action a on a.id = l.action_id
     where a.code in ('billing_period_closed', 'billing_period_reopened', 'billing_exported') order by l.occurred_at $$,
  $$ values ('billing_exported'), ('billing_period_closed'), ('billing_period_reopened') $$,
  'Exportar, cerrar y reabrir quedan en la auditoría');

-- Aislamiento.
select pg_temp.login('b0000000-0000-0000-0000-000000000001');
select is((select count(*)::integer from public.billing_period) + (select count(*)::integer from public.billing_period_event)
          + (select count(*)::integer from public.billing_snapshot_line), 0, 'Dirección de B no ve los períodos de A');
select is(pg_temp.preview(pg_temp.m(-1)), null, 'Ni su prefacturación');

select * from finish();
rollback;
