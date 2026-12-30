-- Tests de internación: camas, ingreso, prórroga y egreso (flujos 11, 12 y 13; reglas 1, 2, 3, 6, 7 y 10).
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(31);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'direccion.a@ronda.test', '{"full_name":"Dirección A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'admin.a@ronda.test',     '{"full_name":"Administración A"}'),
  ('a0000000-0000-0000-0000-000000000006', 'recep.a@ronda.test',     '{"full_name":"Recepción A"}'),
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
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000006'::uuid, 'reception'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000007'::uuid, 'nursing'),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid, 'director')
) as t(i, u, r);

insert into public.site (id, institution_id, name) values ('50000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Sede');
insert into public.payer (id, institution_id, name, kind) values
  ('80000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'OSEP', 'social_security');
insert into public.patient (id, institution_id, first_name, last_name, document_type, document_number, birth_date, status_id)
select v.id, '11111111-1111-1111-1111-111111111111', v.fn, 'Prueba', 'dni', v.doc, '1990-01-01',
       (select id from public.patient_status where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'in_treatment')
from (values ('70000000-0000-0000-0000-000000000001'::uuid, 'Ana', '30111222'),
             ('70000000-0000-0000-0000-000000000002'::uuid, 'Bruno', '30111223')) v(id, fn, doc);
insert into public.patient_coverage (institution_id, patient_id, payer_id, member_number, valid_from)
values ('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '80000000-0000-0000-0000-000000000001', '1', '2025-01-01');

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
create function pg_temp.v(p text) returns uuid language sql as $$ select nullif(current_setting('test.' || p, true), '')::uuid; $$;

-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.save_room('11111111-1111-1111-1111-111111111111', '50000000-0000-0000-0000-000000000001', 'Habitación 1') $$,
                 'P0001', 'Tu institución no tiene activo el módulo Internación.', 'Sin el módulo no hay camas');
reset role;
select private.activate_module('11111111-1111-1111-1111-111111111111', 'inpatient');

select pg_temp.login('a0000000-0000-0000-0000-000000000006');
select is(public.save_room('11111111-1111-1111-1111-111111111111', '50000000-0000-0000-0000-000000000001', 'Habitación 1'), null, 'Recepción no carga habitaciones');

select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select set_config('test.room', public.save_room('11111111-1111-1111-1111-111111111111', '50000000-0000-0000-0000-000000000001', 'Habitación 1')::text, true);
select set_config('test.bed1', public.save_bed('11111111-1111-1111-1111-111111111111', pg_temp.v('room'), 'Cama A')::text, true);
select set_config('test.bed2', public.save_bed('11111111-1111-1111-1111-111111111111', pg_temp.v('room'), 'Cama B')::text, true);
select isnt(pg_temp.v('bed2'), null, 'Administración carga una habitación con dos camas');

-- Ingreso hace 10 días con 12 autorizados.
select set_config('test.adm', public.admit_patient('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.v('bed1'),
                  'Descompensación', 12, 'voluntary', null, now() - interval '10 days')::text, true);
select isnt(pg_temp.v('adm'), null, 'Registra el ingreso');
select throws_ok($$ select public.admit_patient('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000002', pg_temp.v('bed1'), 'Otro') $$,
                 'P0001', 'Esa cama está ocupada: elegí otra.', 'Una cama ocupada no se asigna');
select throws_ok($$ select public.admit_patient('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.v('bed2'), 'Otro') $$,
                 'P0001', 'El paciente ya está internado.', 'No hay dos internaciones abiertas');
reset role;
select results_eq($$ select elapsed, authorized, remaining, warning from private.admission_days(pg_temp.v('adm')) $$,
                  $$ values (10, 12, 2, 'warning') $$, 'Quedan 2 de 12 días: aviso');
select is(private.patient_modality('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', private.local_today()), 'inpatient',
          'La modalidad pasa a Internación');
select is(private.patient_modality('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', private.local_today() - 30), 'outpatient',
          'Antes del ingreso era Ambulatorio');

select pg_temp.login('a0000000-0000-0000-0000-000000000003');
-- Bruno, urgencia sin días: pendiente de autorización. Sin cobertura no se marca pendiente (se acuerda con el paciente).
select set_config('test.adm2', public.admit_patient('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000002', pg_temp.v('bed2'), 'Urgencia')::text, true);
reset role;
select is((select warning from private.admission_days(pg_temp.v('adm2'))), 'pending', 'Sin días cargados, figura pendiente');

-- Avisos para el Panel de turnos: Ana con aviso (2 de 12), Bruno pendiente.
select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select is(public.inpatient_alerts('11111111-1111-1111-1111-111111111111'), '{"warning": 1, "exceeded": 0, "pending": 1}'::jsonb,
          'Administración ve cuántas internaciones tienen aviso o están pendientes');
select pg_temp.login('a0000000-0000-0000-0000-000000000006');
select is(public.inpatient_alerts('11111111-1111-1111-1111-111111111111'), null, 'Recepción no ve los avisos de internación');
select pg_temp.login('b0000000-0000-0000-0000-000000000001');
select is(public.inpatient_alerts('11111111-1111-1111-1111-111111111111'), null, 'Dirección de B no ve los avisos de A');
reset role;

-- Enfermería ve a los internados y su HC.
select pg_temp.login('a0000000-0000-0000-0000-000000000007');
select is((select count(*)::integer from public.patient), 2, 'Enfermería ve a los pacientes internados');
select ok(private.can_read_clinical_notes('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001'), 'Y su historia clínica');
select is(jsonb_array_length(public.bed_map('11111111-1111-1111-1111-111111111111')), 2, 'Ve el mapa de camas');

-- No se libera una cama por la puerta de atrás.
reset role;
select throws_ok($$ update public.bed_occupancy set ended_at = now(), end_reason = 'discharge' where bed_id = pg_temp.v('bed1') $$,
                 '42501', 'La cama se libera registrando el egreso o el cambio de cama.', 'La cama no se libera sin egreso');

-- No se dan turnos ambulatorios a un internado.
insert into public.professional (id, institution_id, first_name, last_name, discipline_id)
select '60000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Laura', 'Funes',
       (select id from public.discipline where institution_id = '11111111-1111-1111-1111-111111111111' limit 1);
select throws_ok($$ insert into public.appointment (institution_id, patient_id, professional_id, site_id, session_type_id, starts_at, ends_at)
                    select '11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001',
                           '50000000-0000-0000-0000-000000000001', (select id from public.session_type where institution_id = '11111111-1111-1111-1111-111111111111' limit 1),
                           now() + interval '1 day', now() + interval '1 day 45 minutes' $$,
                 'P0001', 'El paciente está internado: no se le dan turnos ambulatorios. Se agendan después del egreso.', 'Internado, sin turnos ambulatorios');

-- Prórroga.
select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.request_admission_extension('11111111-1111-1111-1111-111111111111', pg_temp.v('adm'), 7, ' ') $$,
                 'P0001', 'Escribí el motivo clínico de la prórroga.', 'La prórroga pide motivo clínico');
select set_config('test.ext', public.request_admission_extension('11111111-1111-1111-1111-111111111111', pg_temp.v('adm'), 7, 'Persiste el riesgo')::text, true);
select ok(public.respond_admission_extension('11111111-1111-1111-1111-111111111111', pg_temp.v('ext'), true, 5), 'Se aprueban 5 días');
reset role;
select results_eq($$ select authorized, remaining, warning from private.admission_days(pg_temp.v('adm')) $$,
                  $$ values (17, 7, 'ok') $$, 'Se suman los días y vuelve a verde');

-- Cambio de cama: Enfermería puede.
select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select set_config('test.bed3', public.save_bed('11111111-1111-1111-1111-111111111111', pg_temp.v('room'), 'Cama C')::text, true);
select pg_temp.login('a0000000-0000-0000-0000-000000000007');
select ok(public.transfer_bed('11111111-1111-1111-1111-111111111111', pg_temp.v('adm'), pg_temp.v('bed3')), 'Enfermería cambia de cama');
select is(public.discharge_patient('11111111-1111-1111-1111-111111111111', pg_temp.v('adm'), 'medical', 'Alta'), null, 'Enfermería no registra un alta médica');

-- Egreso.
select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select is(public.discharge_patient('11111111-1111-1111-1111-111111111111', pg_temp.v('adm'), 'medical', 'Mejoría sostenida') ->> 'draftNotes', '0',
          'Registra el egreso y devuelve lo pendiente');
reset role;
select results_eq($$ select end_reason from public.bed_occupancy where admission_id = pg_temp.v('adm') order by started_at $$,
                  $$ values ('transfer'), ('discharge') $$, 'Las ocupaciones se cierran y quedan en el historial');
select is((select count(*)::integer from public.bed_occupancy where bed_id = pg_temp.v('bed3') and ended_at is null), 0, 'La cama queda libre');
select ok(not private.is_nursing_inpatient('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001'), 'Enfermería deja de ver su HC');
select is(private.patient_inpatient_days('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', date_trunc('month', now() - interval '10 days')::date)
          + case when date_trunc('month', now() - interval '10 days') <> date_trunc('month', now())
                 then private.patient_inpatient_days('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', date_trunc('month', now())::date) else 0 end,
          10, 'Se facturan 10 días: cuenta el de ingreso, no el de egreso');
select is((select count(*)::integer from public.audit_log l join public.audit_action a on a.id = l.action_id
           where l.institution_id = '11111111-1111-1111-1111-111111111111' and a.code in ('patient_admitted', 'bed_transfer', 'admission_extension', 'patient_discharged')), 6,
          'Ingresos, cambio de cama, prórroga y egreso quedan en la auditoría');

-- Aislamiento.
select pg_temp.login('b0000000-0000-0000-0000-000000000001');
select is((select count(*)::integer from public.admission) + (select count(*)::integer from public.bed_occupancy) + (select count(*)::integer from public.room), 0,
          'Dirección de B no ve las internaciones ni las camas de A');
select is(public.bed_map('11111111-1111-1111-1111-111111111111'), null, 'Ni el mapa de camas');

select * from finish();
rollback;
