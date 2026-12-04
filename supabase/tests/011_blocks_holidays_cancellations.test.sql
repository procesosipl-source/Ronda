-- Tests de bloqueos, feriados, cancelar y reprogramar (flujos 05, 06 y 07; reglas 1, 2, 3, 6 y 7).
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(43);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'admin.a@ronda.test',     '{"full_name":"Administración A"}'),
  ('a0000000-0000-0000-0000-000000000002', 'recepcion.a@ronda.test', '{"full_name":"Recepción A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'prof.a@ronda.test',      '{"full_name":"Profesional A"}'),
  ('b0000000-0000-0000-0000-000000000001', 'coord.b@ronda.test',     '{"full_name":"Coordinación B"}');

insert into public.institution (id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Institución A'),
  ('22222222-2222-2222-2222-222222222222', 'Institución B');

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

-- P: con usuario (Profesional A), lunes de 9 a 12 en la Sede A1. Q: sin usuario, lunes de 9 a 12 en la Sede A2.
insert into public.professional (id, institution_id, first_name, last_name, discipline_id, user_id)
select p.id, '11111111-1111-1111-1111-111111111111', p.first_name, 'Ficticio',
       (select id from public.discipline where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'psychology'), p.user_id
from (values
  ('71000000-0000-0000-0000-000000000001'::uuid, 'Pe', 'a0000000-0000-0000-0000-000000000003'::uuid),
  ('71000000-0000-0000-0000-000000000002'::uuid, 'Cu', null::uuid)
) as p(id, first_name, user_id);

insert into public.schedule_template (institution_id, professional_id, site_id, weekday, start_time, end_time, valid_from) values
  ('11111111-1111-1111-1111-111111111111', '71000000-0000-0000-0000-000000000001', '51000000-0000-0000-0000-000000000001', 1, '09:00', '12:00', '2026-01-01'),
  ('11111111-1111-1111-1111-111111111111', '71000000-0000-0000-0000-000000000002', '51000000-0000-0000-0000-000000000002', 1, '09:00', '12:00', '2026-01-01');

insert into public.patient (id, institution_id, first_name, last_name, document_type, document_number, birth_date, status_id)
select p.id, '11111111-1111-1111-1111-111111111111', p.first_name, 'Ficticio', 'dni', p.doc, date '1990-01-01',
       (select id from public.patient_status where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'pre_admission')
from (values
  ('61000000-0000-0000-0000-000000000001'::uuid, 'Equis', '30000001'),
  ('61000000-0000-0000-0000-000000000002'::uuid, 'Zeta',  '30000002')
) as p(id, first_name, doc);

-- Para que el profesional vea a sus pacientes y pueda operar su agenda.
insert into public.care_team_member (institution_id, patient_id, professional_id, team_role, valid_from)
values ('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', 'lead', '2026-01-01');

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

create function pg_temp.monday_at(p_time time, p_weeks integer default 0) returns timestamptz language sql as $$
  select ((date_trunc('week', (now() at time zone 'America/Argentina/Mendoza') + interval '14 days')::date
           + make_interval(weeks => p_weeks)) + p_time) at time zone 'America/Argentina/Mendoza';
$$;

create function pg_temp.monday(p_weeks integer default 0) returns date language sql as $$
  select (pg_temp.monday_at('00:00', p_weeks) at time zone 'America/Argentina/Mendoza')::date;
$$;

create function pg_temp.book(p_patient uuid, p_professional uuid, p_starts timestamptz) returns uuid language sql as $$
  select public.create_appointment('11111111-1111-1111-1111-111111111111', p_patient, p_professional,
    (select id from public.session_type where institution_id = '11111111-1111-1111-1111-111111111111' and name = 'Terapia individual'),
    p_starts);
$$;

create function pg_temp.audits(p_code text) returns integer language sql as $$
  select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id
  where a.code = p_code and l.institution_id = '11111111-1111-1111-1111-111111111111';
$$;

-- ---------------------------------------------------------------------------
-- Feriados precargados
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.holiday where institution_id = '11111111-1111-1111-1111-111111111111' and origin = 'national'),
  (select count(*)::int from private.national_holidays()),
  'Una institución nueva arranca con los feriados nacionales cargados'
);

