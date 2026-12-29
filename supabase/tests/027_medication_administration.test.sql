-- Tests de la ronda de administración, la hora real y la corrección (flujo 15, ADR 0027; reglas 1, 2, 3, 5, 7 y 10).
-- Los horarios se arman relativos a la hora actual para que el test no dependa de cuándo se corre.
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(27);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'direccion.a@ronda.test', '{"full_name":"Dirección A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'admin.a@ronda.test',     '{"full_name":"Administración A"}'),
  ('a0000000-0000-0000-0000-000000000004', 'psiq.a@ronda.test',      '{"full_name":"Psiquiatra A"}'),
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
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000004'::uuid, 'professional'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000007'::uuid, 'nursing'),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid, 'director')
) as t(i, u, r);

select private.activate_module('11111111-1111-1111-1111-111111111111', 'medication');
select private.activate_module('11111111-1111-1111-1111-111111111111', 'inpatient');

insert into public.site (id, institution_id, name) values ('50000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Sede');
insert into public.professional (id, institution_id, first_name, last_name, discipline_id, user_id)
values ('60000000-0000-0000-0000-000000000004', '11111111-1111-1111-1111-111111111111', 'Pedro', 'Prueba',
        (select id from public.discipline where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'psychiatry'),
        'a0000000-0000-0000-0000-000000000004');
insert into public.patient (id, institution_id, first_name, last_name, document_type, document_number, birth_date, status_id)
values ('70000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Ana', 'Prueba', 'dni', '30111222', '1990-01-01',
        (select id from public.patient_status where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'in_treatment'));
insert into public.care_team_member (institution_id, patient_id, professional_id, team_role, valid_from)
values ('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000004', 'treating', current_date - 30);
insert into public.medication (id, institution_id, name, presentation) values
  ('90000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Sertralina', '50 mg'),
  ('90000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Clonazepam', '0,5 mg');

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
create function pg_temp.v(p text) returns uuid language sql as $$ select nullif(current_setting('test.' || p, true), '')::uuid; $$;
-- Fecha y horario (Mendoza) de "ahora + n minutos", al minuto.
create function pg_temp.d(n integer) returns date language sql as $$
  select (date_trunc('minute', now() + make_interval(mins => n)) at time zone 'America/Argentina/Mendoza')::date;
$$;
create function pg_temp.t(n integer) returns time language sql as $$
  select (date_trunc('minute', now() + make_interval(mins => n)) at time zone 'America/Argentina/Mendoza')::time;
$$;

-- Internación de hace dos días, con cama.
select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select set_config('test.room', public.save_room('11111111-1111-1111-1111-111111111111', '50000000-0000-0000-0000-000000000001', 'Habitación 1')::text, true);
select set_config('test.bed', public.save_bed('11111111-1111-1111-1111-111111111111', pg_temp.v('room'), 'Cama A')::text, true);
select set_config('test.adm', public.admit_patient('11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.v('bed'),
                  'Descompensación', 10, 'voluntary', null, now() - interval '2 days')::text, true);
reset role;

-- Esquemas indicados ayer (se cargan directo para fijar la vigencia en el pasado).
insert into public.medication_order (id, institution_id, patient_id, admission_id, medication_id, dose, route_id, is_prn, prn_indication,
                                     prescriber_id, lineage_id, valid_from)
select v.id, '11111111-1111-1111-1111-111111111111', '70000000-0000-0000-0000-000000000001', pg_temp.v('adm'), v.med, '1 comprimido',
       (select id from public.medication_route where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'VO'),
       v.prn, v.ind, '60000000-0000-0000-0000-000000000004', v.id, now() - interval '1 day'
from (values ('91000000-0000-0000-0000-000000000001'::uuid, '90000000-0000-0000-0000-000000000001'::uuid, false, null),
             ('91000000-0000-0000-0000-000000000002'::uuid, '90000000-0000-0000-0000-000000000002'::uuid, true, 'Ante insomnio')) v(id, med, prn, ind);
insert into public.medication_order_time (institution_id, order_id, time_of_day)
select distinct '11111111-1111-1111-1111-111111111111'::uuid, '91000000-0000-0000-0000-000000000001'::uuid, pg_temp.t(n)
from unnest(array[-10, -20, -30, -50, 180]) n;

