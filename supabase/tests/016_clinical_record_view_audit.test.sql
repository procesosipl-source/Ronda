-- Tests de la auditoría de lectura de la historia clínica (flujos 10 y 22; reglas 1, 2, 3 y 7).
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(22);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'direccion.a@ronda.test', '{"full_name":"Dirección A"}'),
  ('a0000000-0000-0000-0000-000000000002', 'coord.a@ronda.test',     '{"full_name":"Coordinación A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'recep.a@ronda.test',     '{"full_name":"Recepción A"}'),
  ('a0000000-0000-0000-0000-000000000004', 'prof1.a@ronda.test',     '{"full_name":"Profesional uno"}'),
  ('a0000000-0000-0000-0000-000000000005', 'prof2.a@ronda.test',     '{"full_name":"Profesional dos"}'),
  ('b0000000-0000-0000-0000-000000000001', 'direccion.b@ronda.test', '{"full_name":"Dirección B"}');

insert into public.institution (id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Institución A'),
  ('22222222-2222-2222-2222-222222222222', 'Institución B');

insert into public.membership (id, institution_id, user_id, role_id)
select m, i, u, (select id from public.role where code = r)
from (values
  ('c0000000-0000-0000-0000-000000000001'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000001'::uuid, 'director'),
  ('c0000000-0000-0000-0000-000000000002'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000002'::uuid, 'coordinator'),
  ('c0000000-0000-0000-0000-000000000003'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'reception'),
  ('c0000000-0000-0000-0000-000000000004'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000004'::uuid, 'professional'),
  ('c0000000-0000-0000-0000-000000000005'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000005'::uuid, 'professional'),
  ('c0000000-0000-0000-0000-000000000006'::uuid, '22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid, 'director')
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
values ('61000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Pac', 'Ficticio', 'dni', '30000001', date '1990-01-01',
        (select id from public.patient_status where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'admission'));

-- Solo Ana integra el equipo tratante.
insert into public.care_team_member (id, institution_id, patient_id, professional_id, team_role, valid_from)
values ('91000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001',
        '71000000-0000-0000-0000-000000000001', 'lead', '2026-01-01');

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

create function pg_temp.view_as(p_user uuid, p_institution uuid default '11111111-1111-1111-1111-111111111111') returns boolean language sql as $$
  select pg_temp.login(p_user);
  select public.record_clinical_record_view(p_institution, '61000000-0000-0000-0000-000000000001');
$$;

-- Cuántas veces quedó registrado que alguien vio la HC del paciente (se cuenta como superusuario).
create function pg_temp.views(p_user uuid) returns integer language sql as $$
  select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id
  where a.code = 'clinical_record_viewed' and l.record_id = '61000000-0000-0000-0000-000000000001' and l.user_id = p_user;
$$;

create function pg_temp.denied(p_user uuid) returns integer language sql as $$
  select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id
  where a.code = 'access_denied' and l.entity = 'patient' and l.record_id = '61000000-0000-0000-0000-000000000001' and l.user_id = p_user;
$$;

-- Ana escribe y firma una evolución.
select pg_temp.login('a0000000-0000-0000-0000-000000000004');
select set_config('test.n1', public.save_clinical_note_draft('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001', 'Texto')::text, true);
select public.sign_clinical_note('11111111-1111-1111-1111-111111111111', nullif(current_setting('test.n1'), '')::uuid, 'Texto firmado');

-- ---------------------------------------------------------------------------
-- Quién puede abrir la HC, y que quede registrado
-- ---------------------------------------------------------------------------
select ok(pg_temp.view_as('a0000000-0000-0000-0000-000000000004'), 'La profesional del equipo tratante abre la HC');
select is(pg_temp.view_as('a0000000-0000-0000-0000-000000000005'), false, 'Una profesional fuera del equipo tratante no la abre');
select is(pg_temp.view_as('a0000000-0000-0000-0000-000000000003'), false, 'Recepción no abre la HC');
select is(pg_temp.view_as('b0000000-0000-0000-0000-000000000001'), false, 'Dirección de otra institución no abre la HC (con la institución del paciente)');
select is(pg_temp.view_as('b0000000-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222'), false,
          'Dirección de otra institución no abre la HC (con su propia institución)');

reset role;
select is(pg_temp.views('a0000000-0000-0000-0000-000000000004'), 1, 'Queda registrado que la profesional vio la HC');
select results_eq(
  $$ select l.institution_id::text, l.entity, l.user_name, l.role_codes, l.details
     from public.audit_log l join public.audit_action a on a.id = l.action_id
     where a.code = 'clinical_record_viewed' and l.user_id = 'a0000000-0000-0000-0000-000000000004' $$,
  $$ values ('11111111-1111-1111-1111-111111111111', 'patient', 'Profesional uno', array['professional'], '{"access":"full"}'::jsonb) $$,
  'El registro dice quién, con qué rol, sobre qué paciente y qué pudo ver'
);
select is(pg_temp.denied('a0000000-0000-0000-0000-000000000005'), 1, 'El intento de la profesional ajena queda como acceso denegado');
select is(pg_temp.denied('a0000000-0000-0000-0000-000000000003'), 1, 'El intento de Recepción queda como acceso denegado');
select results_eq(
  $$ select l.institution_id::text, a.code from public.audit_log l join public.audit_action a on a.id = l.action_id
     where l.user_id = 'b0000000-0000-0000-0000-000000000001' $$,
  $$ values ('11111111-1111-1111-1111-111111111111', 'access_denied') $$,
  'El intento desde otra institución queda como acceso denegado en la auditoría de A, y nada como lectura'
);

-- ---------------------------------------------------------------------------
-- Volver a abrirla dentro del rato no se registra de nuevo.
-- En un test la hora no avanza: los registros "viejos" se cargan a mano como superusuario.
-- ---------------------------------------------------------------------------
select ok(pg_temp.view_as('a0000000-0000-0000-0000-000000000004'), 'La vuelve a abrir');
reset role;
select is(pg_temp.views('a0000000-0000-0000-0000-000000000004'), 1, 'Dentro de los 30 minutos no se registra otra vez');

insert into public.audit_log (institution_id, occurred_at, user_id, user_name, action_id, entity, record_id, details)
select '11111111-1111-1111-1111-111111111111'::uuid, now() - interval '1 hour', u, n,
       (select id from public.audit_action where code = 'clinical_record_viewed'), 'patient', '61000000-0000-0000-0000-000000000001'::uuid, '{"access":"full"}'::jsonb
from (values ('a0000000-0000-0000-0000-000000000001'::uuid, 'Dirección A'), ('a0000000-0000-0000-0000-000000000002'::uuid, 'Coordinación A')) as t(u, n);

select ok(pg_temp.view_as('a0000000-0000-0000-0000-000000000002'), 'Coordinación abre la HC');
reset role;
select is(pg_temp.views('a0000000-0000-0000-0000-000000000002'), 2, 'Su registro anterior es de hace una hora: con 30 minutos, se registra de nuevo');

update public.institution_setting set record_view_audit_minutes = 120 where institution_id = '11111111-1111-1111-1111-111111111111';
select ok(pg_temp.view_as('a0000000-0000-0000-0000-000000000001'), 'Dirección abre la HC');
reset role;
select is(pg_temp.views('a0000000-0000-0000-0000-000000000001'), 1, 'Con 120 minutos configurados, el registro de hace una hora todavía alcanza');
select throws_ok(
  $$ update public.institution_setting set record_view_audit_minutes = 0 where institution_id = '11111111-1111-1111-1111-111111111111' $$,
  '23514', null, 'El rato va de 1 a 1440 minutos'
);

-- ---------------------------------------------------------------------------
-- Quien dejó el equipo tratante: ve solo lo que firmó, y también queda registrado
-- ---------------------------------------------------------------------------
update public.care_team_member set valid_to = current_date, ended_at = now() where id = '91000000-0000-0000-0000-000000000001';
select ok(pg_temp.view_as('a0000000-0000-0000-0000-000000000004'), 'Ana, que dejó el equipo, abre sus evoluciones firmadas');
reset role;
select is(
  (select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id
   where a.code = 'clinical_record_viewed' and l.user_id = 'a0000000-0000-0000-0000-000000000004' and l.details = '{"access":"own_notes"}'::jsonb),
  1,
  'Queda registrado, con que vio solo sus evoluciones'
);

-- ---------------------------------------------------------------------------
-- Personas de la auditoría: solo Dirección, solo su institución
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select ok(
  (select count(*) from public.audit_people('11111111-1111-1111-1111-111111111111')) >= 4,
  'Dirección ve la lista de personas de la auditoría'
);
select pg_temp.login('a0000000-0000-0000-0000-000000000002');
select is((select count(*)::int from public.audit_people('11111111-1111-1111-1111-111111111111')), 0, 'Coordinación no ve personas de la auditoría');
select pg_temp.login('b0000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.audit_people('11111111-1111-1111-1111-111111111111')), 0, 'Dirección de otra institución no ve las personas de A');

select * from finish();
rollback;
