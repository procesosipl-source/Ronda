-- Tests de adendas y de quién ve la HC según el equipo tratante (flujo 08; reglas 1, 2, 3, 5, 6, 7 y 10).
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(48);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'direccion.a@ronda.test', '{"full_name":"Dirección A"}'),
  ('a0000000-0000-0000-0000-000000000002', 'coord.a@ronda.test',     '{"full_name":"Coordinación A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'admin.a@ronda.test',     '{"full_name":"Administración A"}'),
  ('a0000000-0000-0000-0000-000000000004', 'prof1.a@ronda.test',     '{"full_name":"Profesional uno"}'),
  ('a0000000-0000-0000-0000-000000000005', 'prof2.a@ronda.test',     '{"full_name":"Profesional dos"}'),
  ('b0000000-0000-0000-0000-000000000001', 'coord.b@ronda.test',     '{"full_name":"Coordinación B"}');

insert into public.institution (id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Institución A'),
  ('22222222-2222-2222-2222-222222222222', 'Institución B');

insert into public.membership (id, institution_id, user_id, role_id)
select m, i, u, (select id from public.role where code = r)
from (values
  ('c0000000-0000-0000-0000-000000000001'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000001'::uuid, 'director'),
  ('c0000000-0000-0000-0000-000000000002'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000002'::uuid, 'coordinator'),
  ('c0000000-0000-0000-0000-000000000003'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'administration'),
  ('c0000000-0000-0000-0000-000000000004'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000004'::uuid, 'professional'),
  ('c0000000-0000-0000-0000-000000000005'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000005'::uuid, 'professional'),
  ('c0000000-0000-0000-0000-000000000006'::uuid, '22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid, 'coordinator')
) as t(m, i, u, r);

insert into public.professional (id, institution_id, first_name, last_name, discipline_id, user_id, license_kind, license_province, license_number)
select p.id, '11111111-1111-1111-1111-111111111111', p.first_name, 'Ficticia',
       (select id from public.discipline where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'psychology'),
       p.usr, 'provincial', 'AR-M', p.number
from (values
  ('71000000-0000-0000-0000-000000000001'::uuid, 'Ana', 'a0000000-0000-0000-0000-000000000004'::uuid, '1234'),
  ('71000000-0000-0000-0000-000000000002'::uuid, 'Bea', 'a0000000-0000-0000-0000-000000000005'::uuid, '5678')
) as p(id, first_name, usr, number);

insert into public.patient (id, institution_id, first_name, last_name, chosen_name, document_type, document_number, birth_date, status_id)
values ('61000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Pac', 'Ficticio', 'Paz', 'dni', '30000001', date '1990-01-01',
        (select id from public.patient_status where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'admission'));

-- Solo Ana integra el equipo tratante.
insert into public.care_team_member (id, institution_id, patient_id, professional_id, team_role, valid_from)
values ('91000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001',
        '71000000-0000-0000-0000-000000000001', 'lead', '2026-01-01');

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

create function pg_temp.id(p_key text) returns uuid language sql as $$
  select nullif(current_setting('test.' || p_key, true), '')::uuid;
$$;

create function pg_temp.add(p_body text, p_addendum uuid default null) returns uuid language sql as $$
  select public.save_clinical_note_addendum_draft('11111111-1111-1111-1111-111111111111', pg_temp.id('n1'), p_body, p_addendum);
$$;

create function pg_temp.sign(p_addendum uuid, p_body text) returns boolean language sql as $$
  select public.sign_clinical_note_addendum('11111111-1111-1111-1111-111111111111', p_addendum, p_body);
$$;

create function pg_temp.addenda() returns integer language sql as $$
  select count(*)::int from public.clinical_note_addendum;
$$;

create function pg_temp.open(p_user uuid) returns text language sql as $$
  select pg_temp.login(p_user);
  select access || coalesce(' ' || display_name, '')
  from public.open_patient_record('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001');
$$;

-- Ana escribe y firma una evolución.
select pg_temp.login('a0000000-0000-0000-0000-000000000004');
select set_config('test.n1', public.save_clinical_note_draft('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001', 'Texto original')::text, true);
select public.sign_clinical_note('11111111-1111-1111-1111-111111111111', pg_temp.id('n1'), 'Texto original firmado');

-- ---------------------------------------------------------------------------
-- Borrador de adenda
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000005');
select is(pg_temp.add('Corrijo yo'), null, 'Otra profesional no agrega adendas a una evolución ajena');

select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select is(pg_temp.add('Corrijo yo'), null, 'Dirección no agrega adendas: solo el autor de la evolución');

select pg_temp.login('a0000000-0000-0000-0000-000000000004');
select throws_ok($$ select pg_temp.add('  ') $$, 'P0001', 'Escribí la adenda antes de guardar.', 'No se guarda una adenda vacía');

select set_config('test.a1', pg_temp.add('Donde dice martes')::text, true);
select isnt(pg_temp.id('a1'), null, 'La autora guarda un borrador de adenda');

select throws_ok(
  $$ select pg_temp.add('Otra') $$,
  'P0001', 'Esta evolución ya tiene una adenda en borrador. Seguí con esa.',
  'Una evolución tiene un solo borrador de adenda a la vez'
);

select is(pg_temp.add('Donde dice martes, es miércoles.', pg_temp.id('a1')), pg_temp.id('a1'), 'La autora sigue editando su borrador');
select is((select body from public.clinical_note_addendum where id = pg_temp.id('a1')), 'Donde dice martes, es miércoles.', 'Queda el texto nuevo');

select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select is(pg_temp.addenda(), 0, 'Dirección no ve borradores de adenda');

select pg_temp.login('a0000000-0000-0000-0000-000000000005');
select is(pg_temp.sign(pg_temp.id('a1'), 'Firmo yo'), false, 'Otra profesional no firma una adenda ajena');

-- ---------------------------------------------------------------------------
-- Firma
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000004');

select throws_ok($$ select pg_temp.sign(pg_temp.id('a1'), '') $$, 'P0001', 'Escribí la adenda antes de firmar.', 'No se firma vacía');
select ok(pg_temp.sign(pg_temp.id('a1'), 'Donde dice martes, es miércoles.'), 'La autora firma la adenda');

select results_eq(
  $$ select body, signed_by::text, signed_professional_name, signed_discipline_name, signed_license_number, professional_id::text, patient_id::text
     from public.clinical_note_addendum where id = pg_temp.id('a1') $$,
  $$ values ('Donde dice martes, es miércoles.', 'a0000000-0000-0000-0000-000000000004', 'Ana Ficticia', 'Psicología', '1234',
             '71000000-0000-0000-0000-000000000001', '61000000-0000-0000-0000-000000000001') $$,
  'Queda quién firmó, su nombre, disciplina y matrícula, y el paciente de la evolución'
);

select throws_ok($$ select pg_temp.sign(pg_temp.id('a1'), 'Otra vez') $$, 'P0001', 'Esta adenda ya está firmada.', 'No se firma dos veces');
select throws_ok(
  $$ select pg_temp.add('Cambio', pg_temp.id('a1')) $$,
  'P0001', 'Esta adenda ya está firmada: no se modifica.',
  'Una adenda firmada no se edita'
);
select throws_ok(
  $$ select public.discard_clinical_note_addendum_draft('11111111-1111-1111-1111-111111111111', pg_temp.id('a1')) $$,
  'P0001', 'Una adenda firmada no se descarta.',
  'Una adenda firmada no se descarta'
);

-- La original sigue intacta.
select is((select body from public.clinical_note where id = pg_temp.id('n1')), 'Texto original firmado', 'La evolución original no cambia');

-- ---------------------------------------------------------------------------
-- Quién lee la adenda
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select is(pg_temp.addenda(), 1, 'Dirección lee la adenda firmada');
select pg_temp.login('a0000000-0000-0000-0000-000000000002');
select is(pg_temp.addenda(), 1, 'Coordinación lee la adenda firmada');
select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select is(pg_temp.addenda(), 0, 'Administración no ve adendas');
select pg_temp.login('a0000000-0000-0000-0000-000000000005');
select is(pg_temp.addenda(), 0, 'Una profesional fuera del equipo no ve adendas');
select pg_temp.login('b0000000-0000-0000-0000-000000000001');
select is(pg_temp.addenda(), 0, 'Otra institución no ve adendas de A');
select is(pg_temp.add('Intento'), null, 'Otra institución no agrega adendas en A');

-- ---------------------------------------------------------------------------
-- Abrir la ficha
-- ---------------------------------------------------------------------------
select is(pg_temp.open('a0000000-0000-0000-0000-000000000004'), 'full', 'La profesional del equipo abre la ficha completa');
select is(pg_temp.open('a0000000-0000-0000-0000-000000000003'), 'full', 'Administración abre la ficha (sin lo clínico)');
select is(pg_temp.open('a0000000-0000-0000-0000-000000000005'), 'denied', 'Una profesional fuera del equipo no abre la ficha');
select is(pg_temp.open('b0000000-0000-0000-0000-000000000001'), 'denied', 'Otra institución no abre la ficha');

-- ---------------------------------------------------------------------------
-- Ana deja el equipo tratante: sigue viendo solo lo que firmó, y le agrega adendas.
-- ---------------------------------------------------------------------------
-- Antes, un borrador de evolución que ya no va a poder firmar.
select pg_temp.login('a0000000-0000-0000-0000-000000000004');
select set_config('test.n2', public.save_clinical_note_draft('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001', 'Borrador')::text, true);

reset role;
update public.care_team_member set valid_to = current_date, ended_at = now() where id = '91000000-0000-0000-0000-000000000001';

-- Bea entra al equipo y firma su propia evolución, que Ana no tiene que ver.
select pg_temp.login('a0000000-0000-0000-0000-000000000005');
reset role;
insert into public.care_team_member (institution_id, patient_id, professional_id, team_role, valid_from)
values ('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000002', 'lead', current_date);
select pg_temp.login('a0000000-0000-0000-0000-000000000005');
select public.sign_clinical_note('11111111-1111-1111-1111-111111111111',
  public.save_clinical_note_draft('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001', 'Evolución de Bea'), 'Evolución de Bea');

select pg_temp.login('a0000000-0000-0000-0000-000000000004');

select is((select count(*)::int from public.patient), 0, 'Quien dejó el equipo ya no ve al paciente');
select results_eq(
  $$ select body from public.clinical_note where signed_at is not null $$,
  $$ values ('Texto original firmado') $$,
  'Sigue viendo solo la evolución que firmó, no la de Bea'
);
select is(pg_temp.addenda(), 1, 'Y la adenda de su evolución');
select is(pg_temp.open('a0000000-0000-0000-0000-000000000004'), 'own_notes Paz Ficticio', 'Al abrir la ficha ve solo sus evoluciones, con el nombre elegido');
select results_eq(
  $$ select patient_id::text, display_name from public.my_former_patients('11111111-1111-1111-1111-111111111111') $$,
  $$ values ('61000000-0000-0000-0000-000000000001', 'Paz Ficticio') $$,
  'Lo encuentra entre los pacientes que atendió antes'
);

select set_config('test.a2', pg_temp.add('Agrego: la familia llamó después.')::text, true);
select isnt(pg_temp.id('a2'), null, 'Fuera del equipo, guarda una adenda a su propia evolución');
select ok(pg_temp.sign(pg_temp.id('a2'), 'Agrego: la familia llamó después.'), 'Y la firma');

select set_config('test.a3', pg_temp.add('Borrador que descarto')::text, true);
select ok(public.discard_clinical_note_addendum_draft('11111111-1111-1111-1111-111111111111', pg_temp.id('a3')), 'La autora descarta su borrador de adenda');
select is(pg_temp.addenda(), 2, 'El descartado deja de verse');

select pg_temp.login('a0000000-0000-0000-0000-000000000005');
select is(pg_temp.addenda(), 2, 'Bea, ahora en el equipo, lee las adendas de Ana');
select is((select count(*)::int from public.my_former_patients('11111111-1111-1111-1111-111111111111')), 0, 'Quien integra el equipo no lo ve como paciente anterior');

-- Si deja la institución (ya no es profesional ahí), no ve nada.
reset role;
update public.membership set deleted_at = now() where id = 'c0000000-0000-0000-0000-000000000004';
select pg_temp.login('a0000000-0000-0000-0000-000000000004');
select is((select count(*)::int from public.clinical_note), 0, 'Quien deja la institución deja de ver sus evoluciones');
select is(pg_temp.add('Intento'), null, 'Y no agrega adendas');

-- ---------------------------------------------------------------------------
-- La base sola (regla 5)
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '', true);

select is(
  (select content_hash from public.clinical_note_addendum where id = pg_temp.id('a1')),
  (select private.clinical_note_addendum_hash(a.id, n.id, n.content_hash, a.professional_id, a.signed_at, a.body)
     from public.clinical_note_addendum a join public.clinical_note n on n.id = a.clinical_note_id where a.id = pg_temp.id('a1')),
  'La huella de la adenda coincide, atada a la huella de la evolución'
);

select throws_ok(
  $$ update public.clinical_note_addendum set body = 'Reescrita' where id = pg_temp.id('a1') $$,
  '42501', 'Una adenda firmada no se modifica. Si hace falta otra corrección, agregá otra adenda.',
  'Ni la base misma modifica una adenda firmada'
);
select throws_ok(
  $$ delete from public.clinical_note_addendum where id = pg_temp.id('a1') $$,
  '42501', 'Este registro no se borra: se da de baja',
  'Una adenda no se borra'
);
select throws_ok(
  $$ update public.clinical_note_addendum set body = 'Otro' where id = pg_temp.id('a3') $$,
  '42501', 'Un borrador descartado no se modifica.',
  'Un borrador de adenda descartado no se modifica'
);

select pg_temp.login('a0000000-0000-0000-0000-000000000005');
select throws_ok(
  $$ insert into public.clinical_note_addendum (institution_id, clinical_note_id, patient_id, professional_id, body)
     values ('11111111-1111-1111-1111-111111111111', pg_temp.id('n1'), '61000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000002', 'Directo') $$,
  '42501', null,
  'La aplicación no escribe adendas sin las funciones del servidor'
);
reset role;
select set_config('request.jwt.claims', '', true);

-- ---------------------------------------------------------------------------
-- Auditoría
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id
   where a.code = 'clinical_note_addendum_signed' and l.institution_id = '11111111-1111-1111-1111-111111111111'
     and l.user_id = 'a0000000-0000-0000-0000-000000000004'),
  2,
  'Cada adenda firmada queda en la auditoría'
);
select is(
  (select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id
   where a.code = 'clinical_note_addendum_draft_discarded' and l.institution_id = '11111111-1111-1111-1111-111111111111'),
  1,
  'El descarte de una adenda queda en la auditoría'
);
select is(
  (select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id
   where a.code = 'access_denied' and l.institution_id = '11111111-1111-1111-1111-111111111111'
     and l.entity = 'patient' and l.record_id = '61000000-0000-0000-0000-000000000001'),
  2,
  'Abrir una ficha sin permiso queda como acceso denegado, con el paciente'
);
select is(
  (select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id
   where a.code = 'access_denied' and l.institution_id = '11111111-1111-1111-1111-111111111111' and l.entity = 'clinical_note_addendum'),
  5,
  'Cada intento de adenda sin permiso queda registrado'
);

select * from finish();
rollback;
