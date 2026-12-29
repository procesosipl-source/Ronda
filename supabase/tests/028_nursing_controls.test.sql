-- Tests de los controles de enfermería (flujo 16, ADR 0028; reglas 1, 2, 3, 5, 7, 10 y 11).
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(26);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'direccion.a@ronda.test', '{"full_name":"Dirección A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'admin.a@ronda.test',     '{"full_name":"Administración A"}'),
  ('a0000000-0000-0000-0000-000000000004', 'psiq.a@ronda.test',      '{"full_name":"Psiquiatra A"}'),
  ('a0000000-0000-0000-0000-000000000007', 'enfer.a@ronda.test',     '{"full_name":"Enfermería A"}'),
  ('a0000000-0000-0000-0000-000000000008', 'enfer2.a@ronda.test',    '{"full_name":"Enfermería sin ficha"}'),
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
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000007'::uuid, 'nursing'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000008'::uuid, 'nursing'),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid, 'director')
) as t(i, u, r);

insert into public.site (id, institution_id, name) values ('50000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Sede');
insert into public.professional (id, institution_id, first_name, last_name, discipline_id, user_id)
select v.id, '11111111-1111-1111-1111-111111111111', v.fn, 'Prueba',
       (select id from public.discipline where institution_id = '11111111-1111-1111-1111-111111111111' and code = v.disc), v.u
from (values ('60000000-0000-0000-0000-000000000004'::uuid, 'Pedro', 'psychiatry', 'a0000000-0000-0000-0000-000000000004'::uuid),
             ('60000000-0000-0000-0000-000000000007'::uuid, 'Elena', 'nursing', 'a0000000-0000-0000-0000-000000000007'::uuid)) v(id, fn, disc, u);
insert into public.patient (id, institution_id, first_name, last_name, document_type, document_number, birth_date, status_id)
select v.id, '11111111-1111-1111-1111-111111111111', v.fn, 'Prueba', 'dni', v.doc, '1990-01-01',
       (select id from public.patient_status where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'in_treatment')
from (values ('70000000-0000-0000-0000-000000000001'::uuid, 'Ana', '30111222'),
             ('70000000-0000-0000-0000-000000000002'::uuid, 'Bruno', '30111223')) v(id, fn, doc);
insert into public.care_team_member (institution_id, patient_id, professional_id, team_role, valid_from)
values ('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000004', 'treating', current_date - 30);

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
create function pg_temp.v(p text) returns uuid language sql as $$ select nullif(current_setting('test.' || p, true), '')::uuid; $$;

