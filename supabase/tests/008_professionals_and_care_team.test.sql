-- Tests de profesionales, horarios y equipo tratante (flujos 03 y 21, reglas 2, 3, 6 y 7).
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(45);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'coord.a@ronda.test',     '{"full_name":"Coordinación A"}'),
  ('a0000000-0000-0000-0000-000000000002', 'recepcion.a@ronda.test', '{"full_name":"Recepción A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'prof.a@ronda.test',      '{"full_name":"Profesional A"}'),
  ('a0000000-0000-0000-0000-000000000004', 'dirprof.a@ronda.test',   '{"full_name":"Dirección y Profesional A"}'),
  ('a0000000-0000-0000-0000-000000000005', 'admin.a@ronda.test',     '{"full_name":"Administración A"}'),
  ('b0000000-0000-0000-0000-000000000001', 'coord.b@ronda.test',     '{"full_name":"Coordinación B"}');

insert into public.institution (id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Institución A'),
  ('22222222-2222-2222-2222-222222222222', 'Institución B');

insert into public.site (id, institution_id, name) values
  ('51000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Sede A1'),
  ('51000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Sede A2'),
  ('52000000-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Sede B1');

insert into public.membership (institution_id, user_id, role_id)
select i, u, (select id from public.role where code = r)
from (values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000001'::uuid, 'coordinator'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000002'::uuid, 'reception'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'professional'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000004'::uuid, 'director'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000004'::uuid, 'professional'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000005'::uuid, 'administration'),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid, 'coordinator')
) as t(i, u, r);

-- Dos pacientes en A, cargados directo (como el seed) para no depender de otras funciones.
insert into public.patient (id, institution_id, first_name, last_name, document_type, document_number, birth_date, status_id)
select p.id, '11111111-1111-1111-1111-111111111111', p.first_name, 'Ficticio', 'dni', p.doc, date '1990-01-01',
       (select id from public.patient_status where institution_id = '11111111-1111-1111-1111-111111111111' and is_initial)
from (values
  ('61000000-0000-0000-0000-000000000001'::uuid, 'Uno', '30000001'),
  ('61000000-0000-0000-0000-000000000002'::uuid, 'Dos', '30000002')
) as p(id, first_name, doc);

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

create function pg_temp.discipline(p_code text) returns uuid language sql as $$
  select id from public.discipline where institution_id = '11111111-1111-1111-1111-111111111111' and code = p_code;
$$;

create function pg_temp.today() returns date language sql as $$
  select (now() at time zone 'America/Argentina/Mendoza')::date;
$$;

create function pg_temp.audit_count(p_code text) returns integer language sql as $$
  select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id where a.code = p_code;
$$;

select is(
  (select string_agg(name, ', ' order by sort_order) from public.discipline where institution_id = '11111111-1111-1111-1111-111111111111'),
  'Psicología, Psiquiatría, Trabajo social, Nutrición, Enfermería',
  'Una institución nueva arranca con las cinco disciplinas por defecto'
);

-- ---------------------------------------------------------------------------
-- Profesionales
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000001');

select lives_ok(
  format($$ insert into public.professional (institution_id, first_name, last_name, discipline_id, license_kind, license_province, license_number)
            values ('11111111-1111-1111-1111-111111111111', 'Pía', 'Psicóloga', %L, 'provincial', 'AR-M', '1234'),
                   ('11111111-1111-1111-1111-111111111111', 'Pedro', 'Psiquiatra', %L, 'national', null, '555'),
                   ('11111111-1111-1111-1111-111111111111', 'Dora', 'Directora', %L, null, null, null) $$,
         pg_temp.discipline('psychology'), pg_temp.discipline('psychiatry'), pg_temp.discipline('psychiatry')),
  'Coordinación carga profesionales, con o sin matrícula'
);

reset role;
create temp table pro as select id, last_name from public.professional;
grant select on pro to authenticated;
select pg_temp.login('a0000000-0000-0000-0000-000000000001');

select throws_ok(
  format($$ insert into public.professional (institution_id, first_name, last_name, discipline_id, license_kind, license_province, license_number)
            values ('11111111-1111-1111-1111-111111111111', 'Otra', 'Persona', %L, 'provincial', 'AR-M', ' 1234 ') $$, pg_temp.discipline('nutrition')),
  '23505', null,
  'La misma matrícula no se carga dos veces en la institución'
);

select throws_ok(
  format($$ insert into public.professional (institution_id, first_name, last_name, discipline_id, license_kind, license_number)
            values ('11111111-1111-1111-1111-111111111111', 'Sin', 'Provincia', %L, 'provincial', '999') $$, pg_temp.discipline('nutrition')),
  '23514', null,
  'Una matrícula provincial lleva la provincia'
);

select throws_ok(
  format($$ insert into public.professional (institution_id, first_name, last_name, discipline_id, license_number)
            values ('11111111-1111-1111-1111-111111111111', 'Sin', 'Tipo', %L, '999') $$, pg_temp.discipline('nutrition')),
  '23514', null,
  'Un número de matrícula sin tipo se rechaza'
);

select throws_ok(
  format($$ insert into public.professional (institution_id, first_name, last_name, discipline_id)
            values ('22222222-2222-2222-2222-222222222222', 'Cruce', 'De institución', %L) $$, pg_temp.discipline('nutrition')),
  '42501', null,
  'Coordinación de A no carga profesionales en B'
);

select throws_ok(
  $$ update public.professional set user_id = 'a0000000-0000-0000-0000-000000000003' $$,
  '42501', null,
  'El usuario vinculado no se cambia directo en la tabla'
);

select throws_ok(
  $$ delete from public.professional $$,
  '42501', null,
  'Nadie borra profesionales: se dan de baja'
);

-- ---------------------------------------------------------------------------
-- Vincular usuarios
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ select public.link_professional_user('11111111-1111-1111-1111-111111111111', (select id from pro where last_name = 'Psicóloga'), 'a0000000-0000-0000-0000-000000000002') $$,
  'P0001', 'Esa persona no tiene el rol Profesional en la institución. Pedile a Dirección que se lo dé.',
  'Solo se vincula a alguien con el rol Profesional'
);

select ok(
  public.link_professional_user('11111111-1111-1111-1111-111111111111', (select id from pro where last_name = 'Psicóloga'), 'a0000000-0000-0000-0000-000000000003'),
  'Coordinación vincula el usuario de la psicóloga'
);

select ok(
  public.link_professional_user('11111111-1111-1111-1111-111111111111', (select id from pro where last_name = 'Directora'), 'a0000000-0000-0000-0000-000000000004'),
  'Y el de quien es Dirección y Profesional a la vez'
);

select throws_ok(
  $$ select public.link_professional_user('11111111-1111-1111-1111-111111111111', (select id from pro where last_name = 'Psiquiatra'), 'a0000000-0000-0000-0000-000000000003') $$,
  'P0001', 'Ese usuario ya está vinculado a otro profesional.',
  'Un usuario es un solo profesional en la institución'
);

select pg_temp.login('a0000000-0000-0000-0000-000000000002');

select ok(
  not public.link_professional_user('11111111-1111-1111-1111-111111111111', (select id from pro where last_name = 'Psiquiatra'), 'a0000000-0000-0000-0000-000000000003'),
  'Recepción no vincula usuarios'
);

select is(
  (select count(*)::int from public.professional),
  3,
  'Recepción ve los profesionales de su institución'
);

-- ---------------------------------------------------------------------------
-- Horarios
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000005');

select isnt(
  public.add_schedule_template('11111111-1111-1111-1111-111111111111', (select id from pro where last_name = 'Psicóloga'),
                               '51000000-0000-0000-0000-000000000001', 1::smallint, '09:00', '13:00'),
  null,
  'Administración carga un horario: lunes de 9 a 13 en la Sede A1'
);

select throws_ok(
  $$ select public.add_schedule_template('11111111-1111-1111-1111-111111111111', (select id from pro where last_name = 'Psicóloga'),
                                         '51000000-0000-0000-0000-000000000002', 1::smallint, '12:00', '15:00') $$,
  'P0001', 'Se superpone con el horario de 09:00 a 13:00 en Sede A1.',
  'No se superponen franjas del mismo día, aunque sean en otra sede'
);

select isnt(
  public.add_schedule_template('11111111-1111-1111-1111-111111111111', (select id from pro where last_name = 'Psicóloga'),
                               '51000000-0000-0000-0000-000000000002', 1::smallint, '13:00', '17:00'),
  null,
  'Una franja que empieza cuando termina la otra sí se puede'
);

select throws_ok(
  $$ select public.add_schedule_template('11111111-1111-1111-1111-111111111111', (select id from pro where last_name = 'Psicóloga'),
                                         '51000000-0000-0000-0000-000000000001', 2::smallint, '13:00', '09:00') $$,
  'P0001', 'La hora de fin tiene que ser posterior a la de inicio.',
  'La franja termina después de empezar'
);

select throws_ok(
  format($$ select public.add_schedule_template('11111111-1111-1111-1111-111111111111', (select id from pro where last_name = 'Psicóloga'),
                                                '51000000-0000-0000-0000-000000000001', 2::smallint, '09:00', '12:00', %L) $$, pg_temp.today() - 1),
  'P0001', 'Un horario nuevo rige desde hoy o desde una fecha futura.',
  'Un horario nuevo no cambia el pasado'
);

select throws_ok(
  $$ select public.add_schedule_template('11111111-1111-1111-1111-111111111111', (select id from pro where last_name = 'Psicóloga'),
                                         '52000000-0000-0000-0000-000000000001', 2::smallint, '09:00', '12:00') $$,
  'P0001', 'Elegí una sede de la institución.',
  'No se usa una sede de otra institución'
);

select ok(
  public.end_schedule_template('11111111-1111-1111-1111-111111111111',
    (select id from public.schedule_template where start_time = '09:00' and weekday = 1)),
  'Se quita el horario de la mañana'
);

select isnt(
  public.add_schedule_template('11111111-1111-1111-1111-111111111111', (select id from pro where last_name = 'Psicóloga'),
                               '51000000-0000-0000-0000-000000000001', 1::smallint, '08:00', '12:00'),
  null,
  'Quitado el horario, la franja queda libre para uno nuevo'
);

select throws_ok(
  $$ update public.schedule_template set start_time = '07:00' $$,
  '42501', null,
  'Nadie modifica horarios directo en la tabla'
);

select pg_temp.login('a0000000-0000-0000-0000-000000000002');

select is(
  public.add_schedule_template('11111111-1111-1111-1111-111111111111', (select id from pro where last_name = 'Psiquiatra'),
                               '51000000-0000-0000-0000-000000000001', 3::smallint, '09:00', '12:00'),
  null,
  'Recepción no carga horarios'
);

-- ---------------------------------------------------------------------------
-- Equipo tratante
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000003');

select is_empty('select 1 from public.patient', 'Profesional sin equipo no ve ningún paciente');

select is(
  public.add_care_team_member('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001',
                              (select id from pro where last_name = 'Psicóloga'), 'lead'),
  null,
  'Profesional no arma equipos tratantes'
);

select pg_temp.login('a0000000-0000-0000-0000-000000000001');

select isnt(
  public.add_care_team_member('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001',
                              (select id from pro where last_name = 'Psicóloga'), 'lead'),
  null,
  'Coordinación suma a la psicóloga como Profesional a cargo'
);

select throws_ok(
  $$ select public.add_care_team_member('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001',
                                        (select id from pro where last_name = 'Psiquiatra'), 'lead') $$,
  'P0001', 'Ya hay un Profesional a cargo: Pía Psicóloga. Quitalo del equipo antes, o sumá a esta persona con otro rol.',
  'Hay un solo Profesional a cargo'
);

select throws_ok(
  $$ select public.add_care_team_member('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001',
                                        (select id from pro where last_name = 'Psicóloga'), 'treating') $$,
  'P0001', 'Pía Psicóloga ya integra el equipo como Profesional a cargo.',
  'Un profesional está una sola vez en el equipo vigente'
);

select throws_ok(
  format($$ select public.add_care_team_member('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001',
                                               (select id from pro where last_name = 'Psiquiatra'), 'treating', %L) $$, pg_temp.today() + 1),
  'P0001', 'La fecha de inicio no puede ser futura.',
  'No se suma a nadie con fecha futura'
);

select pg_temp.login('a0000000-0000-0000-0000-000000000004');

select throws_ok(
  $$ select public.add_care_team_member('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000002',
                                        (select id from pro where last_name = 'Directora'), 'treating') $$,
  'P0001', 'No podés sumarte a vos a un equipo tratante. Pedíselo a otra persona de Dirección, Coordinación o Administración.',
  'Nadie se suma a sí mismo a un equipo (ni siendo Dirección)'
);

-- ---------------------------------------------------------------------------
-- Qué ve el profesional
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000003');

select results_eq(
  'select first_name from public.patient',
  $$ values ('Uno') $$,
  'Integrando el equipo, la psicóloga ve a ese paciente y solo a él'
);

select is(
  (select count(*)::int from public.search_patients('11111111-1111-1111-1111-111111111111', '')),
  1,
  'La búsqueda le muestra solo a sus pacientes'
);

select is(
  (select count(*)::int from public.care_team_member),
  1,
  'Ve el equipo tratante de su paciente'
);

select is(
  (select count(*)::int from public.patient_status_history),
  0,
  'Ve el historial solo de sus pacientes (estos se cargaron sin historial)'
);

select pg_temp.login('a0000000-0000-0000-0000-000000000005');

select throws_ok(
  $$ update public.professional set deleted_at = now() where id = (select id from pro where last_name = 'Psicóloga') $$,
  'P0001', 'Todavía integra el equipo tratante de 1 paciente(s). Quitalo de esos equipos antes de darlo de baja.',
  'No se da de baja a un profesional que todavía integra equipos'
);

select ok(
  public.end_care_team_member('11111111-1111-1111-1111-111111111111',
    (select id from public.care_team_member where professional_id = (select id from pro where last_name = 'Psicóloga')), 'Terminó el tratamiento'),
  'Administración quita a la psicóloga del equipo'
);

select is(
  (select valid_to from public.care_team_member where professional_id = (select id from pro where last_name = 'Psicóloga')),
  pg_temp.today(),
  'La fila queda, con la vigencia cerrada hoy'
);

select throws_ok(
  $$ delete from public.care_team_member $$,
  '42501', null,
  'Nadie borra integrantes del equipo'
);

select pg_temp.login('a0000000-0000-0000-0000-000000000003');

select is_empty('select 1 from public.patient', 'Fuera del equipo, la psicóloga deja de ver al paciente');

select pg_temp.login('a0000000-0000-0000-0000-000000000005');

select lives_ok(
  $$ update public.professional set deleted_at = now() where id = (select id from pro where last_name = 'Psicóloga') $$,
  'Sin equipos, el profesional se da de baja'
);

select is(
  (select count(*)::int from public.schedule_template where professional_id = (select id from pro where last_name = 'Psicóloga') and valid_to is null),
  0,
  'Al darlo de baja, sus horarios quedan cerrados'
);

reset role;

select is(
  pg_temp.audit_count('care_team_member_added') || ' altas, ' || pg_temp.audit_count('care_team_member_removed') || ' bajas, '
    || pg_temp.audit_count('professional_user_linked') || ' vínculos',
  '1 altas, 1 bajas, 2 vínculos',
  'Las altas y bajas del equipo y los vínculos de usuario quedan en la auditoría'
);

-- ---------------------------------------------------------------------------
-- Aislamiento
-- ---------------------------------------------------------------------------
select pg_temp.login('b0000000-0000-0000-0000-000000000001');

select is_empty(
  $$ select 1 from public.professional union all select 1 from public.schedule_template union all select 1 from public.care_team_member $$,
  'Coordinación de B no ve profesionales, horarios ni equipos de A'
);

select is(
  public.add_care_team_member('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000002',
                              (select id from pro where last_name = 'Psiquiatra'), 'treating'),
  null,
  'Coordinación de B no arma equipos en A'
);

select * from finish();

rollback;