select is(
  (select name from public.holiday where institution_id = '11111111-1111-1111-1111-111111111111' and holiday_date = '2027-03-24'),
  'Día Nacional de la Memoria por la Verdad y la Justicia',
  'El 24 de marzo está cargado con su nombre'
);

select is(
  (select count(*)::int from public.holiday where holiday_date = '2027-03-25'),
  0,
  'No se cargan días no laborables (Jueves Santo)'
);

select throws_ok(
  $$ delete from public.holiday where holiday_date = '2027-03-24' $$,
  null, null,
  'Un feriado no se borra: se quita'
);

-- Los precargados se quitan para que las fechas relativas de abajo no caigan en uno.
update public.holiday set deleted_at = now();

-- ---------------------------------------------------------------------------
-- Feriados propios
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000002');

select isnt(
  pg_temp.book('61000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', pg_temp.monday_at('09:00', 1)),
  null,
  'Recepción da un turno el lunes de la semana siguiente'
);

select is(
  (select jsonb_array_length(public.add_holiday('11111111-1111-1111-1111-111111111111', pg_temp.monday(1), 'Aniversario de la clínica') -> 'affected')),
  1,
  'Recepción agrega un feriado propio y le avisan el turno que cae ese día'
);

select throws_ok(
  $$ select public.add_holiday('11111111-1111-1111-1111-111111111111', pg_temp.monday(1), 'Otro') $$,
  'P0001', 'Ese día ya es feriado en la institución.',
  'No hay dos feriados el mismo día'
);

select is(
  (select count(*)::int from public.professional_availability('11111111-1111-1111-1111-111111111111',
     '71000000-0000-0000-0000-000000000001', pg_temp.monday(1), pg_temp.monday(1))),
  0,
  'Un feriado no tiene horarios libres'
);

select throws_ok(
  $$ select pg_temp.book('61000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000002', pg_temp.monday_at('10:00', 1)) $$,
  'P0001', 'Ese día es feriado: Aniversario de la clínica.',
  'No se da un turno en un feriado'
);

select is(
  (select origin from public.holiday where holiday_date = pg_temp.monday(1) and deleted_at is null),
  'institution',
  'El feriado agregado queda como propio de la institución'
);

select ok(
  public.remove_holiday('11111111-1111-1111-1111-111111111111',
    (select id from public.holiday where holiday_date = pg_temp.monday(1) and deleted_at is null)),
  'Recepción quita el feriado'
);

select is(
  (select count(*)::int from public.professional_availability('11111111-1111-1111-1111-111111111111',
     '71000000-0000-0000-0000-000000000002', pg_temp.monday(1), pg_temp.monday(1))),
  4,
  'Sin el feriado vuelven los horarios libres'
);

select pg_temp.login('a0000000-0000-0000-0000-000000000003');

select is(
  public.add_holiday('11111111-1111-1111-1111-111111111111', pg_temp.monday(2), 'Sin permiso'),
  null,
  'Un profesional no carga feriados'
);

select throws_ok(
  $$ insert into public.holiday (institution_id, holiday_date, name, origin)
     values ('11111111-1111-1111-1111-111111111111', '2027-12-31', 'Directo', 'institution') $$,
  '42501', null,
  'Nadie escribe la tabla de feriados directamente'
);

select pg_temp.login('b0000000-0000-0000-0000-000000000001');

select is(
  (select count(*)::int from public.holiday where institution_id = '11111111-1111-1111-1111-111111111111'),
  0,
  'Otra institución no ve los feriados de A'
);

select is(
  public.add_holiday('11111111-1111-1111-1111-111111111111', pg_temp.monday(2), 'Ajeno'),
  null,
  'Otra institución no agrega feriados en A'
);

-- ---------------------------------------------------------------------------
-- Bloqueos
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000003');

select is(
  (select jsonb_array_length(public.create_agenda_block('11111111-1111-1111-1111-111111111111', pg_temp.monday_at('08:00', 1), pg_temp.monday_at('10:00', 1), 'Reunión de equipo', '71000000-0000-0000-0000-000000000001', null) -> 'affected')),
  1,
  'El profesional bloquea su agenda y le avisan el turno que queda adentro'
);

