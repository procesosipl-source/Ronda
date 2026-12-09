-- Tests de evoluciones: borrador, firma y regla 5 (flujo 08; reglas 1, 2, 3, 5, 6, 7 y 10).
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(39);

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

insert into public.site (id, institution_id, name) values
  ('51000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Sede A1');

insert into public.membership (institution_id, user_id, role_id)
select i, u, (select id from public.role where code = r)
from (values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000001'::uuid, 'director'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000002'::uuid, 'coordinator'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'administration'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000004'::uuid, 'professional'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000005'::uuid, 'professional'),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid, 'coordinator')
) as t(i, u, r);

insert into public.professional (id, institution_id, first_name, last_name, discipline_id, user_id, license_kind, license_province, license_number)
select p.id, '11111111-1111-1111-1111-111111111111', p.first_name, 'Ficticia',
       (select id from public.discipline where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'psychology'),
       p.usr, p.kind, p.province, p.number
from (values
  ('71000000-0000-0000-0000-000000000001'::uuid, 'Ana',  'a0000000-0000-0000-0000-000000000004'::uuid, 'provincial', 'AR-M', '1234'),
  ('71000000-0000-0000-0000-000000000002'::uuid, 'Bea',  'a0000000-0000-0000-0000-000000000005'::uuid, null, null, null)
) as p(id, first_name, usr, kind, province, number);

insert into public.patient (id, institution_id, first_name, last_name, document_type, document_number, birth_date, status_id)
values ('61000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Pac', 'Ficticio', 'dni', '30000001', date '1990-01-01',
        (select id from public.patient_status where institution_id = '11111111-1111-1111-1111-111111111111' and code = 'admission'));

-- Solo Ana integra el equipo tratante.
insert into public.care_team_member (id, institution_id, patient_id, professional_id, team_role, valid_from)
values ('91000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001',
        '71000000-0000-0000-0000-000000000001', 'lead', '2026-01-01');

-- AP1: ayer, atendido. AP2: dentro de una semana, programado.
create function pg_temp.at_local(p_time time, p_days integer default 0) returns timestamptz language sql as $$
  select ((now() at time zone 'America/Argentina/Mendoza')::date + p_days + p_time) at time zone 'America/Argentina/Mendoza';
$$;

insert into public.appointment (id, institution_id, patient_id, professional_id, site_id, session_type_id, starts_at, ends_at, status)
select t.id, '11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001',
       '51000000-0000-0000-0000-000000000001',
       (select id from public.session_type where institution_id = '11111111-1111-1111-1111-111111111111' and name = 'Terapia individual'),
       t.starts, t.starts + interval '45 minutes', t.status
from (values
  ('81000000-0000-0000-0000-000000000001'::uuid, pg_temp.at_local('10:00', -1), 'attended'),
  ('81000000-0000-0000-0000-000000000002'::uuid, pg_temp.at_local('10:00', 7),  'scheduled')
) as t(id, starts, status);

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

create function pg_temp.save(p_body text, p_note uuid default null, p_appointment uuid default null) returns uuid language sql as $$
  select public.save_clinical_note_draft('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001', p_body, p_note, p_appointment);
$$;

create function pg_temp.note(p_key text) returns uuid language sql as $$
  select nullif(current_setting('test.' || p_key, true), '')::uuid;
$$;

create function pg_temp.visible() returns integer language sql as $$
  select count(*)::int from public.clinical_note;
$$;

-- ---------------------------------------------------------------------------
-- Borrador
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000005');

select is(pg_temp.save('Texto'), null, 'Un profesional fuera del equipo tratante no escribe evoluciones');

select pg_temp.login('a0000000-0000-0000-0000-000000000004');

select throws_ok($$ select pg_temp.save('   ') $$, 'P0001', 'Escribí la evolución antes de guardar.', 'No se guarda una evolución vacía');

select throws_ok(
  $$ select pg_temp.save('Texto', null, '81000000-0000-0000-0000-000000000002') $$,
  'P0001', 'La evolución se escribe de un turno en consulta o atendido.',
  'No se escribe la evolución de un turno que todavía no pasó'
);

select set_config('test.n1', pg_temp.save('Primer borrador', null, '81000000-0000-0000-0000-000000000001')::text, true);

select isnt(pg_temp.note('n1'), null, 'La profesional del equipo guarda un borrador de un turno atendido');

