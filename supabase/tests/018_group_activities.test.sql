-- Tests de actividades grupales y encuentros (flujo 09; reglas 1, 2, 3, 5, 6 y 7).
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(30);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'direccion.a@ronda.test', '{"full_name":"Dirección A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'admin.a@ronda.test',     '{"full_name":"Administración A"}'),
  ('a0000000-0000-0000-0000-000000000004', 'coord.grupo@ronda.test', '{"full_name":"Coordina el grupo"}'),
  ('a0000000-0000-0000-0000-000000000005', 'prof2.a@ronda.test',     '{"full_name":"Profesional dos"}'),
  ('a0000000-0000-0000-0000-000000000006', 'recep.a@ronda.test',     '{"full_name":"Recepción A"}'),
  ('b0000000-0000-0000-0000-000000000001', 'direccion.b@ronda.test', '{"full_name":"Dirección B"}');

insert into public.institution (id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Institución A'),
  ('22222222-2222-2222-2222-222222222222', 'Institución B');

insert into public.membership (id, institution_id, user_id, role_id)
select m, i, u, (select id from public.role where code = r)
from (values
  ('c0000000-0000-0000-0000-000000000001'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000001'::uuid, 'director'),
  ('c0000000-0000-0000-0000-000000000003'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'administration'),
  ('c0000000-0000-0000-0000-000000000004'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000004'::uuid, 'professional'),
  ('c0000000-0000-0000-0000-000000000005'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000005'::uuid, 'professional'),
  ('c0000000-0000-0000-0000-000000000006'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000006'::uuid, 'reception'),
  ('c0000000-0000-0000-0000-000000000007'::uuid, '22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid, 'director')
) as t(m, i, u, r);

insert into public.professional (id, institution_id, first_name, last_name, discipline_id, user_id, license_kind, license_province, license_number)
select p.id, '11111111-1111-1111-1111-111111111111', p.first_name, 'Ficticia',
       (select id from public.discipline where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'psychology'),
       p.usr, 'provincial', 'AR-M', p.number
from (values
  ('71000000-0000-0000-0000-000000000001'::uuid, 'Ana', 'a0000000-0000-0000-0000-000000000004'::uuid, '1234'),
  ('71000000-0000-0000-0000-000000000002'::uuid, 'Bea', 'a0000000-0000-0000-0000-000000000005'::uuid, '5678')
) as p(id, first_name, usr, number);

insert into public.patient (id, institution_id, first_name, last_name, document_type, document_number, birth_date, status_id)
select p.id, '11111111-1111-1111-1111-111111111111', p.n, 'Ficticio', 'dni', p.doc, date '1990-01-01',
       (select id from public.patient_status where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'in_treatment')
from (values
  ('61000000-0000-0000-0000-000000000001'::uuid, 'Uno', '30000001'),
  ('61000000-0000-0000-0000-000000000002'::uuid, 'Dos', '30000002'),
  ('61000000-0000-0000-0000-000000000003'::uuid, 'Tres', '30000003')
) as p(id, n, doc);

-- Bea atiende al paciente Dos.
insert into public.care_team_member (institution_id, patient_id, professional_id, team_role, valid_from)
values ('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000002', 'lead', '2026-01-01');

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

select set_config('test.today', private.local_today()::text, true);

create function pg_temp.activity() returns uuid language sql as $$
  select nullif(current_setting('test.activity', true), '')::uuid;
$$;

-- ---------------------------------------------------------------------------
-- Módulo y actividad
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select throws_ok($$ select public.save_group_activity('11111111-1111-1111-1111-111111111111', 'Grupo DBT', '71000000-0000-0000-0000-000000000001') $$,
                 'P0001', 'Tu institución no tiene activo el módulo Grupos y talleres.', 'Sin el módulo no se crean actividades');

reset role;
select private.activate_module('11111111-1111-1111-1111-111111111111', 'groups');

select pg_temp.login('a0000000-0000-0000-0000-000000000006');
select is(public.save_group_activity('11111111-1111-1111-1111-111111111111', 'Grupo DBT', '71000000-0000-0000-0000-000000000001'), null,
          'Recepción no crea actividades');

select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select set_config('test.activity', public.save_group_activity('11111111-1111-1111-1111-111111111111', 'Grupo DBT', '71000000-0000-0000-0000-000000000001',
                  null, 2::smallint, '18:00')::text, true);
select isnt(pg_temp.activity(), null, 'Dirección crea el grupo DBT, coordinado por Ana');

-- ---------------------------------------------------------------------------
-- Inscribir
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000006');
select is(public.enroll_in_group('11111111-1111-1111-1111-111111111111', pg_temp.activity(), '61000000-0000-0000-0000-000000000001'), false,
          'Recepción no inscribe');

select pg_temp.login('a0000000-0000-0000-0000-000000000004');
select throws_like($$ select public.enroll_in_group('11111111-1111-1111-1111-111111111111', pg_temp.activity(), '61000000-0000-0000-0000-000000000001') $$,
                   'No integrás el equipo tratante%', 'La coordinadora no se suma sola al equipo tratante inscribiendo');

select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select ok(public.enroll_in_group('11111111-1111-1111-1111-111111111111', pg_temp.activity(), '61000000-0000-0000-0000-000000000001'), 'Administración inscribe a Uno');
select ok(public.enroll_in_group('11111111-1111-1111-1111-111111111111', pg_temp.activity(), '61000000-0000-0000-0000-000000000002'), 'Administración inscribe a Dos');
select throws_ok($$ select public.enroll_in_group('11111111-1111-1111-1111-111111111111', pg_temp.activity(), '61000000-0000-0000-0000-000000000002') $$,
                 'P0001', 'Ese paciente ya está inscripto en el grupo.', 'No se inscribe dos veces');

reset role;
select is((select count(*)::int from public.care_team_member where professional_id = '71000000-0000-0000-0000-000000000001' and valid_to is null),
          2, 'Inscribir sumó a la coordinadora al equipo tratante de los dos');

-- Ya en el equipo de Uno, la coordinadora puede inscribir; Tres no lo tiene en su equipo.
select pg_temp.login('a0000000-0000-0000-0000-000000000004');
select throws_like($$ select public.enroll_in_group('11111111-1111-1111-1111-111111111111', pg_temp.activity(), '61000000-0000-0000-0000-000000000003') $$,
                   'No integrás el equipo tratante%', 'La coordinadora no inscribe a un paciente de cuyo equipo no forma parte');

-- ---------------------------------------------------------------------------
-- Quién ve qué
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000005');
select is((select count(*)::int from public.group_activity), 1, 'Bea ve el grupo porque atiende a un inscripto');
select is((select count(*)::int from public.group_enrollment), 1, 'Bea ve solo la inscripción de su paciente');

select pg_temp.login('b0000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.group_activity), 0, 'Dirección de otra institución no ve el grupo');
select is((select count(*)::int from public.group_enrollment), 0, 'Ni sus inscriptos');
select is(public.enroll_in_group('11111111-1111-1111-1111-111111111111', pg_temp.activity(), '61000000-0000-0000-0000-000000000003'), false,
          'Ni puede inscribir');

-- ---------------------------------------------------------------------------
-- El encuentro
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select is(public.save_group_session('11111111-1111-1111-1111-111111111111', pg_temp.activity(), current_setting('test.today')::date, 'Tema', null), null,
          'Dirección no toma asistencia');

select pg_temp.login('a0000000-0000-0000-0000-000000000004');
select throws_like($$ select public.save_group_session('11111111-1111-1111-1111-111111111111', pg_temp.activity(), current_setting('test.today')::date, 'Tema', null,
                      array['61000000-0000-0000-0000-000000000003'::uuid]) $$,
                   '%no está inscripto%', 'No se marca la asistencia de alguien no inscripto');

select set_config('test.session', public.save_group_session('11111111-1111-1111-1111-111111111111', pg_temp.activity(), current_setting('test.today')::date, null, null,
                  array['61000000-0000-0000-0000-000000000001'::uuid])::text, true);
select throws_ok($$ select public.sign_group_session('11111111-1111-1111-1111-111111111111', current_setting('test.session')::uuid) $$,
                 'P0001', 'Cargá el tema trabajado antes de firmar.', 'No se firma sin tema');

select lives_ok($$ select public.save_group_session('11111111-1111-1111-1111-111111111111', pg_temp.activity(), current_setting('test.today')::date, 'Regulación emocional', 'Buen clima',
                   array['61000000-0000-0000-0000-000000000001'::uuid]) $$, 'Guarda el tema');
select throws_ok($$ select public.sign_group_session('11111111-1111-1111-1111-111111111111', current_setting('test.session')::uuid) $$,
                 'P0001', 'Falta marcar la asistencia de algún inscripto.', 'No se firma con inscriptos sin marcar');

select lives_ok($$ select public.save_group_session('11111111-1111-1111-1111-111111111111', pg_temp.activity(), current_setting('test.today')::date, 'Regulación emocional', 'Buen clima',
                   array['61000000-0000-0000-0000-000000000001'::uuid], array['61000000-0000-0000-0000-000000000002'::uuid]) $$, 'Marca a Dos ausente');

select pg_temp.login('a0000000-0000-0000-0000-000000000005');
select is((select count(*)::int from public.group_session), 0, 'Bea no ve el tema ni la observación del encuentro');
select is((select count(*)::int from public.attendance), 1, 'Bea ve la asistencia de su paciente');

select pg_temp.login('a0000000-0000-0000-0000-000000000004');
select is(public.sign_group_session('11111111-1111-1111-1111-111111111111', current_setting('test.session')::uuid), 1,
          'La coordinadora firma: una evolución por cada presente');

reset role;
select results_eq(
  $$ select patient_id::text, signed_discipline_name, signed_professional_name, body from public.clinical_note where group_session_id = current_setting('test.session')::uuid $$,
  $$ values ('61000000-0000-0000-0000-000000000001', 'Grupal', 'Ana Ficticia', E'Encuentro grupal: Grupo DBT\nTema: Regulación emocional\n\nBuen clima') $$,
  'La evolución queda en la HC del presente, firmada por la coordinadora, con disciplina Grupal'
);
select is((select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id where a.code = 'group_session_signed'), 1,
          'Firmar el encuentro queda en la auditoría');

select throws_ok($$ update public.group_session set topic = 'Otro' where id = current_setting('test.session')::uuid $$,
                 '42501', null, 'Un encuentro firmado no se modifica, ni desde la base');
select throws_ok($$ update public.attendance set present = true where group_session_id = current_setting('test.session')::uuid $$,
                 '42501', null, 'Ni su asistencia');

select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select is((select count(*)::int from public.clinical_note where group_session_id is not null), 0, 'Administración no ve las evoluciones grupales');

-- ---------------------------------------------------------------------------
-- Baja
-- ---------------------------------------------------------------------------
select ok(public.end_group_enrollment('11111111-1111-1111-1111-111111111111',
          (select id from public.group_enrollment where patient_id = '61000000-0000-0000-0000-000000000002'), 'Terminó el tratamiento'),
          'Administración da de baja a Dos con motivo');

select * from finish();
rollback;
