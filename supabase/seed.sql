-- Datos de prueba para la base LOCAL (npx supabase db reset).
-- Regla 8 de CLAUDE.md: todo lo que va acá es ficticio. Nunca datos de pacientes reales.
--
-- Dos instituciones inventadas para probar el aislamiento:
--   · Clínica Los Álamos (ficticia) — dos sedes
--   · Centro Aconcagua (ficticio)   — una sede
--
-- Todos los usuarios entran con la contraseña: prueba-ronda-2026
-- Los correos terminan en @ronda.test, un dominio que no existe.

-- ---------------------------------------------------------------------------
-- Usuarios (Supabase Auth). El trigger crea el perfil con el nombre de los metadatos.
-- ---------------------------------------------------------------------------
with people (id, email, full_name) as (
  values
    ('10000000-0000-0000-0000-000000000001'::uuid, 'direccion@alamos.ronda.test',      'Marta Quiroga'),
    ('10000000-0000-0000-0000-000000000002'::uuid, 'coordinacion@alamos.ronda.test',   'Julián Ferreyra'),
    ('10000000-0000-0000-0000-000000000003'::uuid, 'administracion@alamos.ronda.test', 'Sofía Lucero'),
    ('10000000-0000-0000-0000-000000000004'::uuid, 'recepcion@alamos.ronda.test',      'Diego Videla'),
    ('10000000-0000-0000-0000-000000000005'::uuid, 'psicologia@alamos.ronda.test',     'Laura Funes'),
    ('10000000-0000-0000-0000-000000000006'::uuid, 'enfermeria@alamos.ronda.test',     'Ramiro Ozán'),
    ('20000000-0000-0000-0000-000000000001'::uuid, 'direccion@aconcagua.ronda.test',   'Elena Godoy'),
    ('20000000-0000-0000-0000-000000000002'::uuid, 'recepcion@aconcagua.ronda.test',   'Pablo Sosa'),
    -- Psiquiatra que trabaja en las dos instituciones.
    ('30000000-0000-0000-0000-000000000001'::uuid, 'psiquiatria@ronda.test',           'Carla Montaña')
)
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select
  '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
  extensions.crypt('prueba-ronda-2026', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', full_name), now(), now(),
  '', '', '', ''
from people;

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, 'email',
       jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
       now(), now(), now()
from auth.users
where email like '%ronda.test';

-- ---------------------------------------------------------------------------
-- Instituciones y sedes
-- ---------------------------------------------------------------------------
insert into public.institution (id, name, legal_name) values
  ('a0000000-0000-0000-0000-00000000000a', 'Clínica Los Álamos (ficticia)', 'Los Álamos Salud Mental S.A. (ficticia)'),
  ('b0000000-0000-0000-0000-00000000000b', 'Centro Aconcagua (ficticio)',   'Centro Aconcagua S.R.L. (ficticio)');

insert into public.site (institution_id, name, address) values
  ('a0000000-0000-0000-0000-00000000000a', 'Sede Centro',      'Calle Inventada 123, Ciudad de Mendoza'),
  ('a0000000-0000-0000-0000-00000000000a', 'Sede Chacras',     'Calle Ficticia 456, Chacras de Coria'),
  ('b0000000-0000-0000-0000-00000000000b', 'Sede Godoy Cruz',  'Calle Imaginaria 789, Godoy Cruz');

-- ---------------------------------------------------------------------------
-- Membresías: una fila por rol (ADR 0005)
-- ---------------------------------------------------------------------------
insert into public.membership (institution_id, user_id, role_id)
select m.institution_id, m.user_id, r.id
from (values
  -- Los Álamos
  ('a0000000-0000-0000-0000-00000000000a'::uuid, '10000000-0000-0000-0000-000000000001'::uuid, 'director'),
  ('a0000000-0000-0000-0000-00000000000a'::uuid, '10000000-0000-0000-0000-000000000001'::uuid, 'professional'),
  ('a0000000-0000-0000-0000-00000000000a'::uuid, '10000000-0000-0000-0000-000000000002'::uuid, 'coordinator'),
  ('a0000000-0000-0000-0000-00000000000a'::uuid, '10000000-0000-0000-0000-000000000003'::uuid, 'administration'),
  ('a0000000-0000-0000-0000-00000000000a'::uuid, '10000000-0000-0000-0000-000000000004'::uuid, 'reception'),
  ('a0000000-0000-0000-0000-00000000000a'::uuid, '10000000-0000-0000-0000-000000000005'::uuid, 'professional'),
  ('a0000000-0000-0000-0000-00000000000a'::uuid, '10000000-0000-0000-0000-000000000006'::uuid, 'nursing'),
  ('a0000000-0000-0000-0000-00000000000a'::uuid, '30000000-0000-0000-0000-000000000001'::uuid, 'professional'),
  -- Aconcagua
  ('b0000000-0000-0000-0000-00000000000b'::uuid, '20000000-0000-0000-0000-000000000001'::uuid, 'director'),
  ('b0000000-0000-0000-0000-00000000000b'::uuid, '20000000-0000-0000-0000-000000000002'::uuid, 'reception'),
  ('b0000000-0000-0000-0000-00000000000b'::uuid, '30000000-0000-0000-0000-000000000001'::uuid, 'professional')
) as m(institution_id, user_id, role_code)
join public.role r on r.code = m.role_code;

-- ---------------------------------------------------------------------------
-- Módulos (ADR 0003): Los Álamos interna pacientes; Aconcagua es ambulatorio.
-- Se activan con la misma función que usa IPL, así queda en la auditoría.
-- ---------------------------------------------------------------------------
select private.activate_module('a0000000-0000-0000-0000-00000000000a', code)
from unnest(array['coverage', 'groups', 'inpatient', 'medication']) as code;

select private.activate_module('b0000000-0000-0000-0000-00000000000b', code)
from unnest(array['coverage', 'groups']) as code;

-- ---------------------------------------------------------------------------
-- Pacientes ficticios. Los nombres y documentos son inventados (regla 8).
-- Se cargan en Preadmisión, con su primer registro en el historial de estados.
-- ---------------------------------------------------------------------------
with nuevos (institution_id, first_name, last_name, chosen_name, document_type, document_number, birth_date, registered_sex, phone) as (
  values
    ('a0000000-0000-0000-0000-00000000000a'::uuid, 'Martina',  'Pérez',    null,    'dni',      '40.111.201', date '1998-03-14', 'F', '261 555-0101'),
    ('a0000000-0000-0000-0000-00000000000a'::uuid, 'Joaquín',  'Gómez',    null,    'dni',      '38.222.302', date '1994-07-02', 'M', '261 555-0102'),
    ('a0000000-0000-0000-0000-00000000000a'::uuid, 'Valentín', 'Núñez',    'Vale',  'dni',      '45.333.403', date '2005-11-23', 'X', null),
    ('a0000000-0000-0000-0000-00000000000a'::uuid, 'Rosa',     'Álvarez',  null,    'dni',      '12.444.504', date '1956-01-30', 'F', '261 555-0104'),
    ('a0000000-0000-0000-0000-00000000000a'::uuid, 'Lucía',    'Peña',     null,    'passport', 'AB123456',   date '1989-05-17', 'F', null),
    ('a0000000-0000-0000-0000-00000000000a'::uuid, 'Tomás',    'Ibáñez',   null,    'dni',      '50.555.605', date '2010-09-09', 'M', '261 555-0106'),
    -- Hernán y Graciela tienen turno hoy en el Panel; Rosa y Vale, que también estaban, quedan internados más abajo.
    ('a0000000-0000-0000-0000-00000000000a'::uuid, 'Hernán',   'Sosa',     null,    'dni',      '33.777.807', date '1987-04-21', 'M', '261 555-0107'),
    ('a0000000-0000-0000-0000-00000000000a'::uuid, 'Graciela', 'Videla',   null,    'dni',      '27.888.908', date '1979-12-03', 'F', '261 555-0108'),
    ('b0000000-0000-0000-0000-00000000000b'::uuid, 'Camila',   'Pérez',    null,    'dni',      '41.666.706', date '1999-02-11', 'F', '261 555-0201'),
    -- Mismo DNI que Martina Pérez, pero en otra institución: los padrones están aislados (flujo 01).
    ('b0000000-0000-0000-0000-00000000000b'::uuid, 'Martina',  'Pérez',    null,    'dni',      '40111201',   date '1998-03-14', 'F', null)
),
creados as (
  insert into public.patient (institution_id, first_name, last_name, chosen_name, document_type, document_number, birth_date, registered_sex, phone, status_id)
  select n.institution_id, n.first_name, n.last_name, n.chosen_name, n.document_type, n.document_number, n.birth_date, n.registered_sex, n.phone, s.id
  from nuevos n
  join public.patient_status s on s.institution_id = n.institution_id and s.is_initial
  returning id, institution_id, status_id
)
insert into public.patient_status_history (institution_id, patient_id, from_status_id, to_status_id, reason)
select institution_id, id, null, status_id, 'Alta del paciente' from creados;

-- ---------------------------------------------------------------------------
-- Obras sociales de cada institución ("Particular" la crea la base sola) y coberturas.
-- Los números de afiliado son inventados.
-- ---------------------------------------------------------------------------
insert into public.payer (institution_id, name, kind, requires_member_number) values
  ('a0000000-0000-0000-0000-00000000000a', 'OSEP',          'social_security', true),
  ('a0000000-0000-0000-0000-00000000000a', 'PAMI',          'social_security', true),
  ('a0000000-0000-0000-0000-00000000000a', 'OSDE',          'prepaid',         true),
  ('a0000000-0000-0000-0000-00000000000a', 'Swiss Medical', 'prepaid',         true),
  ('b0000000-0000-0000-0000-00000000000b', 'OSEP',          'social_security', true),
  ('b0000000-0000-0000-0000-00000000000b', 'OSDE',          'prepaid',         true);

insert into public.patient_coverage (institution_id, patient_id, payer_id, member_number, valid_from)
select p.institution_id, p.id, py.id, c.member_number, date '2026-11-01'
from (values
  ('40.111.201', 'OSEP',          '0401112/00'),
  ('38.222.302', 'OSDE',          '61 223344 5 01'),
  ('45.333.403', 'OSEP',          '0453334/02'),
  ('12.444.504', 'PAMI',          '15-12444504-0'),
  ('AB123456',   'Particular',    null),
  ('50.555.605', 'Swiss Medical', '80012345'),
  ('33.777.807', 'OSDE',          '61 445566 2 01'),
  ('27.888.908', 'PAMI',          '15-27888908-0'),
  ('41.666.706', 'OSDE',          '61 998877 1 01'),
  ('40111201',   'OSEP',          '0401112/00')
) as c(document_number, payer_name, member_number)
join public.patient p on p.document_number = c.document_number
join public.payer py on py.institution_id = p.institution_id and py.name = c.payer_name;

-- ---------------------------------------------------------------------------
-- Profesionales (semana 9). Nombres y matrículas inventados (regla 8).
-- Las disciplinas por defecto las crea la base sola.
--   · Laura Funes y Carla Montaña tienen usuario; Andrés Molina no (lo cargan por él, flujo 21).
--   · Carla Montaña atiende en las dos instituciones: una ficha en cada una.
-- ---------------------------------------------------------------------------
insert into public.professional (id, institution_id, first_name, last_name, discipline_id, license_kind, license_province, license_number, phone, user_id)
select p.id, p.institution_id, p.first_name, p.last_name, d.id, p.license_kind, p.license_province, p.license_number, p.phone, p.user_id
from (values
  ('c0000000-0000-0000-0000-000000000001'::uuid, 'a0000000-0000-0000-0000-00000000000a'::uuid, 'Laura',  'Funes',   'psychology',  'provincial', 'AR-M', '1234',  '261 555-0301', '10000000-0000-0000-0000-000000000005'::uuid),
  ('c0000000-0000-0000-0000-000000000002'::uuid, 'a0000000-0000-0000-0000-00000000000a'::uuid, 'Carla',  'Montaña', 'psychiatry',  'national',   null,   '98765', '261 555-0302', '30000000-0000-0000-0000-000000000001'::uuid),
  ('c0000000-0000-0000-0000-000000000003'::uuid, 'a0000000-0000-0000-0000-00000000000a'::uuid, 'Andrés', 'Molina',  'social_work', 'provincial', 'AR-M', '5678',  null,           null),
  ('c0000000-0000-0000-0000-000000000004'::uuid, 'b0000000-0000-0000-0000-00000000000b'::uuid, 'Carla',  'Montaña', 'psychiatry',  'national',   null,   '98765', '261 555-0302', '30000000-0000-0000-0000-000000000001'::uuid)
) as p(id, institution_id, first_name, last_name, discipline_code, license_kind, license_province, license_number, phone, user_id)
join public.discipline d on d.institution_id = p.institution_id and d.code = p.discipline_code;

-- Horarios de atención (1 = lunes … 7 = domingo).
insert into public.schedule_template (institution_id, professional_id, site_id, weekday, start_time, end_time, valid_from)
select pr.institution_id, pr.id, s.id, h.weekday, h.start_time, h.end_time, date '2026-11-01'
from (values
  ('c0000000-0000-0000-0000-000000000001'::uuid, 'Sede Centro',     1::smallint, time '09:00', time '13:00'),
  ('c0000000-0000-0000-0000-000000000001'::uuid, 'Sede Centro',     3::smallint, time '09:00', time '13:00'),
  ('c0000000-0000-0000-0000-000000000001'::uuid, 'Sede Chacras',    5::smallint, time '14:00', time '18:00'),
  ('c0000000-0000-0000-0000-000000000002'::uuid, 'Sede Centro',     2::smallint, time '15:00', time '19:00'),
  ('c0000000-0000-0000-0000-000000000002'::uuid, 'Sede Centro',     4::smallint, time '15:00', time '19:00'),
  ('c0000000-0000-0000-0000-000000000003'::uuid, 'Sede Chacras',    2::smallint, time '08:30', time '12:30'),
  ('c0000000-0000-0000-0000-000000000004'::uuid, 'Sede Godoy Cruz', 1::smallint, time '15:00', time '19:00')
) as h(professional_id, site_name, weekday, start_time, end_time)
join public.professional pr on pr.id = h.professional_id
join public.site s on s.institution_id = pr.institution_id and s.name = h.site_name;

-- Equipos tratantes. Laura Funes ve a Martina y a Joaquín; Carla Montaña, a Martina y a Rosa.
insert into public.care_team_member (institution_id, patient_id, professional_id, team_role, valid_from)
select p.institution_id, p.id, t.professional_id, t.team_role, date '2026-11-15'
from (values
  ('40.111.201', 'c0000000-0000-0000-0000-000000000001'::uuid, 'lead'),
  ('40.111.201', 'c0000000-0000-0000-0000-000000000002'::uuid, 'treating'),
  ('40.111.201', 'c0000000-0000-0000-0000-000000000003'::uuid, 'consultant'),
  ('38.222.302', 'c0000000-0000-0000-0000-000000000001'::uuid, 'lead'),
  ('12.444.504', 'c0000000-0000-0000-0000-000000000002'::uuid, 'lead'),
  ('41.666.706', 'c0000000-0000-0000-0000-000000000004'::uuid, 'lead')
) as t(document_number, professional_id, team_role)
join public.professional pr on pr.id = t.professional_id
join public.patient p on p.institution_id = pr.institution_id and p.document_number = t.document_number;

-- ---------------------------------------------------------------------------
-- Duración de los turnos (semana 10): la institución usa 45 minutos por defecto;
-- Carla Montaña hace controles de psiquiatría de 30 minutos en Los Álamos.
-- ---------------------------------------------------------------------------
update public.professional set appointment_minutes = 30 where id = 'c0000000-0000-0000-0000-000000000002';

-- ---------------------------------------------------------------------------
-- Turnos ficticios (semana 11), siempre en la semana que viene para que la agenda local tenga datos.
-- Martina Pérez tiene una serie semanal con Laura Funes; Joaquín Gómez, un turno suelto.
-- Los pacientes pasan a Admisión, como en una clínica real antes de empezar a atenderse.
-- ---------------------------------------------------------------------------
update public.patient set status_id = s.id
from public.patient_status s
where s.institution_id = patient.institution_id and s.code = 'admission'
  and patient.document_number in ('40.111.201', '38.222.302');

with base as (
  select date_trunc('week', (now() at time zone 'America/Argentina/Mendoza') + interval '7 days')::date as monday
),
series as (
  insert into public.appointment_series (institution_id, patient_id, professional_id, frequency_weeks, until_date)
  select p.institution_id, p.id, 'c0000000-0000-0000-0000-000000000001', 1, base.monday + 21
  from public.patient p, base where p.document_number = '40.111.201'
  returning id, institution_id, patient_id
)
insert into public.appointment (institution_id, patient_id, professional_id, site_id, session_type_id, starts_at, ends_at, series_id)
select s.institution_id, s.patient_id, 'c0000000-0000-0000-0000-000000000001', si.id, st.id,
       ((base.monday + w * 7) + time '09:00') at time zone 'America/Argentina/Mendoza',
       ((base.monday + w * 7) + time '09:45') at time zone 'America/Argentina/Mendoza',
       s.id
from series s, base, generate_series(0, 3) as w
join public.site si on si.name = 'Sede Centro'
join public.session_type st on st.name = 'Terapia individual'
where si.institution_id = s.institution_id and st.institution_id = s.institution_id;

insert into public.appointment (institution_id, patient_id, professional_id, site_id, session_type_id, starts_at, ends_at)
select p.institution_id, p.id, 'c0000000-0000-0000-0000-000000000001', si.id, st.id,
       ((base.monday + 2) + time '09:45') at time zone 'America/Argentina/Mendoza',
       ((base.monday + 2) + time '10:30') at time zone 'America/Argentina/Mendoza'
from public.patient p
cross join (select date_trunc('week', (now() at time zone 'America/Argentina/Mendoza') + interval '7 days')::date as monday) base
join public.site si on si.institution_id = p.institution_id and si.name = 'Sede Centro'
join public.session_type st on st.institution_id = p.institution_id and st.name = 'Admisión'
where p.document_number = '38.222.302';

-- ---------------------------------------------------------------------------
-- Bloqueos y cancelaciones (semana 12), también relativos a la semana que viene.
-- Laura Funes tiene reunión de equipo el miércoles de 11 a 13; el turno de Martina de la
-- segunda semana está cancelado a pedido de ella.
-- ---------------------------------------------------------------------------
insert into public.agenda_block (institution_id, professional_id, starts_at, ends_at, reason)
select pr.institution_id, pr.id,
       ((base.monday + 2) + time '11:00') at time zone 'America/Argentina/Mendoza',
       ((base.monday + 2) + time '13:00') at time zone 'America/Argentina/Mendoza',
       'Reunión de equipo'
from public.professional pr
cross join (select date_trunc('week', (now() at time zone 'America/Argentina/Mendoza') + interval '7 days')::date as monday) base
where pr.id = 'c0000000-0000-0000-0000-000000000001';

update public.appointment
   set status = 'cancelled', cancelled_at = now(), cancel_reason = 'Viaja por trabajo', cancelled_by_institution = false
 where series_id is not null
   and starts_at = (select min(starts_at) + interval '7 days' from public.appointment where series_id is not null);

-- ---------------------------------------------------------------------------
-- El día de hoy (semana 13), para que el Panel de turnos tenga movimiento en local.
-- Las horas son relativas al momento en que se corre el seed (redondeadas a 5 minutos).
-- ---------------------------------------------------------------------------
with base as (
  select to_timestamp(floor(extract(epoch from now()) / 300) * 300) as b
),
hoy (document_number, professional_id, session_type, starts, minutes, status, confirmed, arrived, started, finished) as (
  select * from (values
    ('38.222.302', 'c0000000-0000-0000-0000-000000000001'::uuid, 'Terapia individual',   interval '-3 hours',     45, 'attended',    true,  interval '-3 hours 5 minutes', interval '-3 hours', interval '-2 hours 15 minutes'),
    ('40.111.201', 'c0000000-0000-0000-0000-000000000001'::uuid, 'Terapia individual',   interval '-25 minutes',  45, 'in_progress', true,  interval '-30 minutes', interval '-20 minutes', null::interval),
    ('27.888.908', 'c0000000-0000-0000-0000-000000000002'::uuid, 'Consulta psiquiátrica', interval '-5 minutes',  30, 'waiting',     false, interval '-18 minutes', null::interval, null::interval),
    ('33.777.807', 'c0000000-0000-0000-0000-000000000003'::uuid, 'Orientación familiar', interval '10 minutes',   45, 'waiting',     true,  interval '-6 minutes',  null::interval, null::interval),
    ('50.555.605', 'c0000000-0000-0000-0000-000000000003'::uuid, 'Orientación familiar', interval '1 hour',       45, 'confirmed',   true,  null::interval, null::interval, null::interval),
    ('AB123456',   'c0000000-0000-0000-0000-000000000003'::uuid, 'Admisión',             interval '2 hours',      45, 'scheduled',   false, null::interval, null::interval, null::interval)
  ) as v
)
insert into public.appointment (institution_id, patient_id, professional_id, site_id, session_type_id, starts_at, ends_at, status,
                                confirmed_at, confirmed_via, arrived_at, started_at, finished_at)
select p.institution_id, p.id, h.professional_id, si.id, st.id,
       base.b + h.starts, base.b + h.starts + make_interval(mins => h.minutes), h.status,
       case when h.confirmed then base.b - interval '1 day' end, case when h.confirmed then 'phone' end,
       base.b + h.arrived, base.b + h.started, base.b + h.finished
from hoy h
cross join base
join public.patient p on p.institution_id = 'a0000000-0000-0000-0000-00000000000a' and p.document_number = h.document_number
join public.site si on si.institution_id = p.institution_id and si.name = 'Sede Centro'
join public.session_type st on st.institution_id = p.institution_id and st.name = h.session_type;

-- ---------------------------------------------------------------------------
-- Turnos pasados (semana 15), para que la ficha tenga asistencia y el cierre del día tenga qué marcar.
-- Martina Pérez: seis semanas con Laura Funes (atendidos, un ausente, una cancelación) y un turno de
-- hace 2 días que nadie marcó. Joaquín Gómez: un turno de hace 10 días sin marcar (ya no se corrige).
-- Los turnos sin marcar los pasa a Ausente el cierre del día (pg_cron, cada 15 minutos).
-- ---------------------------------------------------------------------------
with pasados (document_number, days_ago, status, cancel_reason) as (
  select * from (values
    ('40.111.201', 42, 'attended',  null),
    ('40.111.201', 35, 'attended',  null),
    ('40.111.201', 28, 'no_show',   null),
    ('40.111.201', 21, 'cancelled', 'Turno con el dentista'),
    ('40.111.201', 14, 'attended',  null),
    ('40.111.201',  2, 'scheduled', null),
    ('38.222.302', 10, 'scheduled', null)
  ) as v
),
dias as (
  select pa.*, (((now() at time zone 'America/Argentina/Mendoza')::date - pa.days_ago) + time '09:00') at time zone 'America/Argentina/Mendoza' as starts
  from pasados pa
)
insert into public.appointment (institution_id, patient_id, professional_id, site_id, session_type_id, starts_at, ends_at, status,
                                arrived_at, started_at, finished_at, no_show_at,
                                cancelled_at, cancelled_by, cancel_reason, cancelled_by_institution)
select p.institution_id, p.id, 'c0000000-0000-0000-0000-000000000001', si.id, st.id,
       d.starts, d.starts + interval '45 minutes', d.status,
       case when d.status = 'attended' then d.starts - interval '5 minutes' end,
       case when d.status = 'attended' then d.starts end,
       case when d.status = 'attended' then d.starts + interval '45 minutes' end,
       case when d.status = 'no_show' then d.starts + interval '20 minutes' end,
       case when d.status = 'cancelled' then d.starts - interval '1 day' end,
       case when d.status = 'cancelled' then '10000000-0000-0000-0000-000000000004'::uuid end,
       d.cancel_reason,
       case when d.status = 'cancelled' then false end
from dias d
join public.patient p on p.institution_id = 'a0000000-0000-0000-0000-00000000000a' and p.document_number = d.document_number
join public.site si on si.institution_id = p.institution_id and si.name = 'Sede Centro'
join public.session_type st on st.institution_id = p.institution_id and st.name = 'Terapia individual';

-- ---------------------------------------------------------------------------
-- Evoluciones (semana 16), escritas por Laura Funes sobre los turnos atendidos de Martina Pérez:
-- dos firmadas y un borrador. El seed se hace pasar por Laura para que figure como autora.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-000000000005","role":"authenticated"}', false);

with notas (days_ago, body, signed) as (
  select * from (values
    (42, 'Primera sesión. Martina consulta por ansiedad ante los exámenes de la facultad y dificultad para dormir. Se presenta colaboradora. Se acuerda encuadre semanal y registro de situaciones que le generan ansiedad.', true),
    (35, 'Trae el registro completo. Identifica pensamientos anticipatorios antes de rendir. Se trabajan técnicas de respiración y se acuerda practicarlas antes de dormir.', true),
    (14, 'Refiere que durmió mejor la última semana. Rindió un parcial y aprobó. Pendiente: revisar con ella la próxima fecha de examen y', false)
  ) as v
),
src as (
  select gen_random_uuid() as id, a.institution_id, a.patient_id, a.professional_id, a.id as appointment_id,
         (a.starts_at at time zone 'America/Argentina/Mendoza')::date as session_date, n.body, n.signed,
         date_trunc('second', a.ends_at + interval '20 minutes') as signed_at
  from notas n
  join public.appointment a
    on a.status = 'attended'
   and a.patient_id = (select id from public.patient where institution_id = 'a0000000-0000-0000-0000-00000000000a' and document_number = '40.111.201')
   and (a.starts_at at time zone 'America/Argentina/Mendoza')::date = (now() at time zone 'America/Argentina/Mendoza')::date - n.days_ago
)
insert into public.clinical_note (id, institution_id, patient_id, professional_id, appointment_id, session_date, body,
                                  signed_at, signed_by, signed_professional_name, signed_discipline_name,
                                  signed_license_kind, signed_license_province, signed_license_number, content_hash)
select s.id, s.institution_id, s.patient_id, s.professional_id, s.appointment_id, s.session_date, s.body,
       case when s.signed then s.signed_at end,
       case when s.signed then '10000000-0000-0000-0000-000000000005'::uuid end,
       case when s.signed then pr.first_name || ' ' || pr.last_name end,
       case when s.signed then d.name end,
       case when s.signed then pr.license_kind end,
       case when s.signed then pr.license_province end,
       case when s.signed then pr.license_number end,
       case when s.signed then private.clinical_note_hash(s.id, s.patient_id, s.professional_id, s.session_date, s.signed_at, s.body) end
from src s
join public.professional pr on pr.id = s.professional_id
join public.discipline d on d.id = pr.discipline_id;

-- Adenda (semana 17): Laura corrige su evolución de hace 35 días, dos días después de firmarla.
with src as (
  select gen_random_uuid() as addendum_id, n.id as note_id, n.institution_id, n.patient_id, n.professional_id, n.content_hash as note_hash,
         n.signed_professional_name, n.signed_discipline_name, n.signed_license_kind, n.signed_license_province, n.signed_license_number,
         date_trunc('second', n.signed_at + interval '2 days') as addendum_at,
         'Corrijo: la respiración se acordó practicarla también antes de cada parcial, no solo antes de dormir.'::text as addendum_body
  from public.clinical_note n
  join public.patient p on p.id = n.patient_id
  where p.institution_id = 'a0000000-0000-0000-0000-00000000000a' and p.document_number = '40.111.201'
    and n.signed_at is not null
    and n.session_date = (now() at time zone 'America/Argentina/Mendoza')::date - 35
)
insert into public.clinical_note_addendum (id, institution_id, clinical_note_id, patient_id, professional_id, body,
                                           signed_at, signed_by, signed_professional_name, signed_discipline_name,
                                           signed_license_kind, signed_license_province, signed_license_number, content_hash)
select s.addendum_id, s.institution_id, s.note_id, s.patient_id, s.professional_id, s.addendum_body,
       s.addendum_at, '10000000-0000-0000-0000-000000000005', s.signed_professional_name, s.signed_discipline_name,
       s.signed_license_kind, s.signed_license_province, s.signed_license_number,
       private.clinical_note_addendum_hash(s.addendum_id, s.note_id, s.note_hash, s.professional_id, s.addendum_at, s.addendum_body)
from src s;

select set_config('request.jwt.claims', '', false);
-- ---------------------------------------------------------------------------
-- Internación, medicación y enfermería (semanas 33 a 40), para recorrer la demo en local.
-- Todo ficticio (regla 8). Se carga con las mismas funciones que usa la aplicación, haciéndose pasar
-- por cada persona, así queda en la auditoría. Las horas son relativas al momento del seed.
--   · Rosa Álvarez: internada hace 6 días con 10 autorizados (aviso de prórroga), en Habitación 1 · Cama A.
--   · Valentín "Vale" Núñez: internado ayer de urgencia, sin días autorizados (pendiente), en Habitación 1 · Cama B.
--   · Carla Montaña (psiquiatría) indica; Ramiro Ozán (enfermería) registra tomas y controles.
-- ---------------------------------------------------------------------------

-- Ramiro Ozán necesita su ficha de profesional para firmar controles (ADR 0028).
insert into public.professional (id, institution_id, first_name, last_name, discipline_id, license_kind, license_province, license_number, user_id)
select 'c0000000-0000-0000-0000-000000000005', 'a0000000-0000-0000-0000-00000000000a', 'Ramiro', 'Ozán', d.id, 'provincial', 'AR-M', '4321',
       '10000000-0000-0000-0000-000000000006'
from public.discipline d where d.institution_id = 'a0000000-0000-0000-0000-00000000000a' and d.code = 'nursing';

-- Carla Montaña suma a Vale a su equipo, para poder indicarle medicación.
insert into public.care_team_member (institution_id, patient_id, professional_id, team_role, valid_from)
select institution_id, id, 'c0000000-0000-0000-0000-000000000002', 'lead', date '2026-11-15'
from public.patient where institution_id = 'a0000000-0000-0000-0000-00000000000a' and document_number = '45.333.403';

-- Los dos están En tratamiento (pasan de Preadmisión, con su historial).
with moved as (
  update public.patient set status_id = s.id
  from public.patient_status s
  where s.institution_id = patient.institution_id and s.code = 'in_treatment'
    and patient.institution_id = 'a0000000-0000-0000-0000-00000000000a' and patient.document_number in ('12.444.504', '45.333.403')
  returning patient.id, patient.institution_id, s.id as to_status
)
insert into public.patient_status_history (institution_id, patient_id, from_status_id, to_status_id, reason)
select m.institution_id, m.id, (select id from public.patient_status where institution_id = m.institution_id and is_initial), m.to_status, 'Comienza el tratamiento'
from moved m;

-- Habitaciones, camas e ingresos: los carga Marta Quiroga (Dirección).
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated"}', false);

select set_config('seed.room1', public.save_room('a0000000-0000-0000-0000-00000000000a',
  (select id from public.site where institution_id = 'a0000000-0000-0000-0000-00000000000a' and name = 'Sede Centro'), 'Habitación 1')::text, false);
select set_config('seed.room2', public.save_room('a0000000-0000-0000-0000-00000000000a',
  (select id from public.site where institution_id = 'a0000000-0000-0000-0000-00000000000a' and name = 'Sede Centro'), 'Habitación 2')::text, false);
select public.save_bed('a0000000-0000-0000-0000-00000000000a', current_setting('seed.room1')::uuid, b) from unnest(array['Cama A', 'Cama B']) b;
select public.save_bed('a0000000-0000-0000-0000-00000000000a', current_setting('seed.room2')::uuid, b) from unnest(array['Cama A', 'Cama B']) b;

select public.admit_patient('a0000000-0000-0000-0000-00000000000a',
  (select id from public.patient where institution_id = 'a0000000-0000-0000-0000-00000000000a' and document_number = '12.444.504'),
  (select id from public.bed where room_id = current_setting('seed.room1')::uuid and name = 'Cama A'),
  'Descompensación depresiva con riesgo; requiere contención', 10, 'voluntary', 'c0000000-0000-0000-0000-000000000002',
  date_trunc('hour', now() - interval '6 days'));
select public.admit_patient('a0000000-0000-0000-0000-00000000000a',
  (select id from public.patient where institution_id = 'a0000000-0000-0000-0000-00000000000a' and document_number = '45.333.403'),
  (select id from public.bed where room_id = current_setting('seed.room1')::uuid and name = 'Cama B'),
  'Ingreso por guardia: crisis de angustia', null, 'voluntary', 'c0000000-0000-0000-0000-000000000002',
  date_trunc('hour', now() - interval '1 day'));

-- Catálogo de medicamentos.
select public.save_medication('a0000000-0000-0000-0000-00000000000a', m.name, m.presentation)
from (values ('Sertralina', '50 mg'), ('Quetiapina', '25 mg'), ('Clonazepam', '0,5 mg'), ('Escitalopram', '10 mg'), ('Olanzapina', '5 mg')) m(name, presentation);

-- Esquemas: se cargan directo para que su vigencia empiece al ingreso (la función usa la hora actual).
-- Quetiapina de Rosa tiene dos versiones: empezó con medio comprimido y ayer se subió a uno.
with p as (
  select (select id from public.patient where institution_id = 'a0000000-0000-0000-0000-00000000000a' and document_number = '12.444.504') as rosa,
         (select id from public.patient where institution_id = 'a0000000-0000-0000-0000-00000000000a' and document_number = '45.333.403') as vale
),
o (id, who, med, dose, prn, ind, instructions, version, replaces, valid_from, valid_to) as (
  select * from (values
    ('d0000000-0000-0000-0000-000000000001'::uuid, 'rosa', 'Sertralina',   '1 comprimido',    false, null, 'Con el desayuno', 1, null::uuid,
     date_trunc('hour', now() - interval '6 days'), null::timestamptz),
    ('d0000000-0000-0000-0000-000000000002'::uuid, 'rosa', 'Quetiapina',   'Medio comprimido', false, null, null, 1, null::uuid,
     date_trunc('hour', now() - interval '6 days'), date_trunc('hour', now() - interval '1 day')),
    ('d0000000-0000-0000-0000-000000000003'::uuid, 'rosa', 'Quetiapina',   '1 comprimido',    false, null, null, 2, 'd0000000-0000-0000-0000-000000000002'::uuid,
     date_trunc('hour', now() - interval '1 day'), null::timestamptz),
    ('d0000000-0000-0000-0000-000000000004'::uuid, 'rosa', 'Clonazepam',   '1 comprimido',    true,  'Ante insomnio o angustia intensa, hasta 2 por día', null, 1, null::uuid,
     date_trunc('hour', now() - interval '6 days'), null::timestamptz),
    ('d0000000-0000-0000-0000-000000000005'::uuid, 'vale', 'Escitalopram', '1 comprimido',    false, null, null, 1, null::uuid,
     date_trunc('hour', now() - interval '1 day'), null::timestamptz),
    ('d0000000-0000-0000-0000-000000000006'::uuid, 'vale', 'Olanzapina',   '1 comprimido',    false, null, 'Controlar sedación', 1, null::uuid,
     date_trunc('hour', now() - interval '1 day'), null::timestamptz)
  ) v
)
insert into public.medication_order (id, institution_id, patient_id, admission_id, medication_id, dose, route_id, is_prn, prn_indication,
                                     instructions, prescriber_id, lineage_id, version, replaces_id, valid_from, valid_to, end_reason, end_note, ended_by, created_by)
select o.id, 'a0000000-0000-0000-0000-00000000000a', pt.id, private.open_admission('a0000000-0000-0000-0000-00000000000a', pt.id),
       m.id, o.dose, r.id, o.prn, o.ind, o.instructions, 'c0000000-0000-0000-0000-000000000002',
       coalesce(o.replaces, o.id), o.version, o.replaces, o.valid_from, o.valid_to,
       case when o.valid_to is not null then 'replaced' end, case when o.valid_to is not null then 'Reemplazado por una indicación nueva' end,
       case when o.valid_to is not null then '30000000-0000-0000-0000-000000000001'::uuid end, '30000000-0000-0000-0000-000000000001'
from o
cross join p
join public.patient pt on pt.id = case o.who when 'rosa' then p.rosa else p.vale end
join public.medication m on m.institution_id = 'a0000000-0000-0000-0000-00000000000a' and m.name = o.med
join public.medication_route r on r.institution_id = 'a0000000-0000-0000-0000-00000000000a' and r.code = 'VO';

insert into public.medication_order_time (institution_id, order_id, time_of_day)
select 'a0000000-0000-0000-0000-00000000000a', t.order_id, t.at
from (values
  ('d0000000-0000-0000-0000-000000000001'::uuid, time '08:00'),
  ('d0000000-0000-0000-0000-000000000002'::uuid, time '22:00'),
  ('d0000000-0000-0000-0000-000000000003'::uuid, time '13:00'),
  ('d0000000-0000-0000-0000-000000000003'::uuid, time '22:00'),
  ('d0000000-0000-0000-0000-000000000005'::uuid, time '08:00'),
  ('d0000000-0000-0000-0000-000000000006'::uuid, time '13:00'),
  ('d0000000-0000-0000-0000-000000000006'::uuid, time '21:00')
) t(order_id, at);

-- Tomas: las registra Ramiro Ozán (Enfermería). Ayer y hoy, todas las que pasaron hace más de 90 minutos;
-- las más recientes quedan pendientes para la demo. Una de ayer no se administró (rechazo).
select set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-000000000006","role":"authenticated"}', false);

select public.record_administration('a0000000-0000-0000-0000-00000000000a', d.order_id,
         case when d.scheduled_time = time '22:00' and day_offset = 1 then 'not_administered' else 'administered' end,
         d.day, d.scheduled_time,
         case when d.scheduled_time = time '22:00' and day_offset = 1 then null else d.scheduled_at + interval '7 minutes' end,
         case when d.scheduled_time = time '22:00' and day_offset = 1 then 'refused' end,
         case when d.scheduled_time = time '22:00' and day_offset = 1 then 'Refiere que ya está dormida; se avisa a la guardia' end)
from (select ((now() at time zone 'America/Argentina/Mendoza')::date - off) as day, off as day_offset
      from unnest(array[1, 0]) off) days
cross join lateral (select day, sd.* from private.scheduled_doses('a0000000-0000-0000-0000-00000000000a', days.day) sd) d
where d.scheduled_at < now() - interval '90 minutes'
order by d.scheduled_at;

-- Una toma a demanda de anoche y una corrección de hora (el registro anterior queda a la vista).
select public.record_administration('a0000000-0000-0000-0000-00000000000a', 'd0000000-0000-0000-0000-000000000004', 'administered',
         null, null, greatest(now() - interval '10 hours', (select valid_from from public.medication_order where id = 'd0000000-0000-0000-0000-000000000004')));
select public.correct_administration_time('a0000000-0000-0000-0000-00000000000a', ma.id, ma.administered_at - interval '25 minutes',
         'Cargué la hora del registro, no la de la toma')
from public.medication_administration ma
where ma.order_id = 'd0000000-0000-0000-0000-000000000001' and ma.status = 'administered'
order by ma.recorded_at desc limit 1;

-- Controles de enfermería: dos de Rosa (el último con fiebre, fuera de rango) y uno de Vale.
select public.record_nursing_control('a0000000-0000-0000-0000-00000000000a', p.id, c.sys, c.dia, c.temp, c.hr, c.spo2, c.note, now() - c.ago)
from (values
  ('12.444.504', 120, 75, 36.4, 76, 97, 'Pasó la noche tranquila. Desayunó completo. Participa poco de las actividades.', interval '9 hours'),
  ('12.444.504', 125, 80, 38.3, 98, 95, 'Refiere malestar general y escalofríos. Se avisa a la guardia.', interval '2 hours'),
  ('45.333.403', 110, 70, 36.6, 84, 98, 'Durmió con interrupciones. Se lo ve más tranquilo que al ingreso.', interval '4 hours')
) c(doc, sys, dia, temp, hr, spo2, note, ago)
join public.patient p on p.institution_id = 'a0000000-0000-0000-0000-00000000000a' and p.document_number = c.doc;

select set_config('request.jwt.claims', '', false);
