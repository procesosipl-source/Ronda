-- Tests del esquema de medicación versionado, horarios como filas y tomas a demanda (flujo 14, ADR 0002 y 0026;
-- reglas 1, 2, 3, 5, 6, 7 y 10). Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(33);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'direccion.a@ronda.test', '{"full_name":"Dirección A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'admin.a@ronda.test',     '{"full_name":"Administración A"}'),
  ('a0000000-0000-0000-0000-000000000004', 'psiq.a@ronda.test',      '{"full_name":"Psiquiatra A"}'),
  ('a0000000-0000-0000-0000-000000000005', 'psico.a@ronda.test',     '{"full_name":"Psicóloga A"}'),
  ('a0000000-0000-0000-0000-000000000007', 'enfer.a@ronda.test',     '{"full_name":"Enfermería A"}'),
  ('b0000000-0000-0000-0000-000000000001', 'direccion.b@ronda.test', '{"full_name":"Dirección B"}');

insert into public.institution (id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Institución A'),
  ('22222222-2222-2222-2222-222222222222', 'Institución B');

insert into public.membership (institution_id, user_id, role_id)
select i, u, (select id from public.role where code = r)
from (values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000001'::uuid, 'director'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'administration'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000004'::uuid, 'professional'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000005'::uuid, 'professional'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000007'::uuid, 'nursing'),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid, 'director')
) as t(i, u, r);

insert into public.site (id, institution_id, name) values ('50000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Sede');
insert into public.professional (id, institution_id, first_name, last_name, discipline_id, user_id)
select v.id, '11111111-1111-1111-1111-111111111111', v.fn, 'Prueba',
       (select id from public.discipline where institution_id = '11111111-1111-1111-1111-111111111111' and code = v.disc), v.u
from (values ('60000000-0000-0000-0000-000000000004'::uuid, 'Pedro', 'psychiatry', 'a0000000-0000-0000-0000-000000000004'::uuid),
             ('60000000-0000-0000-0000-000000000005'::uuid, 'Pía', 'psychology', 'a0000000-0000-0000-0000-000000000005'::uuid)) v(id, fn, disc, u);
insert into public.patient (id, institution_id, first_name, last_name, document_type, document_number, birth_date, status_id)
values ('70000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Ana', 'Prueba', 'dni', '30111222', '1990-01-01',
        (select id from public.patient_status where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'in_treatment'));
insert into public.care_team_member (institution_id, patient_id, professional_id, team_role, valid_from)
values ('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000004', 'treating', current_date - 30),
       ('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000005', 'lead', current_date - 30);

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
create function pg_temp.v(p text) returns uuid language sql as $$ select nullif(current_setting('test.' || p, true), '')::uuid; $$;
create function pg_temp.vo() returns uuid language sql as $$
  select id from public.medication_route where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'VO';
$$;

-- ---------------------------------------------------------------------------
select is((select count(*)::integer from public.medication_route where institution_id = '22222222-2222-2222-2222-222222222222'), 5,
          'Cada institución nace con las cinco vías');
select ok((select can_prescribe from public.discipline where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'psychiatry'),
          'Psiquiatría indica medicación por defecto');

select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select throws_ok($$ select public.save_medication('11111111-1111-1111-1111-111111111111', 'Sertralina', '50 mg') $$,
                 'P0001', 'Tu institución no tiene activo el módulo Medicación.', 'Sin el módulo no hay medicación');
reset role;
select private.activate_module('11111111-1111-1111-1111-111111111111', 'medication');
select private.activate_module('11111111-1111-1111-1111-111111111111', 'inpatient');

select pg_temp.login('a0000000-0000-0000-0000-000000000007');
select is(public.save_medication('11111111-1111-1111-1111-111111111111', 'Sertralina', '50 mg'), null, 'Enfermería no carga el catálogo');

