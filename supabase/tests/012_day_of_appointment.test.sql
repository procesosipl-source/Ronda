-- Tests del día del turno (flujo 05; reglas 1, 2, 3 y 7).
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(27);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000002', 'recepcion.a@ronda.test', '{"full_name":"Recepción A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'prof.a@ronda.test',      '{"full_name":"Profesional A"}'),
  ('b0000000-0000-0000-0000-000000000001', 'coord.b@ronda.test',     '{"full_name":"Coordinación B"}');

insert into public.institution (id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Institución A'),
  ('22222222-2222-2222-2222-222222222222', 'Institución B');

insert into public.site (id, institution_id, name) values
  ('51000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Sede A1');

insert into public.membership (institution_id, user_id, role_id)
select i, u, (select id from public.role where code = r)
from (values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000002'::uuid, 'reception'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'professional'),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid, 'coordinator')
) as t(i, u, r);

insert into public.professional (id, institution_id, first_name, last_name, discipline_id, user_id)
values ('71000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Pe', 'Ficticio',
        (select id from public.discipline where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'psychology'),
        'a0000000-0000-0000-0000-000000000003');

insert into public.patient (id, institution_id, first_name, last_name, document_type, document_number, birth_date, status_id)
select p.id, '11111111-1111-1111-1111-111111111111', p.first_name, 'Ficticio', 'dni', p.doc, date '1990-01-01',
       (select id from public.patient_status where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'admission')
from (values
  ('61000000-0000-0000-0000-000000000001'::uuid, 'Uno',  '30000001'),
  ('61000000-0000-0000-0000-000000000002'::uuid, 'Dos',  '30000002'),
  ('61000000-0000-0000-0000-000000000003'::uuid, 'Tres', '30000003')
) as p(id, first_name, doc);

insert into public.care_team_member (institution_id, patient_id, professional_id, team_role, valid_from)
select '11111111-1111-1111-1111-111111111111', id, '71000000-0000-0000-0000-000000000001', 'treating', '2026-01-01'
from public.patient where institution_id = '11111111-1111-1111-1111-111111111111';

-- Turnos cargados directamente (las funciones no dejan dar turnos en el pasado):
-- T1 hoy a las 00:45 · T2 hoy a las 00:00 (ya pasó: puede quedar ausente) · T3 dentro de una semana.
create function pg_temp.today_at(p_time time, p_days integer default 0) returns timestamptz language sql as $$
  select ((now() at time zone 'America/Argentina/Mendoza')::date + p_days + p_time) at time zone 'America/Argentina/Mendoza';
$$;

insert into public.appointment (id, institution_id, patient_id, professional_id, site_id, session_type_id, starts_at, ends_at)
select t.id, '11111111-1111-1111-1111-111111111111', t.patient, '71000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001',
       (select id from public.session_type where institution_id = '11111111-1111-1111-1111-111111111111' and name = 'Terapia individual'),
       t.starts, t.starts + interval '45 minutes'
from (values
  ('81000000-0000-0000-0000-000000000001'::uuid, '61000000-0000-0000-0000-000000000001'::uuid, pg_temp.today_at('00:45')),
  ('81000000-0000-0000-0000-000000000002'::uuid, '61000000-0000-0000-0000-000000000002'::uuid, pg_temp.today_at('00:00')),
  ('81000000-0000-0000-0000-000000000003'::uuid, '61000000-0000-0000-0000-000000000003'::uuid, pg_temp.today_at('10:00', 7))
) as t(id, patient, starts);

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

create function pg_temp.step(p_appointment uuid, p_step text, p_via text default null) returns boolean language sql as $$
  select public.advance_appointment('11111111-1111-1111-1111-111111111111', p_appointment, p_step, p_via);
$$;

create function pg_temp.undo(p_appointment uuid, p_reason text) returns boolean language sql as $$
  select public.undo_appointment_step('11111111-1111-1111-1111-111111111111', p_appointment, p_reason);
$$;

create function pg_temp.status(p_appointment uuid) returns text language sql as $$
  select status from public.appointment where id = p_appointment;
$$;

-- ---------------------------------------------------------------------------
-- Confirmar y marcar llegada
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000002');

select throws_ok(
  $$ select pg_temp.step('81000000-0000-0000-0000-000000000001', 'confirm') $$,
  'P0001', 'Elegí cómo confirmó: por teléfono, en el mostrador o por WhatsApp.',
  'Confirmar pide de dónde vino la confirmación'
);

select ok(pg_temp.step('81000000-0000-0000-0000-000000000001', 'confirm', 'phone'), 'Recepción confirma un turno por teléfono');

select results_eq(
  $$ select status, confirmed_via, confirmed_at is not null from public.appointment where id = '81000000-0000-0000-0000-000000000001' $$,
  $$ values ('confirmed', 'phone', true) $$,
  'El turno queda Confirmado, con la hora y el medio'
);

select pg_temp.login('a0000000-0000-0000-0000-000000000003');

select is(pg_temp.step('81000000-0000-0000-0000-000000000001', 'arrive'), false, 'El profesional no marca llegadas');

select pg_temp.login('a0000000-0000-0000-0000-000000000002');

select ok(pg_temp.step('81000000-0000-0000-0000-000000000001', 'arrive'), 'Recepción marca la llegada');

select results_eq(
  $$ select status, arrived_at is not null from public.appointment where id = '81000000-0000-0000-0000-000000000001' $$,
  $$ values ('waiting', true) $$,
  'El paciente queda en la sala de espera, con la hora de llegada'
);

select throws_ok(
  $$ select pg_temp.step('81000000-0000-0000-0000-000000000001', 'arrive') $$,
  'P0001', 'Solo se marca la llegada de un turno programado o confirmado.',
  'No se marca dos veces la llegada'
);

select throws_ok(
  $$ select pg_temp.step('81000000-0000-0000-0000-000000000003', 'arrive') $$,
  'P0001', 'La llegada se marca el día del turno.',
  'No se marca la llegada de un turno de otro día'
);

-- ---------------------------------------------------------------------------
-- Hacer pasar, deshacer y finalizar
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000003');

select is(pg_temp.undo('81000000-0000-0000-0000-000000000001', 'Me equivoqué'), false, 'El profesional no deshace una llegada');

select ok(pg_temp.step('81000000-0000-0000-0000-000000000001', 'start'), 'El profesional hace pasar a su paciente');

select throws_ok(
  $$ select pg_temp.undo('81000000-0000-0000-0000-000000000001', '  ') $$,
  'P0001', 'Escribí por qué se deshace.',
  'Deshacer pide motivo'
);

select ok(pg_temp.undo('81000000-0000-0000-0000-000000000001', 'Hice pasar al paciente equivocado'), 'El profesional deshace el "hacer pasar"');

select results_eq(
  $$ select status, started_at is null, arrived_at is not null from public.appointment where id = '81000000-0000-0000-0000-000000000001' $$,
  $$ values ('waiting', true, true) $$,
  'Vuelve a la sala de espera, sin hora de inicio y con la de llegada'
);

select ok(pg_temp.step('81000000-0000-0000-0000-000000000001', 'start'), 'Lo vuelve a hacer pasar');
select ok(pg_temp.step('81000000-0000-0000-0000-000000000001', 'finish'), 'Y finaliza la consulta');

select results_eq(
  $$ select status, finished_at >= started_at, started_at >= arrived_at from public.appointment where id = '81000000-0000-0000-0000-000000000001' $$,
  $$ values ('attended', true, true) $$,
  'Queda Atendido, con las horas en orden'
);

select throws_ok(
  $$ select pg_temp.undo('81000000-0000-0000-0000-000000000001', 'No') $$,
  'P0001', 'Ese turno no tiene un paso para deshacer.',
  'Un turno Atendido no se deshace'
);

-- ---------------------------------------------------------------------------
-- Ausente
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ select pg_temp.step('81000000-0000-0000-0000-000000000003', 'no_show') $$,
  'P0001', 'Todavía no es la hora del turno: no se puede marcar ausente.',
  'No se marca ausente un turno que todavía no empezó'
);

select ok(pg_temp.step('81000000-0000-0000-0000-000000000002', 'no_show'), 'El profesional marca ausente un turno suyo que ya pasó');

select ok(pg_temp.undo('81000000-0000-0000-0000-000000000002', 'Llegó tarde'), 'Se deshace el ausente');

select results_eq(
  $$ select status, no_show_at is null from public.appointment where id = '81000000-0000-0000-0000-000000000002' $$,
  $$ values ('scheduled', true) $$,
  'Vuelve a Programado (no estaba confirmado)'
);

select throws_ok(
  $$ select pg_temp.step('81000000-0000-0000-0000-000000000002', 'start') $$,
  'P0001', 'Solo pasa a consulta un paciente que está en la sala de espera.',
  'No se hace pasar a quien no llegó'
);

-- ---------------------------------------------------------------------------
-- Otra institución y la base sola
-- ---------------------------------------------------------------------------
select pg_temp.login('b0000000-0000-0000-0000-000000000001');

select is(pg_temp.step('81000000-0000-0000-0000-000000000002', 'confirm', 'phone'), false, 'Otra institución no toca turnos de A');
select is(pg_temp.status('81000000-0000-0000-0000-000000000002'), null, 'Ni los ve');

reset role;

select throws_ok(
  $$ update public.appointment set status = 'scheduled' where id = '81000000-0000-0000-0000-000000000001' $$,
  '23514', 'Un turno atendido no puede pasar a programado.',
  'Sin la función de deshacer, la base no deja volver atrás'
);

select is(
  (select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id
   where a.code = 'appointment_status_changed' and l.institution_id = '11111111-1111-1111-1111-111111111111'),
  6,
  'Cada paso queda en la auditoría'
);

select is(
  (select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id
   where a.code = 'appointment_step_undone' and l.institution_id = '11111111-1111-1111-1111-111111111111'
     and l.details ->> 'reason' is not null),
  2,
  'Y cada paso deshecho, con su motivo'
);

select * from finish();
rollback;
