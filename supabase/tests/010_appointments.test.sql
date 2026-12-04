-- Tests de turnos y turnos recurrentes (flujos 04 y 05, reglas 1, 2, 3, 6 y 7).
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(33);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'admin.a@ronda.test',     '{"full_name":"Administración A"}'),
  ('a0000000-0000-0000-0000-000000000002', 'recepcion.a@ronda.test', '{"full_name":"Recepción A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'prof.a@ronda.test',      '{"full_name":"Profesional A"}'),
  ('b0000000-0000-0000-0000-000000000001', 'coord.b@ronda.test',     '{"full_name":"Coordinación B"}');

insert into public.institution (id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Institución A'),
  ('22222222-2222-2222-2222-222222222222', 'Institución B');

-- Sin los feriados precargados: las fechas de estos tests son relativas y no deben caer en uno (los feriados se prueban en 011).
update public.holiday set deleted_at = now();

insert into public.site (id, institution_id, name) values
  ('51000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Sede A1'),
  ('51000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Sede A2');

insert into public.membership (institution_id, user_id, role_id)
select i, u, (select id from public.role where code = r)
from (values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000001'::uuid, 'administration'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000002'::uuid, 'reception'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'professional'),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid, 'coordinator')
) as t(i, u, r);

-- P: con usuario (Profesional A) y horario los lunes de 9 a 12 en la Sede A1. Q: sin usuario ni horarios.
insert into public.professional (id, institution_id, first_name, last_name, discipline_id, user_id)
select p.id, '11111111-1111-1111-1111-111111111111', p.first_name, 'Ficticio',
       (select id from public.discipline where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'psychology'), p.user_id
from (values
  ('71000000-0000-0000-0000-000000000001'::uuid, 'Pe', 'a0000000-0000-0000-0000-000000000003'::uuid),
  ('71000000-0000-0000-0000-000000000002'::uuid, 'Cu', null::uuid)
) as p(id, first_name, user_id);

