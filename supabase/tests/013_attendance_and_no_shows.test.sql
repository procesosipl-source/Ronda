-- Tests de asistencia y ausentes (flujo 06; reglas 1, 2, 3, 7 y 11).
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(36);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'direccion.a@ronda.test', '{"full_name":"Dirección A"}'),
  ('a0000000-0000-0000-0000-000000000002', 'recepcion.a@ronda.test', '{"full_name":"Recepción A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'prof.a@ronda.test',      '{"full_name":"Profesional A"}'),
  ('b0000000-0000-0000-0000-000000000001', 'coord.b@ronda.test',     '{"full_name":"Coordinación B"}');

insert into public.institution (id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Institución A'),
  ('22222222-2222-2222-2222-222222222222', 'Institución B');

insert into public.site (id, institution_id, name) values
  ('51000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Sede A1'),
  ('52000000-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Sede B1');

insert into public.membership (institution_id, user_id, role_id)
select i, u, (select id from public.role where code = r)
from (values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000001'::uuid, 'director'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000002'::uuid, 'reception'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'professional'),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid, 'coordinator')
) as t(i, u, r);

insert into public.professional (id, institution_id, first_name, last_name, discipline_id, user_id)
select p.id, p.inst, 'Pe', 'Ficticio',
       (select id from public.discipline where institution_id = p.inst and code = 'psychology'), p.usr
from (values
  ('71000000-0000-0000-0000-000000000001'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid),
  ('72000000-0000-0000-0000-000000000001'::uuid, '22222222-2222-2222-2222-222222222222'::uuid, null::uuid)
) as p(id, inst, usr);

insert into public.patient (id, institution_id, first_name, last_name, document_type, document_number, birth_date, status_id)
select p.id, p.inst, 'Pac', 'Ficticio', 'dni', p.doc, date '1990-01-01',
       (select id from public.patient_status where institution_id = p.inst and code = 'admission')
from (values
  ('61000000-0000-0000-0000-000000000001'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, '30000001'),
  ('62000000-0000-0000-0000-000000000001'::uuid, '22222222-2222-2222-2222-222222222222'::uuid, '30000001')
) as p(id, inst, doc);

insert into public.care_team_member (institution_id, patient_id, professional_id, team_role, valid_from) values
  ('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', 'treating', '2026-01-01'),
  ('22222222-2222-2222-2222-222222222222', '62000000-0000-0000-0000-000000000001', '72000000-0000-0000-0000-000000000001', 'treating', '2026-01-01');

-- La institución B cierra el día a las 21:00.
update public.institution_setting set day_close_time = '21:00' where institution_id = '22222222-2222-2222-2222-222222222222';

create function pg_temp.at_local(p_time time, p_days integer default 0) returns timestamptz language sql as $$
  select ((now() at time zone 'America/Argentina/Mendoza')::date + p_days + p_time) at time zone 'America/Argentina/Mendoza';
$$;

-- Turnos cargados directamente (las funciones no dejan dar turnos en el pasado):
--   A1 ayer 10:00 · A2 hoy 00:00 · A3 hoy 23:30 · A4 ayer 11:00, ya atendido · A5 hace 10 días · A6 hoy 01:00
--   B1 hoy 00:00, en la institución B
insert into public.appointment (id, institution_id, patient_id, professional_id, site_id, session_type_id, starts_at, ends_at, status)
select t.id, '11111111-1111-1111-1111-111111111111'::uuid, '61000000-0000-0000-0000-000000000001'::uuid,
       '71000000-0000-0000-0000-000000000001'::uuid, '51000000-0000-0000-0000-000000000001'::uuid,
       (select id from public.session_type where institution_id = '11111111-1111-1111-1111-111111111111' and name = 'Terapia individual'),
       t.starts, t.starts + interval '45 minutes', t.status
from (values
  ('81000000-0000-0000-0000-000000000001'::uuid, pg_temp.at_local('10:00', -1), 'scheduled'),
  ('81000000-0000-0000-0000-000000000002'::uuid, pg_temp.at_local('00:00'),     'confirmed'),
  ('81000000-0000-0000-0000-000000000003'::uuid, pg_temp.at_local('23:30'),     'scheduled'),
  ('81000000-0000-0000-0000-000000000004'::uuid, pg_temp.at_local('11:00', -1), 'attended'),
  ('81000000-0000-0000-0000-000000000005'::uuid, pg_temp.at_local('10:00', -10), 'scheduled'),
  ('81000000-0000-0000-0000-000000000006'::uuid, pg_temp.at_local('01:00'),     'scheduled')
) as t(id, starts, status)
union all
select '82000000-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', '62000000-0000-0000-0000-000000000001',
       '72000000-0000-0000-0000-000000000001', '52000000-0000-0000-0000-000000000001',
       (select id from public.session_type where institution_id = '22222222-2222-2222-2222-222222222222' and name = 'Terapia individual'),
       pg_temp.at_local('00:00'), pg_temp.at_local('00:45'), 'scheduled';

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

