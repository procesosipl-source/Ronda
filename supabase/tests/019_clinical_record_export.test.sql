-- Tests de la exportación de la historia clínica (flujo 10; reglas 1, 2, 3 y 7).
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(12);


insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'direccion.a@ronda.test', '{"full_name":"Dirección A"}'),
  ('a0000000-0000-0000-0000-000000000002', 'coord.a@ronda.test',     '{"full_name":"Coordinación A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'recep.a@ronda.test',     '{"full_name":"Recepción A"}'),
  ('a0000000-0000-0000-0000-000000000004', 'prof1.a@ronda.test',     '{"full_name":"Profesional uno"}'),
  ('a0000000-0000-0000-0000-000000000005', 'prof2.a@ronda.test',     '{"full_name":"Profesional dos"}'),
  ('a0000000-0000-0000-0000-000000000006', 'admin.a@ronda.test',     '{"full_name":"Administración A"}'),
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
  ('c0000000-0000-0000-0000-000000000006'::uuid, '11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000006'::uuid, 'administration'),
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

-- Ruta del archivo de un documento del paciente de A.
create function pg_temp.path(p_doc text) returns text language sql as $$
  select '11111111-1111-1111-1111-111111111111/61000000-0000-0000-0000-000000000001/' || p_doc;
$$;

create function pg_temp.export_as(p_user uuid, p_institution uuid default '11111111-1111-1111-1111-111111111111') returns uuid language sql as $$
  select pg_temp.login(p_user);
  select public.start_clinical_record_export(p_institution, '61000000-0000-0000-0000-000000000001');
$$;

create function pg_temp.audits(p_code text, p_user uuid) returns integer language sql as $$
  select count(*)::int from public.audit_log l join public.audit_action a on a.id = l.action_id
  where a.code = p_code and l.user_id = p_user and l.record_id = '61000000-0000-0000-0000-000000000001';
$$;

-- Ana escribe y firma dos evoluciones; deja un borrador.
select pg_temp.login('a0000000-0000-0000-0000-000000000004');
select public.sign_clinical_note('11111111-1111-1111-1111-111111111111',
  public.save_clinical_note_draft('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001', 'Uno'), 'Uno');
select public.sign_clinical_note('11111111-1111-1111-1111-111111111111',
  public.save_clinical_note_draft('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001', 'Dos'), 'Dos');
select public.save_clinical_note_draft('11111111-1111-1111-1111-111111111111', '61000000-0000-0000-0000-000000000001', 'Borrador');

-- ---------------------------------------------------------------------------
select isnt(pg_temp.export_as('a0000000-0000-0000-0000-000000000004'), null, 'La profesional del equipo exporta la HC');
select isnt(pg_temp.export_as('a0000000-0000-0000-0000-000000000001'), null, 'Dirección exporta la HC');
select is(pg_temp.export_as('a0000000-0000-0000-0000-000000000005'), null, 'Una profesional fuera del equipo no exporta');
select is(pg_temp.export_as('a0000000-0000-0000-0000-000000000003'), null, 'Recepción no exporta');
select is(pg_temp.export_as('a0000000-0000-0000-0000-000000000006'), null, 'Administración no exporta');
select is(pg_temp.export_as('b0000000-0000-0000-0000-000000000001'), null, 'Dirección de otra institución no exporta');

reset role;
select results_eq(
  $$ select l.details - 'export_id' from public.audit_log l join public.audit_action a on a.id = l.action_id
     where a.code = 'clinical_record_exported' and l.user_id = 'a0000000-0000-0000-0000-000000000004' $$,
  $$ values ('{"notes": 2, "addenda": 0, "documents": 0}'::jsonb) $$,
  'La exportación queda en la auditoría con cuántos registros incluye, sin contar el borrador'
);
select is(pg_temp.audits('access_denied', 'a0000000-0000-0000-0000-000000000005'), 1, 'El intento de la profesional ajena queda como acceso denegado');
select is(pg_temp.audits('access_denied', 'a0000000-0000-0000-0000-000000000003'), 1, 'El de Recepción también');

select pg_temp.login('a0000000-0000-0000-0000-000000000004');
select throws_ok($$ select public.complete_clinical_record_export((select id from public.clinical_record_export limit 1), 'x', 'y') $$,
                 '42501', null, 'Nadie completa una exportación desde la aplicación: solo el servidor');
select is((select count(*)::int from public.clinical_record_export), 1, 'Cada uno ve solo sus exportaciones');

reset role;
select public.complete_clinical_record_export((select id from public.clinical_record_export order by requested_at limit 1), 'a/b/c.pdf', 'hash');
select throws_ok($$ update public.clinical_record_export set file_hash = 'otro' where storage_path = 'a/b/c.pdf' $$,
                 '42501', null, 'Una exportación terminada no se modifica');

select * from finish();
rollback;