insert into public.schedule_template (institution_id, professional_id, site_id, weekday, start_time, end_time, valid_from)
values ('11111111-1111-1111-1111-111111111111', '71000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 1, '09:00', '12:00', '2026-01-01');

-- Pacientes: X y Z en Preadmisión; Y de Alta.
insert into public.patient (id, institution_id, first_name, last_name, document_type, document_number, birth_date, status_id)
select p.id, '11111111-1111-1111-1111-111111111111', p.first_name, 'Ficticio', 'dni', p.doc, date '1990-01-01',
       (select id from public.patient_status where institution_id = '11111111-1111-1111-1111-111111111111' and code = p.status)
from (values
  ('61000000-0000-0000-0000-000000000001'::uuid, 'Equis', '30000001', 'pre_admission'),
  ('61000000-0000-0000-0000-000000000002'::uuid, 'Ye',    '30000002', 'discharged'),
  ('61000000-0000-0000-0000-000000000003'::uuid, 'Zeta',  '30000003', 'pre_admission')
) as p(id, first_name, doc, status);

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

-- Un lunes a una hora dada, dos semanas adelante (así los tests no vencen). Hora de Mendoza.
create function pg_temp.monday_at(p_time time, p_weeks integer default 0) returns timestamptz language sql as $$
  select ((date_trunc('week', (now() at time zone 'America/Argentina/Mendoza') + interval '14 days')::date
           + make_interval(weeks => p_weeks)) + p_time) at time zone 'America/Argentina/Mendoza';
$$;

create function pg_temp.session_type() returns uuid language sql as $$
  select id from public.session_type where institution_id = '11111111-1111-1111-1111-111111111111' and name = 'Terapia individual';
$$;

create function pg_temp.book(p_patient uuid, p_professional uuid, p_starts timestamptz, p_site uuid default null, p_reason text default null)
returns uuid language sql as $$
  select public.create_appointment('11111111-1111-1111-1111-111111111111', p_patient, p_professional, pg_temp.session_type(), p_starts, p_site, p_reason);
$$;

select is(
  (select count(*)::int from public.session_type where institution_id = '11111111-1111-1111-1111-111111111111'),
  7,
  'Una institución nueva arranca con los siete tipos de sesión de la lista'
);

select is(
  (select string_agg(name, ', ' order by sort_order) from public.patient_status
   where institution_id = '11111111-1111-1111-1111-111111111111' and not allows_appointments),
  'Alta, Baja',
  'Alta y Baja no permiten dar turnos (y se puede configurar)'
);

-- ---------------------------------------------------------------------------
-- Turno simple
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000002');

select isnt(
  pg_temp.book('61000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', pg_temp.monday_at('09:00')),
  null,
  'Recepción da un turno en un horario del profesional'
);

select results_eq(
  $$ select ends_at - starts_at, is_overbook, site_id, status from public.appointment $$,
  $$ values (interval '45 minutes', false, '51000000-0000-0000-0000-000000000001'::uuid, 'scheduled') $$,
  'Dura lo que dice la institución, no es sobreturno, va en la sede del horario y queda Programado'
);

select is(
  (select team_role from public.care_team_member where patient_id = '61000000-0000-0000-0000-000000000001' and valid_to is null),
  'treating',
  'El profesional quedó sumado al equipo tratante como Tratante'
);

select throws_ok(
  $$ select pg_temp.book('61000000-0000-0000-0000-000000000003', '71000000-0000-0000-0000-000000000001', pg_temp.monday_at('09:30')) $$,
  'P0001', 'Ese horario ya está ocupado.',
  'No se da un turno que se pisa con otro del mismo profesional'
);

select throws_ok(
  $$ select pg_temp.book('61000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000002', pg_temp.monday_at('09:15'),
                         '51000000-0000-0000-0000-000000000002') $$,
  'P0001', 'El paciente ya tiene un turno a esa hora, con Pe Ficticio.',
  'El paciente no tiene dos turnos a la vez'
);

select throws_ok(
  $$ select pg_temp.book('61000000-0000-0000-0000-000000000003', '71000000-0000-0000-0000-000000000002', pg_temp.monday_at('15:00')) $$,
  'P0001', 'Está fuera de los horarios del profesional: elegí la sede del sobreturno.',
  'Un sobreturno pide la sede'
);

select isnt(
  pg_temp.book('61000000-0000-0000-0000-000000000003', '71000000-0000-0000-0000-000000000002', pg_temp.monday_at('15:00'),
               '51000000-0000-0000-0000-000000000002', 'Urgencia'),
  null,
  'Fuera de horario se permite como sobreturno'
);

select results_eq(
  $$ select is_overbook, overbook_reason from public.appointment where professional_id = '71000000-0000-0000-0000-000000000002' $$,
  $$ values (true, 'Urgencia') $$,
  'El sobreturno queda marcado, con su motivo'
);

select throws_ok(
  $$ select pg_temp.book('61000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000001', pg_temp.monday_at('10:30')) $$,
  'P0001', 'El paciente está en Alta: en ese estado no se le dan turnos.',
  'No se le dan turnos a un paciente de Alta'
);

select throws_ok(
  $$ select pg_temp.book('61000000-0000-0000-0000-000000000003', '71000000-0000-0000-0000-000000000001', now() - interval '1 hour') $$,
  'P0001', 'No se puede dar un turno en un horario que ya pasó.',
  'No se dan turnos en el pasado'
);

select is(
  (select string_agg(to_char(start_time, 'HH24:MI'), ' ' order by start_time)
   from public.professional_availability('11111111-1111-1111-1111-111111111111', '71000000-0000-0000-0000-000000000001',
        (pg_temp.monday_at('00:00') at time zone 'America/Argentina/Mendoza')::date,
        (pg_temp.monday_at('00:00') at time zone 'America/Argentina/Mendoza')::date)),
  '09:45 10:30 11:15',
  'La agenda ya no ofrece el horario tomado'
);

-- ---------------------------------------------------------------------------
-- Turnos recurrentes
-- ---------------------------------------------------------------------------
create temp table series_result (result jsonb);
grant all on series_result to authenticated;

insert into series_result
select public.create_appointment_series('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000003',
  '71000000-0000-0000-0000-000000000001', pg_temp.session_type(), pg_temp.monday_at('09:00'), 1,
  (pg_temp.monday_at('09:00', 3) at time zone 'America/Argentina/Mendoza')::date);

select is(
  (select (result ->> 'created')::int || ' creados, ' || jsonb_array_length(result -> 'skipped') || ' salteado' from series_result),
  '3 creados, 1 salteado',
  'Una serie semanal de 4 lunes crea los libres y saltea el ocupado'
);

select is(
  (select result -> 'skipped' -> 0 ->> 'reason' from series_result),
  'Ese horario ya está ocupado.',
  'Y dice por qué no se pudo dar ese'
);

select is(
  (select count(*)::int from public.appointment where series_id = (select (result ->> 'series_id')::uuid from series_result)),
  3,
  'Los turnos creados quedan vinculados a la serie'
);

select isnt(
  public.create_appointment_series('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000003',
    '71000000-0000-0000-0000-000000000001', pg_temp.session_type(), pg_temp.monday_at('10:30'), 2,
    (pg_temp.monday_at('10:30', 4) at time zone 'America/Argentina/Mendoza')::date) -> 'created',
  null,
  'Una serie cada 2 semanas también se puede dar'
);

select is(
  (select count(*)::int from public.appointment where patient_id = '61000000-0000-0000-0000-000000000003' and starts_at::time = (pg_temp.monday_at('10:30'))::time),
  3,
  'Cada 2 semanas en 4 semanas son 3 turnos (semanas 0, 2 y 4)'
);

select throws_ok(
  format($$ select public.create_appointment_series('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000003',
            '71000000-0000-0000-0000-000000000001', %L, %L, 1, %L) $$,
         pg_temp.session_type(), pg_temp.monday_at('09:00'), (pg_temp.monday_at('09:00', 3) at time zone 'America/Argentina/Mendoza')::date),
  'P0001', 'No se pudo dar ningún turno de la serie: Ese horario ya está ocupado.',
  'Si no se puede dar ninguno, la serie no se crea'
);

select throws_ok(
  format($$ select public.create_appointment_series('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000003',
            '71000000-0000-0000-0000-000000000001', %L, %L, 1, %L) $$,
         pg_temp.session_type(), pg_temp.monday_at('11:15'), (pg_temp.monday_at('11:15', 60) at time zone 'America/Argentina/Mendoza')::date),
  'P0001', 'Una serie dura como máximo 12 meses.',
  'Una serie dura como máximo 12 meses'
);

-- ---------------------------------------------------------------------------
-- El profesional en su propia agenda
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000003');

select throws_ok(
  $$ select pg_temp.book('61000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000001', pg_temp.monday_at('11:15')) $$,
  'P0001', 'El paciente está en Alta: en ese estado no se le dan turnos.',
  'El profesional tampoco le da turnos a un paciente de Alta'
);

reset role;
update public.patient set status_id = (select id from public.patient_status where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'admission')
where id = '61000000-0000-0000-0000-000000000002';
select pg_temp.login('a0000000-0000-0000-0000-000000000003');

select throws_ok(
  $$ select pg_temp.book('61000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000001', pg_temp.monday_at('11:15')) $$,
  'P0001', 'No integrás el equipo tratante de este paciente. Pedile a Coordinación o a Recepción que le den el turno: así quedás sumado al equipo.',
  'Un profesional no se suma solo a un equipo dándose un turno'
);

select isnt(
  pg_temp.book('61000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', pg_temp.monday_at('11:15')),
  null,
  'El profesional da turnos en su agenda a pacientes de su equipo'
);

select is(
  pg_temp.book('61000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000002', pg_temp.monday_at('11:15', 1), '51000000-0000-0000-0000-000000000001'),
  null,
  'El profesional no da turnos en la agenda de otro'
);

select is(
  (select count(*)::int from public.appointment where professional_id = '71000000-0000-0000-0000-000000000002'),
  1,
  'Ve el sobreturno de otro profesional solo porque el paciente es de su equipo'
);

select throws_ok(
  $$ insert into public.appointment (institution_id, patient_id, professional_id, site_id, session_type_id, starts_at, ends_at)
     values ('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001',
             '51000000-0000-0000-0000-000000000001', pg_temp.session_type(), now() + interval '30 days', now() + interval '30 days 1 hour') $$,
  '42501', null,
  'Nadie crea turnos directo en la tabla: se usa la función'
);

select throws_ok(
  $$ delete from public.appointment $$,
  '42501', null,
  'Nadie borra turnos'
);

reset role;

select is(
  (select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id where a.code = 'appointment_created'),
  3,
  'Cada turno suelto queda en la auditoría'
);

select is(
  (select details ->> 'origin' from public.audit_log l join public.audit_action a on a.id = l.action_id
   where a.code = 'care_team_member_added' order by l.occurred_at limit 1),
  'Se sumó al darle un turno',
  'La auditoría dice que el profesional entró al equipo por un turno'
);

-- ---------------------------------------------------------------------------
-- Tipos de sesión y aislamiento
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000002');

select throws_ok(
  $$ insert into public.session_type (institution_id, name) values ('11111111-1111-1111-1111-111111111111', 'Taller') $$,
  '42501', null,
  'Recepción no cambia los tipos de sesión'
);

select pg_temp.login('a0000000-0000-0000-0000-000000000001');

select lives_ok(
  $$ insert into public.session_type (institution_id, name) values ('11111111-1111-1111-1111-111111111111', 'Taller') $$,
  'Administración agrega un tipo de sesión'
);

select pg_temp.login('b0000000-0000-0000-0000-000000000001');

select is_empty('select 1 from public.appointment', 'Coordinación de B no ve turnos de A');

select is(
  pg_temp.book('61000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', pg_temp.monday_at('10:30', 1)),
  null,
  'Coordinación de B no da turnos en A'
);

select * from finish();

rollback;