select private.activate_module('11111111-1111-1111-1111-111111111111', 'inpatient');
select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select set_config('test.room', public.save_room('11111111-1111-1111-1111-111111111111', '50000000-0000-0000-0000-000000000001', 'Habitación 1')::text, true);
select set_config('test.bed', public.save_bed('11111111-1111-1111-1111-111111111111', pg_temp.v('room'), 'Cama A')::text, true);
select set_config('test.adm', public.admit_patient('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.v('bed'), 'Descompensación', 10)::text, true);

-- ---------------------------------------------------------------------------
reset role;
select is((select count(*)::integer from public.vital_sign_range where institution_id = '22222222-2222-2222-2222-222222222222'), 5,
          'Cada institución nace con los rangos de alerta');

select pg_temp.login('a0000000-0000-0000-0000-000000000007');
select throws_ok($$ select public.record_nursing_control('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', 120, 80) $$,
                 'P0001', 'Tu institución no tiene activo el módulo Medicación.', 'Sin el módulo no hay controles');
reset role;
select private.activate_module('11111111-1111-1111-1111-111111111111', 'medication');

-- Quién registra.
select pg_temp.login('a0000000-0000-0000-0000-000000000007');
select is(public.record_nursing_control('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000002', 120, 80), null,
          'Con un paciente que no está internado se rechaza');
reset role;
select ok(exists (select 1 from public.audit_log where institution_id = '11111111-1111-1111-1111-111111111111' and entity = 'nursing_control' and action_id = (select id from public.audit_action where code = 'access_denied')), 'Y queda como acceso denegado');
select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select is(public.record_nursing_control('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', 120, 80), null, 'Administración no registra controles');
select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select is(public.record_nursing_control('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', 120, 80), null, 'Dirección tampoco: lo registra Enfermería');
select pg_temp.login('a0000000-0000-0000-0000-000000000008');
select throws_ok($$ select public.record_nursing_control('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', 120, 80) $$,
                 'P0001', 'Tu usuario no tiene ficha de profesional: pedile a Dirección que la cargue para poder firmar controles.',
                 'Sin ficha de profesional no se firma');

-- Validaciones.
select pg_temp.login('a0000000-0000-0000-0000-000000000007');
select throws_ok($$ select public.record_nursing_control('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001') $$,
                 'P0001', 'Cargá al menos un signo vital o la nota.', 'Un control vacío se rechaza');
select throws_ok($$ select public.record_nursing_control('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', 120) $$,
                 'P0001', 'Cargá la tensión arterial completa, por ejemplo 120/80.', 'La tensión va completa');
select throws_ok($$ select public.record_nursing_control('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', 80, 120) $$,
                 'P0001', 'La tensión máxima tiene que ser mayor que la mínima.', 'La máxima es mayor que la mínima');
select throws_ok($$ select public.record_nursing_control('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', 120, 80, null, null, null, null, now() + interval '1 hour') $$,
                 'P0001', 'La hora del control no puede ser futura.', 'La hora no es futura');

-- Un control normal.
select set_config('test.c1', (public.record_nursing_control('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001',
                  120, 80, 36.5, 78, 97, 'Durmió bien, cenó completo.') ->> 'noteId'), true);
reset role;
select results_eq($$ select signed_discipline_name, signed_professional_name, body like E'Control de enfermería · %\nTA 120/80 · Temperatura 36,5 °C · FC 78 · Saturación 97 %\n\nDurmió bien, cenó completo.'
                     from public.clinical_note where id = pg_temp.v('c1') $$,
                  $$ values ('Enfermería', 'Elena Prueba', true) $$, 'El control es una evolución firmada de Enfermería, con los signos en el texto');
select ok((select content_hash = private.clinical_note_hash(id, patient_id, professional_id, session_date, signed_at, body) from public.clinical_note where id = pg_temp.v('c1')),
          'Con su huella');
select is((select out_of_range from public.nursing_control where clinical_note_id = pg_temp.v('c1')), '{}'::text[], 'Sin valores fuera de rango');

-- Fuera de rango.
select pg_temp.login('a0000000-0000-0000-0000-000000000007');
select is(public.record_nursing_control('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', null, null, 38.5, 80, 88) -> 'outOfRange',
          '["temperature", "spo2"]'::jsonb, 'Marca la temperatura y la saturación fuera de rango');
reset role;
select is((select count(*)::integer from public.audit_log where institution_id = '11111111-1111-1111-1111-111111111111' and action_id = (select id from public.audit_action where code = 'vital_sign_alert')), 1,
          'El aviso queda en la auditoría');
select throws_ok($$ update public.clinical_note set body = 'otro' where id = pg_temp.v('c1') $$, null, null, 'El control firmado no se modifica');
select throws_ok($$ update public.nursing_control set temperature = 36 where clinical_note_id = pg_temp.v('c1') $$, '42501', null, 'Ni sus signos vitales');

-- Adenda al propio control.
select pg_temp.login('a0000000-0000-0000-0000-000000000007');
select isnt(public.save_clinical_note_addendum_draft('11111111-1111-1111-1111-111111111111', pg_temp.v('c1'), 'Corrijo: cenó la mitad.'), null,
            'Enfermería agrega una adenda a su control');

-- Quién ve.
select is(jsonb_array_length(public.nursing_overview('11111111-1111-1111-1111-111111111111') -> 'patients' -> 0 -> 'alerts'), 1, 'La guardia ve el control fuera de rango');
select pg_temp.login('a0000000-0000-0000-0000-000000000004');
select is(jsonb_array_length(public.patient_nursing_controls('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001') -> 'controls'), 2,
          'El equipo tratante ve los controles');
select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select is((select count(*)::integer from public.nursing_control) + coalesce(jsonb_array_length(public.patient_nursing_controls('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001') -> 'controls'), 0),
          0, 'Administración no ve los controles');
select pg_temp.login('b0000000-0000-0000-0000-000000000001');
select is((select count(*)::integer from public.nursing_control), 0, 'Dirección de B no ve los controles de A');

-- Rangos: Dirección.
select pg_temp.login('a0000000-0000-0000-0000-000000000007');
select ok(not public.save_vital_sign_range('11111111-1111-1111-1111-111111111111', 'temperature', 35, 39), 'Enfermería no cambia los rangos');
select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select ok(public.save_vital_sign_range('11111111-1111-1111-1111-111111111111', 'temperature', 35, 39), 'Dirección cambia los rangos');

-- Después del egreso, no.
select public.discharge_patient('11111111-1111-1111-1111-111111111111', pg_temp.v('adm'), 'medical', 'Mejoría');
select pg_temp.login('a0000000-0000-0000-0000-000000000007');
select is(public.record_nursing_control('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', 120, 80), null, 'Después del egreso no se registran controles');

select * from finish();
rollback;
