-- Tests de prestaciones y tarifario (reglas 1, 2, 3, 6 y 7).
-- Se corren con: npx supabase test db

begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(20);

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'direccion.a@ronda.test', '{"full_name":"Dirección A"}'),
  ('a0000000-0000-0000-0000-000000000003', 'admin.a@ronda.test',     '{"full_name":"Administración A"}'),
  ('a0000000-0000-0000-0000-000000000006', 'recep.a@ronda.test',     '{"full_name":"Recepción A"}'),
  ('b0000000-0000-0000-0000-000000000001', 'direccion.b@ronda.test', '{"full_name":"Dirección B"}');

insert into public.institution (id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Institución A'),
  ('22222222-2222-2222-2222-222222222222', 'Institución B');

insert into public.membership (institution_id, user_id, role_id)
select i, u, (select id from public.role where code = r)
from (values
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000001'::uuid, 'director'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000003'::uuid, 'administration'),
  ('11111111-1111-1111-1111-111111111111'::uuid, 'a0000000-0000-0000-0000-000000000006'::uuid, 'reception'),
  ('22222222-2222-2222-2222-222222222222'::uuid, 'b0000000-0000-0000-0000-000000000001'::uuid, 'director')
) as t(i, u, r);

insert into public.payer (id, institution_id, name, kind) values
  ('80000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'OSEP', 'social_security');

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;

create function pg_temp.svc() returns uuid language sql as $$ select nullif(current_setting('test.svc', true), '')::uuid; $$;

create function pg_temp.price(p_amount numeric, p_from date) returns uuid language sql as $$
  select public.set_price('11111111-1111-1111-1111-111111111111', pg_temp.svc(), '80000000-0000-0000-0000-000000000001', p_amount, p_from);
$$;

-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.save_service('11111111-1111-1111-1111-111111111111', 'Consulta', 'session') $$,
                 'P0001', 'Tu institución no tiene activo el módulo Obras sociales.', 'Sin el módulo no hay prestaciones');
reset role;
select private.activate_module('11111111-1111-1111-1111-111111111111', 'coverage');

select pg_temp.login('a0000000-0000-0000-0000-000000000006');
select is(public.save_service('11111111-1111-1111-1111-111111111111', 'Consulta', 'session'), null, 'Recepción no carga prestaciones');

select pg_temp.login('a0000000-0000-0000-0000-000000000003');
select set_config('test.svc', public.save_service('11111111-1111-1111-1111-111111111111', 'Consulta psicológica', 'session', '420101')::text, true);
select isnt(pg_temp.svc(), null, 'Administración carga una prestación con código');
select throws_ok($$ select public.save_service('11111111-1111-1111-1111-111111111111', 'Otra', 'session', '420101') $$,
                 'P0001', 'Ya hay una prestación con ese código.', 'No se repite el código');

select isnt(pg_temp.price(15000, '2027-01-01'), null, 'Carga el precio de OSEP desde el 1/1');
select throws_ok($$ select pg_temp.price(18000, '2027-01-01') $$, 'P0001', null, 'Un precio nuevo no puede regir desde la misma fecha que el actual');
select throws_ok($$ select pg_temp.price(0, '2027-03-01') $$, 'P0001', 'El precio tiene que ser mayor que cero.', 'El precio es mayor que cero');
select isnt(pg_temp.price(18000, '2027-03-01'), null, 'Cambia el precio desde el 1/3');

reset role;
select results_eq(
  $$ select amount, valid_from, valid_to from public.price_list_item order by valid_from $$,
  $$ values (15000.00::numeric(12,2), '2027-01-01'::date, '2027-02-28'::date), (18000.00::numeric(12,2), '2027-03-01'::date, null::date) $$,
  'El precio anterior se cierra el día antes y queda en el historial'
);
select is(private.price_on('11111111-1111-1111-1111-111111111111', pg_temp.svc(), '80000000-0000-0000-0000-000000000001', '2027-02-15'), 15000.00,
          'En febrero rige el precio viejo');
select is(private.price_on('11111111-1111-1111-1111-111111111111', pg_temp.svc(), '80000000-0000-0000-0000-000000000001', '2027-03-15'), 18000.00,
          'En marzo, el nuevo');
select results_eq(
  $$ select l.details ->> 'before', l.details ->> 'after' from public.audit_log l join public.audit_action a on a.id = l.action_id
     where a.code = 'price_changed' order by l.occurred_at $$,
  $$ values (null::text, '15000'), ('15000.00', '18000') $$,
  'Cada cambio de precio queda en la auditoría con el antes y el después'
);

select throws_ok($$ update public.price_list_item set amount = 1 where valid_to is null $$, '42501', null, 'Un precio no se cambia a mano, ni desde la base');
select throws_ok($$ update public.price_list_item set valid_to = '2027-12-31' where valid_from = '2027-01-01' $$, '42501', null,
                 'Un precio cerrado no se modifica');
select throws_ok($$ insert into public.price_list_item (institution_id, service_id, payer_id, amount, valid_from)
                    values ('11111111-1111-1111-1111-111111111111', pg_temp.svc(), '80000000-0000-0000-0000-000000000001', 1, '2027-02-01') $$,
                 '23P01', null, 'La base impide dos precios vigentes a la vez');
select throws_ok($$ delete from public.price_list_item $$, null, null, 'El historial de precios no se borra');

-- ---------------------------------------------------------------------------
select pg_temp.login('a0000000-0000-0000-0000-000000000006');
select is((select count(*)::int from public.price_list_item), 0, 'Recepción no ve los precios');
select is((select count(*)::int from public.service), 1, 'Recepción ve el catálogo de prestaciones');

select pg_temp.login('b0000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.service) + (select count(*)::int from public.price_list_item), 0, 'Dirección de otra institución no ve nada');
select is(public.set_price('11111111-1111-1111-1111-111111111111', pg_temp.svc(), '80000000-0000-0000-0000-000000000001', 1, '2028-01-01'), null,
          'Ni puede cargar precios en A');

select * from finish();
rollback;