select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select set_config('test.med', public.save_medication('11111111-1111-1111-1111-111111111111', 'Sertralina', '50 mg')::text, true);
select set_config('test.med2', public.save_medication('11111111-1111-1111-1111-111111111111', 'Clonazepam', '0,5 mg')::text, true);
select isnt(pg_temp.v('med'), null, 'Dirección carga el catálogo');
select throws_ok($$ select public.save_medication('11111111-1111-1111-1111-111111111111', ' sertralina ', '50 MG') $$,
                 'P0001', 'Ese medicamento ya está en el catálogo.', 'No hay medicamentos repetidos');

-- Internación para que Enfermería vea al paciente.
select set_config('test.room', public.save_room('11111111-1111-1111-1111-111111111111', '50000000-0000-0000-0000-000000000001', 'Habitación 1')::text, true);
select set_config('test.bed', public.save_bed('11111111-1111-1111-1111-111111111111', pg_temp.v('room'), 'Cama A')::text, true);
select set_config('test.adm', public.admit_patient('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.v('bed'), 'Descompensación', 10)::text, true);
select throws_ok($$ select public.prescribe_medication('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.v('med'), '1 comprimido', pg_temp.vo(), array['08:00']::time[]) $$,
                 'P0001', 'Elegí el profesional que indica: tiene que ser de una disciplina que indica medicación.', 'Dirección elige quién indica');

-- Quién indica.
select pg_temp.login('a0000000-0000-0000-0000-000000000005');
select is(public.prescribe_medication('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.v('med'), '1 comprimido', pg_temp.vo(), array['08:00']::time[]),
          null, 'Psicología no indica medicación');
select pg_temp.login('a0000000-0000-0000-0000-000000000007');
select is(public.prescribe_medication('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.v('med'), '1 comprimido', pg_temp.vo(), array['08:00']::time[]),
          null, 'Enfermería administra, no indica');
select throws_ok($$ insert into public.medication_order (institution_id, patient_id, medication_id, dose, route_id, prescriber_id, lineage_id, valid_from)
                    values ('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.v('med'), 'x', pg_temp.vo(),
                            '60000000-0000-0000-0000-000000000004', gen_random_uuid(), now()) $$,
                 '42501', null, 'Nadie escribe esquemas directo en la tabla');

select pg_temp.login('a0000000-0000-0000-0000-000000000004');
select set_config('test.o1', public.prescribe_medication('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.v('med'),
                  '1 comprimido', pg_temp.vo(), array['08:00', '20:00']::time[])::text, true);
select results_eq($$ select to_char(time_of_day, 'HH24:MI') from public.medication_order_time where order_id = pg_temp.v('o1') order by 1 $$,
                  $$ values ('08:00'), ('20:00') $$, 'Psiquiatría indica, con un horario por fila');
select is((select admission_id from public.medication_order where id = pg_temp.v('o1')), pg_temp.v('adm'), 'El esquema queda en la internación abierta');

select throws_ok($$ select public.prescribe_medication('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.v('med2'), '1', pg_temp.vo(), '{}', true) $$,
                 'P0001', 'Una toma a demanda necesita su indicación (por ejemplo: ante insomnio).', 'A demanda lleva su indicación');
select throws_ok($$ select public.prescribe_medication('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.v('med2'), '1', pg_temp.vo(), array['22:00']::time[], true, 'Ante insomnio') $$,
                 'P0001', 'Una toma a demanda no lleva horarios.', 'A demanda no lleva horarios');
select throws_ok($$ select public.prescribe_medication('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.v('med2'), '1', pg_temp.vo(), '{}') $$,
                 'P0001', 'Cargá al menos un horario, o marcá la toma como a demanda.', 'Sin horarios ni a demanda, se rechaza');
select set_config('test.prn', public.prescribe_medication('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.v('med2'),
                  '1 comprimido', pg_temp.vo(), '{}', true, 'Ante insomnio')::text, true);
select isnt(pg_temp.v('prn'), null, 'Indica una toma a demanda');

-- Cambiar = versión nueva.
select set_config('test.o2', public.change_medication_order('11111111-1111-1111-1111-111111111111', pg_temp.v('o1'),
                  '2 comprimidos', pg_temp.vo(), array['08:00', '14:00', '20:00']::time[])::text, true);
select results_eq($$ select version, lineage_id = pg_temp.v('o1'), replaces_id = pg_temp.v('o1'), valid_to is null from public.medication_order where id = pg_temp.v('o2') $$,
                  $$ values (2, true, true, true) $$, 'Cambiar crea la versión 2 de la misma indicación');
select results_eq($$ select end_reason, valid_to is not null, dose from public.medication_order where id = pg_temp.v('o1') $$,
                  $$ values ('replaced', true, '1 comprimido') $$, 'La versión 1 queda cerrada y sin cambios');
select throws_ok($$ select public.change_medication_order('11111111-1111-1111-1111-111111111111', pg_temp.v('o1'), '3', pg_temp.vo(), array['08:00']::time[]) $$,
                 'P0001', 'Ese esquema ya está cerrado: no se cambia.', 'Una versión cerrada no se cambia');
reset role;
select ok((select details -> 'before' ->> 'dose' = '1 comprimido' and details -> 'after' ->> 'dose' = '2 comprimidos'
           from public.audit_log where institution_id = '11111111-1111-1111-1111-111111111111' and action_id = (select id from public.audit_action where code = 'medication_changed')), 'La auditoría guarda el antes y el después');
select throws_ok($$ update public.medication_order set dose = 'otra' where id = pg_temp.v('o2') $$,
                 '42501', 'Un esquema no se edita: se cambia y queda una versión nueva.', 'La base impide editar un esquema');
select throws_ok($$ delete from public.medication_order_time where order_id = pg_temp.v('o2') $$,
                 '42501', null, 'Los horarios no se tocan');

-- Quién ve.
select pg_temp.login('a0000000-0000-0000-0000-000000000007');
select is((select count(*)::integer from public.medication_order), 3, 'Enfermería ve los esquemas del internado');
select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select is((select count(*)::integer from public.medication_order), 0, 'Administración no ve los esquemas');
select pg_temp.login('b0000000-0000-0000-0000-000000000001');
select is((select count(*)::integer from public.medication_order) + (select count(*)::integer from public.medication), 0, 'Dirección de B no ve nada de A');
select is(public.prescribe_medication('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.v('med'), '1', pg_temp.vo(), array['08:00']::time[]),
          null, 'Dirección de B no indica en A');
select pg_temp.login('a0000000-0000-0000-0000-000000000004');
select results_eq($$ select (r ->> 'canPrescribe')::boolean, jsonb_array_length(r -> 'orders')
                     from public.patient_medication('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001') r $$,
                  $$ values (true, 3) $$, 'La ficha muestra vigentes y anteriores');

-- Egreso: se suspenden los esquemas de la internación.
select is(public.discharge_preview('11111111-1111-1111-1111-111111111111', pg_temp.v('adm')) ->> 'activeOrders', '2', 'El egreso avisa los esquemas vigentes');
select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select public.discharge_patient('11111111-1111-1111-1111-111111111111', pg_temp.v('adm'), 'medical', 'Mejoría');
select is((select count(*)::integer from public.medication_order where valid_to is null), 0, 'Al egreso no queda ningún esquema vigente');
select is((select end_reason from public.medication_order where id = pg_temp.v('prn')), 'discharge', 'Se cierran con motivo egreso');

-- Ambulatorio: suspender con motivo.
select pg_temp.login('a0000000-0000-0000-0000-000000000004');
select set_config('test.o3', public.prescribe_medication('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.v('med'),
                  '1 comprimido', pg_temp.vo(), array['09:00']::time[])::text, true);
select throws_ok($$ select public.suspend_medication_order('11111111-1111-1111-1111-111111111111', pg_temp.v('o3'), ' ') $$,
                 'P0001', 'Escribí el motivo de la suspensión.', 'Suspender pide motivo');
select ok(public.suspend_medication_order('11111111-1111-1111-1111-111111111111', pg_temp.v('o3'), 'Efectos adversos'), 'Suspende un esquema ambulatorio');
select ok((select end_reason = 'suspended' and admission_id is null from public.medication_order where id = pg_temp.v('o3')), 'Queda cerrado con motivo suspensión');

select * from finish();
rollback;
