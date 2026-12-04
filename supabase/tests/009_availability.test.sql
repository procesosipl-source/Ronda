-- Tests de la disponibilidad calculada y la duración de los turnos (flujo 04, reglas 2, 3, 7 y 11).
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(19);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'dir.a@ronda.test',       '{"full_name":"Dirección A"}'),
  ('a0000000-0000-0000-0000-000000000002', 'recepcion.a@ronda.test', '{"full_name":"Recepción A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'prof.a@ronda.test',      '{"full_name":"Profesional A"}'),
  ('a0000000-0000-0000-0000-000000000004', 'coord.a@ronda.test',     '{"full_name":"Coordinación A"}'),
  ('b0000000-0000-0000-0000-000000000001', 'coord.b@ronda.test',     '{"full_name":"Coordinación B"}');

insert into public.institution (id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Institución A'),
  ('22222222-2222-2222-2222-222222222222', 'Institución B');

-- Sin los feriados precargados: las fechas de estos tests son relativas y no deben caer en uno (los feriados se prueban en 011).
update public.holiday set deleted_at = now();

insert into public.site (id, institution_id, name) values
  ('51000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Sede A1');

insert into public.membership (institution_id, user_id, role_id)
select i, u, (select id from public.role where code = r)
from (values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000001'::uuid, 'director'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000002'::uuid, 'reception'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'professional'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000004'::uuid, 'coordinator'),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid, 'coordinator')
) as t(i, u, r);

-- Dos profesionales: "Usa" la duración de la institución; "Propia" tiene 60 minutos y es la del usuario Profesional A.
insert into public.professional (id, institution_id, first_name, last_name, discipline_id, appointment_minutes, user_id)
select p.id, '11111111-1111-1111-1111-111111111111', p.first_name, 'Ficticio',
       (select id from public.discipline where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'psychology'),
       p.minutes, p.user_id
from (values
  ('71000000-0000-0000-0000-000000000001'::uuid, 'Usa',    null::integer, null::uuid),
  ('71000000-0000-0000-0000-000000000002'::uuid, 'Propia', 60,            'a0000000-0000-0000-0000-000000000003'::uuid)
) as p(id, first_name, minutes, user_id);

-- Semana del lunes 4 al domingo 10 de enero de 2027.
insert into public.schedule_template (institution_id, professional_id, site_id, weekday, start_time, end_time, valid_from, valid_to)
values
  -- Lunes 9 a 12 y miércoles 9 a 10, siempre vigentes.
  ('11111111-1111-1111-1111-111111111111', '71000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 1, '09:00', '12:00', '2026-12-01', null),
  ('11111111-1111-1111-1111-111111111111', '71000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 3, '09:00', '10:00', '2026-12-01', null),
  -- Martes: dejó de regir el martes 5 (no se incluye ese día).
  ('11111111-1111-1111-1111-111111111111', '71000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 2, '09:00', '12:00', '2026-12-01', '2027-01-05'),
  -- Viernes: empieza a regir el miércoles 6, así que el viernes 8 ya cuenta.
  ('11111111-1111-1111-1111-111111111111', '71000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 5, '14:00', '15:30', '2027-01-06', null),
  ('11111111-1111-1111-1111-111111111111', '71000000-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000001', 1, '09:00', '12:00', '2026-12-01', null);

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

create function pg_temp.slots(p_professional uuid) returns text language sql as $$
  select coalesce(string_agg(to_char(slot_date, 'Dy') || ' ' || to_char(start_time, 'HH24:MI') || '-' || to_char(end_time, 'HH24:MI'), ', ' order by slot_date, start_time), '')
  from public.professional_availability('11111111-1111-1111-1111-111111111111', p_professional, '2027-01-04', '2027-01-10');
$$;

select is(
  (select default_appointment_minutes from public.institution_setting where institution_id = '11111111-1111-1111-1111-111111111111'),
  45,
  'Una institución nueva arranca con turnos de 45 minutos'
);

-- ---------------------------------------------------------------------------
-- Disponibilidad
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000002');

select is(
  pg_temp.slots('71000000-0000-0000-0000-000000000001'),
  'Mon 09:00-09:45, Mon 09:45-10:30, Mon 10:30-11:15, Mon 11:15-12:00, Wed 09:00-09:45, Fri 14:00-14:45, Fri 14:45-15:30',
  'Con la duración de la institución: franjas de 45 minutos según los horarios que rigen cada día'
);

select is(
  pg_temp.slots('71000000-0000-0000-0000-000000000002'),
  'Mon 09:00-10:00, Mon 10:00-11:00, Mon 11:00-12:00',
  'Un profesional con duración propia usa la suya (60 minutos)'
);

select is(
  (select starts_at from public.professional_availability('11111111-1111-1111-1111-111111111111', '71000000-0000-0000-0000-000000000001', '2027-01-04', '2027-01-04') limit 1),
  '2027-01-04 09:00:00-03'::timestamptz,
  'La franja se guarda como instante, en hora de Mendoza'
);

select is(
  (select site_name from public.professional_availability('11111111-1111-1111-1111-111111111111', '71000000-0000-0000-0000-000000000001', '2027-01-04', '2027-01-04') limit 1),
  'Sede A1',
  'Cada franja dice en qué sede es'
);

select throws_ok(
  $$ select * from public.professional_availability('11111111-1111-1111-1111-111111111111', '71000000-0000-0000-0000-000000000001', '2027-01-04', '2027-03-01') $$,
  'P0001', 'Se pueden consultar hasta 6 semanas por vez.',
  'No se consultan más de 6 semanas por vez'
);

select pg_temp.login('a0000000-0000-0000-0000-000000000004');

select isnt(
  pg_temp.slots('71000000-0000-0000-0000-000000000002'),
  '',
  'Coordinación ve la agenda de cualquier profesional'
);

select pg_temp.login('a0000000-0000-0000-0000-000000000003');

select isnt(
  pg_temp.slots('71000000-0000-0000-0000-000000000002'),
  '',
  'Profesional ve su propia agenda'
);

select is(
  pg_temp.slots('71000000-0000-0000-0000-000000000001'),
  '',
  'Profesional no ve la agenda de otro profesional'
);

select pg_temp.login('b0000000-0000-0000-0000-000000000001');

select is(
  pg_temp.slots('71000000-0000-0000-0000-000000000001'),
  '',
  'Coordinación de B no ve la agenda de A'
);

select is_empty('select 1 from public.institution_setting where institution_id = ''11111111-1111-1111-1111-111111111111''',
  'Coordinación de B no ve la configuración de A');

-- ---------------------------------------------------------------------------
-- Cambiar la duración de la institución
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000002');

select ok(
  not public.set_default_appointment_minutes('11111111-1111-1111-1111-111111111111', 30),
  'Recepción no cambia la duración de los turnos'
);

select throws_ok(
  $$ update public.institution_setting set default_appointment_minutes = 30 $$,
  '42501', null,
  'Nadie cambia la configuración directo en la tabla'
);

select pg_temp.login('a0000000-0000-0000-0000-000000000001');

select throws_ok(
  $$ select public.set_default_appointment_minutes('11111111-1111-1111-1111-111111111111', 3) $$,
  'P0001', 'La duración tiene que estar entre 5 y 480 minutos.',
  'La duración tiene un mínimo y un máximo'
);

select ok(
  public.set_default_appointment_minutes('11111111-1111-1111-1111-111111111111', 30),
  'Dirección pasa los turnos a 30 minutos'
);

select is(
  pg_temp.slots('71000000-0000-0000-0000-000000000001'),
  'Mon 09:00-09:30, Mon 09:30-10:00, Mon 10:00-10:30, Mon 10:30-11:00, Mon 11:00-11:30, Mon 11:30-12:00, Wed 09:00-09:30, Wed 09:30-10:00, Fri 14:00-14:30, Fri 14:30-15:00, Fri 15:00-15:30',
  'La agenda cambia al instante, sin regenerar nada'
);

select is(
  pg_temp.slots('71000000-0000-0000-0000-000000000002'),
  'Mon 09:00-10:00, Mon 10:00-11:00, Mon 11:00-12:00',
  'Quien tiene duración propia no cambia'
);

select is_empty(
  $$ select * from public.professional_availability('11111111-1111-1111-1111-111111111111', '71000000-0000-0000-0000-000000000001', '2027-01-09', '2027-01-10') $$,
  'Un fin de semana sin horarios no tiene franjas'
);

reset role;

select is(
  (select details from public.audit_log l join public.audit_action a on a.id = l.action_id where a.code = 'institution_setting_changed' and l.institution_id = '11111111-1111-1111-1111-111111111111'),
  '{"setting": "Duración de los turnos", "before": 45, "after": 30}'::jsonb,
  'El cambio queda en la auditoría, con la duración anterior y la nueva'
);

select * from finish();

rollback;