select results_eq(
  $$ select session_date = (pg_temp.at_local('10:00', -1) at time zone 'America/Argentina/Mendoza')::date, signed_at is null, body, origin
     from public.clinical_note where id = pg_temp.note('n1') $$,
  $$ values (true, true, 'Primer borrador', 'manual') $$,
  'El borrador toma la fecha del turno, sin firma'
);

select throws_ok(
  $$ select pg_temp.save('Otro', null, '81000000-0000-0000-0000-000000000001') $$,
  'P0001', 'Ese turno ya tiene tu evolución. Seguí con esa.',
  'Un turno tiene una sola evolución por profesional'
);

select is(pg_temp.save('Borrador corregido', pg_temp.note('n1')), pg_temp.note('n1'), 'La autora sigue editando su borrador');
select is((select body from public.clinical_note where id = pg_temp.note('n1')), 'Borrador corregido', 'Queda el texto nuevo');

select set_config('test.n2', pg_temp.save('Llamado de la familia')::text, true);

select is(
  (select session_date from public.clinical_note where id = pg_temp.note('n2')),
  (now() at time zone 'America/Argentina/Mendoza')::date,
  'Una evolución sin turno toma la fecha de hoy'
);

select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select is(pg_temp.visible(), 0, 'Dirección no ve borradores ajenos');

select pg_temp.login('a0000000-0000-0000-0000-000000000005');
select is(
  public.sign_clinical_note('11111111-1111-1111-1111-111111111111', pg_temp.note('n1'), 'Firmo yo'),
  false,
  'Otra profesional no firma una evolución ajena'
);

-- ---------------------------------------------------------------------------
-- Firma
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000004');

select throws_ok(
  $$ select public.sign_clinical_note('11111111-1111-1111-1111-111111111111', pg_temp.note('n1'), '') $$,
  'P0001', 'Escribí la evolución antes de firmar.',
  'No se firma vacía'
);

select ok(
  public.sign_clinical_note('11111111-1111-1111-1111-111111111111', pg_temp.note('n1'), 'Paciente angustiada. Se trabaja la adherencia.'),
  'La autora firma su evolución'
);

select results_eq(
  $$ select body, signed_by::text, signed_professional_name, signed_discipline_name, signed_license_kind, signed_license_province, signed_license_number
     from public.clinical_note where id = pg_temp.note('n1') $$,
  $$ values ('Paciente angustiada. Se trabaja la adherencia.', 'a0000000-0000-0000-0000-000000000004', 'Ana Ficticia', 'Psicología', 'provincial', 'AR-M', '1234') $$,
  'Queda el texto final, quién firmó y su nombre, disciplina y matrícula de ese momento'
);

select throws_ok(
  $$ select public.sign_clinical_note('11111111-1111-1111-1111-111111111111', pg_temp.note('n1'), 'Otra vez') $$,
  'P0001', 'Esta evolución ya está firmada.',
  'No se firma dos veces'
);

select throws_ok(
  $$ select pg_temp.save('Cambio después de firmar', pg_temp.note('n1')) $$,
  'P0001', 'Esta evolución ya está firmada: no se modifica. Las correcciones se agregan como adenda.',
  'Una firmada no se edita desde la aplicación'
);

select throws_ok(
  $$ select public.discard_clinical_note_draft('11111111-1111-1111-1111-111111111111', pg_temp.note('n1')) $$,
  'P0001', 'Una evolución firmada no se descarta.',
  'Una firmada no se descarta'
);

-- ---------------------------------------------------------------------------
-- Quién lee
-- ---------------------------------------------------------------------------
select is(pg_temp.visible(), 2, 'La autora ve su firmada y su borrador');

select pg_temp.login('a0000000-0000-0000-0000-000000000001');
select is(pg_temp.visible(), 1, 'Dirección lee la firmada');

select pg_temp.login('a0000000-0000-0000-0000-000000000002');
select is(pg_temp.visible(), 1, 'Coordinación lee la firmada');

select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select is(pg_temp.visible(), 0, 'Administración no ve evoluciones');

select pg_temp.login('a0000000-0000-0000-0000-000000000005');
select is(pg_temp.visible(), 0, 'Una profesional fuera del equipo no ve evoluciones');