select throws_ok(
  $$ select public.create_agenda_block('11111111-1111-1111-1111-111111111111', pg_temp.monday_at('00:00', 2), pg_temp.monday_at('00:00', 3), 'Vacaciones', '71000000-0000-0000-0000-000000000001', null) $$,
  'P0001', 'Podés bloquear un rato de un día. Las licencias de varios días las carga Coordinación, Administración o Recepción.',
  'El profesional no se carga una licencia de varios días'
);

select is(
  (select status from public.appointment where starts_at = pg_temp.monday_at('09:00', 1)),
  'scheduled',
  'Bloquear no cancela los turnos: alguien decide qué hacer con cada uno'
);

select is(
  public.create_agenda_block('11111111-1111-1111-1111-111111111111', pg_temp.monday_at('09:00', 1), pg_temp.monday_at('10:00', 1), 'Ajeno', '71000000-0000-0000-0000-000000000002', null),
  null,
  'Un profesional no bloquea la agenda de otro'
);

select is(
  public.create_agenda_block('11111111-1111-1111-1111-111111111111', pg_temp.monday_at('09:00', 1), pg_temp.monday_at('10:00', 1), 'Sede', null, '51000000-0000-0000-0000-000000000002'),
  null,
  'Un profesional no cierra una sede'
);

select pg_temp.login('a0000000-0000-0000-0000-000000000002');

select is(
  (select count(*)::int from public.professional_availability('11111111-1111-1111-1111-111111111111',
     '71000000-0000-0000-0000-000000000001', pg_temp.monday(1), pg_temp.monday(1))),
  2,
  'La disponibilidad descuenta el bloqueo y el turno (quedan 10:30 y 11:15)'
);

select throws_ok(
  $$ select pg_temp.book('61000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000001', pg_temp.monday_at('09:45', 1)) $$,
  'P0001', 'El profesional tiene bloqueado ese horario: Reunión de equipo.',
  'No se da un turno en un horario bloqueado del profesional'
);

select throws_ok(
  $$ select public.create_agenda_block('11111111-1111-1111-1111-111111111111', pg_temp.monday_at('09:00', 1), pg_temp.monday_at('10:00', 1), '   ', null, '51000000-0000-0000-0000-000000000002') $$,
  'P0001', 'Escribí el motivo del bloqueo.',
  'El bloqueo pide motivo'
);

select isnt(
  public.create_agenda_block('11111111-1111-1111-1111-111111111111', pg_temp.monday_at('00:00', 1), pg_temp.monday_at('00:00', 1) + interval '1 day', 'Corte de luz', null, '51000000-0000-0000-0000-000000000002'),
  null,
  'Recepción cierra una sede un día entero'
);

select throws_ok(
  $$ select pg_temp.book('61000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000002', pg_temp.monday_at('09:00', 1)) $$,
  'P0001', 'La sede está cerrada en ese horario: Corte de luz.',
  'No se da un turno en una sede cerrada'
);

select ok(
  public.remove_agenda_block('11111111-1111-1111-1111-111111111111',
    (select id from public.agenda_block where reason = 'Corte de luz')),
  'Recepción quita el cierre de la sede'
);

select is(
  (select count(*)::int from public.professional_availability('11111111-1111-1111-1111-111111111111',
     '71000000-0000-0000-0000-000000000002', pg_temp.monday(1), pg_temp.monday(1))),
  4,
  'Sin el cierre vuelven los horarios de la sede'
);

select pg_temp.login('b0000000-0000-0000-0000-000000000001');

select is(
  (select count(*)::int from public.agenda_block),
  0,
  'Otra institución no ve los bloqueos de A'
);

-- ---------------------------------------------------------------------------
-- Cancelar
-- ---------------------------------------------------------------------------
select is(
  public.cancel_appointment('11111111-1111-1111-1111-111111111111',
    (select id from public.appointment where starts_at = pg_temp.monday_at('09:00', 1) limit 1), 'Ajeno', true),
  false,
  'Otra institución no cancela turnos de A'
);