-- ---------------------------------------------------------------------------
-- Quién ve y quién registra.
select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select is(public.medication_round('11111111-1111-1111-1111-111111111111'), null, 'Administración no ve la ronda');
select pg_temp.login('a0000000-0000-0000-0000-000000000007');
select ok(jsonb_array_length(public.medication_round('11111111-1111-1111-1111-111111111111', pg_temp.d(-10)) -> 'patients' -> 0 -> 'doses') >= 1,
          'Enfermería ve la ronda con las tomas previstas');
select pg_temp.login('a0000000-0000-0000-0000-000000000004');
select is(public.record_administration('11111111-1111-1111-1111-111111111111', '91000000-0000-0000-0000-000000000001', 'administered', pg_temp.d(-10), pg_temp.t(-10)),
          null, 'Psiquiatría indica, no registra tomas');

-- Registrar a horario: un toque, con la hora actual.
select pg_temp.login('a0000000-0000-0000-0000-000000000007');
select set_config('test.a1', public.record_administration('11111111-1111-1111-1111-111111111111', '91000000-0000-0000-0000-000000000001', 'administered',
                  pg_temp.d(-10), pg_temp.t(-10))::text, true);
select ok((select administered_at > now() - interval '1 minute' and recorded_by = 'a0000000-0000-0000-0000-000000000007' from public.medication_administration where id = pg_temp.v('a1')),
          'Enfermería registra la toma con la hora actual y su usuario');
select throws_ok($$ select public.record_administration('11111111-1111-1111-1111-111111111111', '91000000-0000-0000-0000-000000000001', 'administered', pg_temp.d(-10), pg_temp.t(-10)) $$,
                 'P0001', 'Esa toma ya está registrada. Si la hora está mal, corregila.', 'Una toma no se registra dos veces');
select throws_like($$ select public.record_administration('11111111-1111-1111-1111-111111111111', '91000000-0000-0000-0000-000000000001', 'administered', pg_temp.d(180), pg_temp.t(180)) $$,
                   'Todavía no: se registra desde las %', 'Antes de la ventana no se registra');
select throws_ok($$ select public.record_administration('11111111-1111-1111-1111-111111111111', '91000000-0000-0000-0000-000000000001', 'administered', pg_temp.d(-10), '03:17') $$,
                 'P0001', 'Ese horario no corresponde a un esquema vigente: revisá la ronda.', 'Un horario que no está en el esquema se rechaza');

-- Registrar tarde: con la hora real, dentro del rango.
select throws_ok($$ select public.record_administration('11111111-1111-1111-1111-111111111111', '91000000-0000-0000-0000-000000000001', 'administered', pg_temp.d(-50), pg_temp.t(-50), now() + interval '20 minutes') $$,
                 'P0001', 'La hora de administración no puede ser futura.', 'La hora no es futura');
select throws_ok($$ select public.record_administration('11111111-1111-1111-1111-111111111111', '91000000-0000-0000-0000-000000000001', 'administered', pg_temp.d(-50), pg_temp.t(-50), now() - interval '4 hours') $$,
                 'P0001', 'La hora es demasiado anterior al horario previsto: revisala.', 'Ni muy anterior al horario previsto');
select set_config('test.a3', public.record_administration('11111111-1111-1111-1111-111111111111', '91000000-0000-0000-0000-000000000001', 'administered',
                  pg_temp.d(-50), pg_temp.t(-50), now() - interval '45 minutes')::text, true);
select ok((select recorded_at - administered_at > interval '40 minutes' from public.medication_administration where id = pg_temp.v('a3')),
          'Una toma registrada tarde guarda la hora real y la de registro');

-- No administrada: con motivo.
select throws_ok($$ select public.record_administration('11111111-1111-1111-1111-111111111111', '91000000-0000-0000-0000-000000000001', 'not_administered', pg_temp.d(-20), pg_temp.t(-20)) $$,
                 'P0001', 'Elegí el motivo por el que no se administró.', 'No administrada pide motivo');
select throws_ok($$ select public.record_administration('11111111-1111-1111-1111-111111111111', '91000000-0000-0000-0000-000000000001', 'not_administered', pg_temp.d(-20), pg_temp.t(-20), null, 'other') $$,
                 'P0001', 'Escribí el motivo.', '"Otro" pide escribirlo');
select set_config('test.a4', public.record_administration('11111111-1111-1111-1111-111111111111', '91000000-0000-0000-0000-000000000001', 'not_administered',
                  pg_temp.d(-20), pg_temp.t(-20), null, 'refused')::text, true);