select pg_temp.login('b0000000-0000-0000-0000-000000000001');
select is(pg_temp.visible(), 0, 'Otra institución no ve evoluciones de A');
select is(
  public.sign_clinical_note('11111111-1111-1111-1111-111111111111', pg_temp.note('n2'), 'Intento'),
  false,
  'Otra institución no firma evoluciones de A'
);

-- ---------------------------------------------------------------------------
-- Descartar un borrador
-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000004');

select ok(public.discard_clinical_note_draft('11111111-1111-1111-1111-111111111111', pg_temp.note('n2')), 'La autora descarta su borrador');
select is(pg_temp.visible(), 1, 'El descartado deja de verse');
select throws_ok(
  $$ select public.discard_clinical_note_draft('11111111-1111-1111-1111-111111111111', pg_temp.note('n2')) $$,
  'P0001', 'Este borrador ya se descartó.',
  'No se descarta dos veces'
);

select throws_ok(
  $$ insert into public.clinical_note (institution_id, patient_id, professional_id, session_date, body)
     values ('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001', '71000000-0000-0000-0000-000000000001', current_date, 'Directo') $$,
  '42501', null,
  'La aplicación no escribe evoluciones sin las funciones del servidor'
);

-- Si deja el equipo tratante, ya no firma su borrador.
select set_config('test.n3', pg_temp.save('Borrador que queda')::text, true);

reset role;
update public.care_team_member set valid_to = current_date, ended_at = now() where id = '91000000-0000-0000-0000-000000000001';
select pg_temp.login('a0000000-0000-0000-0000-000000000004');

select is(
  public.sign_clinical_note('11111111-1111-1111-1111-111111111111', pg_temp.note('n3'), 'Firmo igual'),
  false,
  'Quien dejó el equipo tratante ya no firma'
);

-- ---------------------------------------------------------------------------
-- La base sola (regla 5)
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '', true);

select is(
  (select content_hash from public.clinical_note where id = pg_temp.note('n1')),
  (select private.clinical_note_hash(id, patient_id, professional_id, session_date, signed_at, body) from public.clinical_note where id = pg_temp.note('n1')),
  'La huella coincide con el texto firmado'
);

select isnt(
  (select content_hash from public.clinical_note where id = pg_temp.note('n1')),
  (select private.clinical_note_hash(id, patient_id, professional_id, session_date, signed_at, body || '.') from public.clinical_note where id = pg_temp.note('n1')),
  'Un solo carácter distinto cambia la huella'
);

select throws_ok(
  $$ update public.clinical_note set body = 'Reescrita' where id = pg_temp.note('n1') $$,
  '42501', 'Una evolución firmada no se modifica. Las correcciones se agregan como adenda.',
  'Ni la base misma modifica una firmada'
);

select throws_ok(
  $$ update public.clinical_note set signed_at = null where id = pg_temp.note('n1') $$,
  '42501', 'Una evolución firmada no se modifica. Las correcciones se agregan como adenda.',
  'Ni le quita la firma'
);

select throws_ok(
  $$ delete from public.clinical_note where id = pg_temp.note('n1') $$,
  '42501', 'Este registro no se borra: se da de baja',
  'Una evolución no se borra'
);

select throws_ok(
  $$ update public.clinical_note set body = 'Otro' where id = pg_temp.note('n2') $$,
  '42501', 'Un borrador descartado no se modifica.',
  'Un descartado no se modifica'
);

select throws_ok(
  $$ update public.clinical_note set patient_id = patient_id, session_date = session_date - 1 where id = pg_temp.note('n3') $$,
  '42501', 'El paciente, el profesional, el turno y la fecha de una evolución no se cambian.',
  'La fecha de un borrador no se cambia'
);

-- ---------------------------------------------------------------------------
-- Auditoría
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id
   where a.code = 'clinical_note_signed' and l.institution_id = '11111111-1111-1111-1111-111111111111'
     and l.user_id = 'a0000000-0000-0000-0000-000000000004'),
  1,
  'La firma queda en la auditoría, con quién firmó'
);

select is(
  (select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id
   where a.code = 'clinical_note_draft_discarded' and l.institution_id = '11111111-1111-1111-1111-111111111111'),
  1,
  'El descarte queda en la auditoría'
);

select is(
  (select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id
   where a.code = 'access_denied' and l.institution_id = '11111111-1111-1111-1111-111111111111' and l.entity = 'clinical_note'),
  4,
  'Cada intento sin permiso queda registrado'
);

select * from finish();
rollback;