create function pg_temp.correct(p_appointment uuid, p_reason text) returns boolean language sql as $$
  select public.correct_no_show('11111111-1111-1111-1111-111111111111', p_appointment, p_reason);
$$;

create function pg_temp.status(p_appointment uuid) returns text language sql as $$
  select status from public.appointment where id = p_appointment;
$$;

-- ---------------------------------------------------------------------------
-- Configuración y reloj
-- ---------------------------------------------------------------------------
select results_eq(
  $$ select day_close_time, no_show_correction_days from public.institution_setting where institution_id = '11111111-1111-1111-1111-111111111111' $$,
  $$ values ('23:00'::time, 7) $$,
  'Cada institución arranca cerrando a las 23:00 y con 7 días para corregir'
);

select is(
  (select count(*)::int from cron.job where jobname = 'ronda-close-day' and schedule = '*/15 * * * *'),
  1,
  'El cierre del día corre solo, cada 15 minutos'
);

select pg_temp.login('a0000000-0000-0000-0000-000000000002');

select throws_ok(
  $$ select private.close_day() $$,
  '42501', null,
  'La aplicación no puede cerrar el día'
);

-- El reloj corre sin nadie conectado.
reset role;
select set_config('request.jwt.claims', '', true);

-- ---------------------------------------------------------------------------
-- Cierre del día a las 22:00: A todavía no cerró, B (21:00) sí
-- ---------------------------------------------------------------------------
select lives_ok($$ select private.close_day(pg_temp.at_local('22:00')) $$, 'Cierre de las 22:00');

select results_eq(
  $$ select id::text, status, no_show_by_system from public.appointment
     where id in ('81000000-0000-0000-0000-000000000001', '81000000-0000-0000-0000-000000000005') order by id $$,
  $$ values ('81000000-0000-0000-0000-000000000001', 'no_show', true), ('81000000-0000-0000-0000-000000000005', 'no_show', true) $$,
  'Los turnos de días anteriores que nadie marcó pasan a Ausente, por el sistema'
);

select is(pg_temp.status('81000000-0000-0000-0000-000000000002'), 'confirmed', 'Un turno de hoy espera a la hora de cierre de su institución');
select is(pg_temp.status('81000000-0000-0000-0000-000000000004'), 'attended', 'Un turno atendido no se toca');
select is(pg_temp.status('82000000-0000-0000-0000-000000000001'), 'no_show', 'La institución que cierra a las 21:00 ya cerró');

-- ---------------------------------------------------------------------------
-- Cierre de las 23:05
-- ---------------------------------------------------------------------------
select lives_ok($$ select private.close_day(pg_temp.at_local('23:05')) $$, 'Cierre de las 23:05');

select results_eq(
  $$ select id::text, status, no_show_by_system, no_show_at is not null from public.appointment
     where id in ('81000000-0000-0000-0000-000000000002', '81000000-0000-0000-0000-000000000006') order by id $$,
  $$ values ('81000000-0000-0000-0000-000000000002', 'no_show', true, true), ('81000000-0000-0000-0000-000000000006', 'no_show', true, true) $$,
  'Pasada la hora de cierre, los turnos de hoy que nadie marcó quedan Ausentes'
);

select is(pg_temp.status('81000000-0000-0000-0000-000000000003'), 'scheduled', 'Un turno que todavía no terminó no se marca');

select is(
  (select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id
   where a.code = 'appointment_status_changed' and l.institution_id = '11111111-1111-1111-1111-111111111111'
     and l.user_id is null and (l.details ->> 'automatic')::boolean),
  4,
  'Cada ausente automático queda en la auditoría, sin usuario (Sistema)'
);

-- ---------------------------------------------------------------------------
-- Deshacer un ausente del sistema el mismo día
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000002');

select ok(
  public.undo_appointment_step('11111111-1111-1111-1111-111111111111', '81000000-0000-0000-0000-000000000006', 'Se reprograma'),
  'Recepción deshace un ausente del sistema marcado hoy'
);

select results_eq(
  $$ select status, no_show_by_system from public.appointment where id = '81000000-0000-0000-0000-000000000006' $$,
  $$ values ('scheduled', false) $$,
  'Vuelve a Programado y deja de figurar como del sistema'
);

-- ---------------------------------------------------------------------------
-- "Corregir: sí vino"
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ select pg_temp.correct('81000000-0000-0000-0000-000000000001', '   ') $$,
  'P0001', 'Escribí por qué se corrige.',
  'Corregir pide motivo'
);

select throws_ok(
  $$ select pg_temp.correct('81000000-0000-0000-0000-000000000005', 'Vino y no lo marcamos') $$,
  'P0001', 'Pasaron más de 7 días desde el turno: ya no se puede corregir.',
  'Pasado el plazo de la institución, no se corrige'
);