select is((select status || '/' || reason_code from public.medication_administration where id = pg_temp.v('a4')), 'not_administered/refused', 'Registra el rechazo');

-- Corregir la hora: registro nuevo, el anterior queda.
select throws_ok($$ select public.correct_administration_time('11111111-1111-1111-1111-111111111111', pg_temp.v('a1'), now() - interval '5 minutes', '') $$,
                 'P0001', 'Escribí el motivo de la corrección.', 'Corregir pide motivo');
select set_config('test.a1b', public.correct_administration_time('11111111-1111-1111-1111-111111111111', pg_temp.v('a1'), now() - interval '8 minutes', 'Cargué la hora del registro')::text, true);
select results_eq($$ select count(*)::integer, count(*) filter (where replaces_id = pg_temp.v('a1'))::integer from public.medication_administration where id in (pg_temp.v('a1'), pg_temp.v('a1b')) $$,
                  $$ values (2, 1) $$, 'La corrección es un registro nuevo y el anterior sigue');
select throws_ok($$ select public.correct_administration_time('11111111-1111-1111-1111-111111111111', pg_temp.v('a1'), now() - interval '7 minutes', 'Otra vez') $$,
                 'P0001', 'Esa toma ya fue corregida: corregí el registro vigente.', 'Se corrige el registro vigente, no el reemplazado');
select throws_ok($$ select public.correct_administration_time('11111111-1111-1111-1111-111111111111', pg_temp.v('a4'), now(), 'x') $$,
                 'P0001', 'Solo se corrige la hora de una toma administrada.', 'Una no administrada no tiene hora para corregir');
select is((select jsonb_array_length(d -> 'administration' -> 'history')
           from jsonb_array_elements(public.medication_round('11111111-1111-1111-1111-111111111111', pg_temp.d(-10)) -> 'patients' -> 0 -> 'doses') d
           where d ->> 'scheduledTime' = to_char(pg_temp.t(-10), 'HH24:MI')), 1, 'La ronda muestra la corrección con el registro anterior');

-- A demanda.
select throws_ok($$ select public.record_administration('11111111-1111-1111-1111-111111111111', '91000000-0000-0000-0000-000000000002', 'administered', pg_temp.d(-10), pg_temp.t(-10)) $$,
                 'P0001', 'Una toma a demanda no tiene horario previsto.', 'A demanda no lleva horario previsto');
select isnt(public.record_administration('11111111-1111-1111-1111-111111111111', '91000000-0000-0000-0000-000000000002', 'administered'), null, 'Registra una toma a demanda');

reset role;
select throws_ok($$ update public.medication_administration set administered_at = now() where id = pg_temp.v('a3') $$,
                 '42501', null, 'Una toma registrada no se edita, ni desde la base');
select ok((select details ->> 'reason' = 'Cargué la hora del registro' from public.audit_log
           where institution_id = '11111111-1111-1111-1111-111111111111' and action_id = (select id from public.audit_action where code = 'medication_administration_corrected')), 'La corrección queda en la auditoría con el motivo');

-- Aislamiento.
select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select is((select count(*)::integer from public.medication_administration), 0, 'Administración no ve las tomas');
select pg_temp.login('b0000000-0000-0000-0000-000000000001');
select is((select count(*)::integer from public.medication_administration), 0, 'Dirección de B no ve las tomas de A');
select is(public.record_administration('11111111-1111-1111-1111-111111111111', '91000000-0000-0000-0000-000000000002', 'administered'), null, 'Dirección de B no registra en A');

-- Egreso: avisa las tomas de hoy sin registrar y saca al paciente de la ronda.
select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select is((public.discharge_preview('11111111-1111-1111-1111-111111111111', pg_temp.v('adm')) ->> 'pendingDoses')::integer,
          case when pg_temp.d(-30) = (now() at time zone 'America/Argentina/Mendoza')::date then 1 else 0 end, 'El egreso avisa las tomas previstas sin registrar');
select public.discharge_patient('11111111-1111-1111-1111-111111111111', pg_temp.v('adm'), 'medical', 'Mejoría');
select pg_temp.login('a0000000-0000-0000-0000-000000000007');
select throws_ok($$ select public.record_administration('11111111-1111-1111-1111-111111111111', '91000000-0000-0000-0000-000000000001', 'administered', pg_temp.d(-30), pg_temp.t(-30)) $$,
                 'P0001', 'El paciente no está internado: la ronda es de internación.', 'Después del egreso no se registran tomas');

select * from finish();
rollback;