select pg_temp.login('a0000000-0000-0000-0000-000000000002');

select throws_ok(
  $$ select public.cancel_appointment('11111111-1111-1111-1111-111111111111',
       (select id from public.appointment where starts_at = pg_temp.monday_at('09:00', 1)), '  ', false) $$,
  'P0001', 'Escribí el motivo de la cancelación.',
  'Cancelar pide motivo'
);

select ok(
  public.cancel_appointment('11111111-1111-1111-1111-111111111111',
    (select id from public.appointment where starts_at = pg_temp.monday_at('09:00', 1)), 'Viaja por trabajo', false),
  'Recepción cancela un turno a pedido del paciente'
);

select results_eq(
  $$ select status, cancel_reason, cancelled_by_institution, cancelled_by from public.appointment
     where starts_at = pg_temp.monday_at('09:00', 1) $$,
  $$ values ('cancelled', 'Viaja por trabajo', false, 'a0000000-0000-0000-0000-000000000002'::uuid) $$,
  'El turno queda Cancelado, con motivo, quién canceló y que fue el paciente'
);

select throws_ok(
  $$ select public.cancel_appointment('11111111-1111-1111-1111-111111111111',
       (select id from public.appointment where starts_at = pg_temp.monday_at('09:00', 1)), 'Otra vez', true) $$,
  'P0001', 'Solo se cancela un turno programado o confirmado.',
  'Un turno cancelado no se vuelve a cancelar'
);

-- ---------------------------------------------------------------------------
-- Reprogramar
-- ---------------------------------------------------------------------------
select isnt(
  pg_temp.book('61000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', pg_temp.monday_at('09:00', 2)),
  null,
  'Recepción da otro turno'
);

select isnt(
  pg_temp.book('61000000-0000-0000-0000-000000000002', '71000000-0000-0000-0000-000000000001', pg_temp.monday_at('10:30', 2)),
  null,
  'Y otro más, con otro paciente, a las 10:30'
);

select throws_ok(
  $$ select public.reschedule_appointment('11111111-1111-1111-1111-111111111111',
       (select id from public.appointment where starts_at = pg_temp.monday_at('09:00', 2)), pg_temp.monday_at('10:30', 2)) $$,
  'P0001', 'Ese horario ya está ocupado.',
  'No se reprograma a un horario ocupado'
);

select is(
  (select status from public.appointment where starts_at = pg_temp.monday_at('09:00', 2)),
  'scheduled',
  'Si la reprogramación falla, el turno original queda como estaba'
);

select isnt(
  public.reschedule_appointment('11111111-1111-1111-1111-111111111111',
    (select id from public.appointment where starts_at = pg_temp.monday_at('09:00', 2)), pg_temp.monday_at('09:45', 2)),
  null,
  'Recepción reprograma el turno a las 9:45'
);

select results_eq(
  $$ select o.status, n.starts_at, n.status from public.appointment o join public.appointment n on n.id = o.rescheduled_to_id
     where o.starts_at = pg_temp.monday_at('09:00', 2) $$,
  $$ values ('rescheduled', pg_temp.monday_at('09:45', 2), 'scheduled') $$,
  'El original queda Reprogramado y apunta al turno nuevo, que queda Programado'
);

reset role;

select throws_ok(
  $$ update public.appointment set starts_at = starts_at + interval '1 hour' where starts_at = pg_temp.monday_at('09:45', 2) $$,
  '42501', 'Los datos de un turno no se modifican: se reprograma',
  'Ni siquiera la base cambia la hora de un turno: se reprograma'
);

select is(
  pg_temp.audits('appointment_cancelled') * 100 + pg_temp.audits('appointment_rescheduled') * 10 + pg_temp.audits('agenda_block_created'),
  100 + 10 + 2,
  'Cancelar, reprogramar y bloquear quedan en la auditoría'
);

select ok(
  pg_temp.audits('access_denied') >= 5,
  'Los intentos sin permiso quedan registrados como accesos denegados'
);

select * from finish();
rollback;