select ok(pg_temp.correct('81000000-0000-0000-0000-000000000001', 'Vino y no marcamos la llegada'), 'Recepción corrige un ausente de ayer');

select results_eq(
  $$ select status, no_show_by_system, no_show_corrected_at is not null, no_show_corrected_by::text, no_show_correction_reason
     from public.appointment where id = '81000000-0000-0000-0000-000000000001' $$,
  $$ values ('attended', true, true, 'a0000000-0000-0000-0000-000000000002', 'Vino y no marcamos la llegada') $$,
  'Queda Atendido, con quién, cuándo y por qué se corrigió, y que el ausente lo había puesto el sistema'
);

select throws_ok(
  $$ select pg_temp.correct('81000000-0000-0000-0000-000000000001', 'Otra vez') $$,
  'P0001', 'Solo se corrige un turno ausente.',
  'Un turno ya corregido no se corrige de nuevo'
);

select throws_ok(
  $$ select pg_temp.correct('81000000-0000-0000-0000-000000000003', 'No') $$,
  'P0001', 'Solo se corrige un turno ausente.',
  'Un turno programado no se corrige'
);

select pg_temp.login('a0000000-0000-0000-0000-000000000003');

select ok(pg_temp.correct('81000000-0000-0000-0000-000000000002', 'Lo atendí, se olvidaron de la llegada'), 'El profesional corrige un ausente de su turno');

select pg_temp.login('b0000000-0000-0000-0000-000000000001');

select is(pg_temp.correct('81000000-0000-0000-0000-000000000005', 'Intento'), false, 'Otra institución no corrige ausentes de A');
select is(pg_temp.status('81000000-0000-0000-0000-000000000005'), null, 'Ni ve sus turnos');

-- ---------------------------------------------------------------------------
-- Cambiar la hora de cierre y el plazo: solo Dirección
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000002');

select is(
  public.set_attendance_settings('11111111-1111-1111-1111-111111111111', '22:30', 14),
  false,
  'Recepción no cambia el cierre del día'
);

select pg_temp.login('a0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$ select public.set_attendance_settings('11111111-1111-1111-1111-111111111111', '22:30', 0) $$,
  'P0001', 'El plazo para corregir un ausente tiene que estar entre 1 y 60 días.',
  'El plazo va de 1 a 60 días'
);

select throws_ok(
  $$ select public.set_attendance_settings('11111111-1111-1111-1111-111111111111', '23:00', 7) $$,
  'P0001', 'No hay nada que cambiar.',
  'Sin cambios no guarda'
);

select ok(public.set_attendance_settings('11111111-1111-1111-1111-111111111111', '22:30', 14), 'Dirección cambia el cierre y el plazo');

select results_eq(
  $$ select day_close_time, no_show_correction_days from public.institution_setting where institution_id = '11111111-1111-1111-1111-111111111111' $$,
  $$ values ('22:30'::time, 14) $$,
  'Quedan los valores nuevos'
);

select ok(pg_temp.correct('81000000-0000-0000-0000-000000000005', 'Vino; lo encontramos en la planilla'), 'Con 14 días, el ausente de hace 10 días se corrige');

select pg_temp.login('b0000000-0000-0000-0000-000000000001');

select is(
  public.set_attendance_settings('11111111-1111-1111-1111-111111111111', '20:00', 3),
  false,
  'Otra institución no cambia la configuración de A'
);

reset role;

select results_eq(
  $$ select day_close_time, no_show_correction_days from public.institution_setting where institution_id = '11111111-1111-1111-1111-111111111111' $$,
  $$ values ('22:30'::time, 14) $$,
  'La configuración de A sigue igual'
);

-- ---------------------------------------------------------------------------
-- La base sola y la auditoría
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ update public.appointment set status = 'attended' where id = '82000000-0000-0000-0000-000000000001' $$,
  '23514', 'Un turno ausente no puede pasar a atendido.',
  'Sin la función de corregir, la base no deja pasar un ausente a Atendido'
);

select throws_ok(
  $$ update public.appointment set no_show_correction_reason = 'Otro motivo' where id = '81000000-0000-0000-0000-000000000001' $$,
  '42501', 'La corrección de un ausente no se modifica',
  'La corrección queda fija'
);

select is(
  (select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id
   where a.code = 'no_show_corrected' and l.institution_id = '11111111-1111-1111-1111-111111111111'
     and l.details ->> 'reason' is not null),
  3,
  'Cada corrección queda en la auditoría, con su motivo'
);

select is(
  (select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id
   where a.code = 'institution_setting_changed' and l.institution_id = '11111111-1111-1111-1111-111111111111'
     and l.details -> 'after' ->> 'correction_days' = '14'),
  1,
  'El cambio de configuración queda en la auditoría'
);

select is(
  (select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id
   where a.code = 'access_denied' and l.institution_id = '11111111-1111-1111-1111-111111111111'),
  3,
  'Los intentos sin permiso quedan registrados'
);

select * from finish();
rollback;
