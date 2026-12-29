-- Datos de demo de internación, medicación y enfermería para ronda-dev-2 (solo desarrollo, todo ficticio, regla 8).
-- Es la misma sección del final de supabase/seed.sql, para un entorno que ya tiene el seed base (usuarios,
-- instituciones, pacientes y profesionales de Clínica Los Álamos). Las horas son relativas al momento en que se corre.
-- Se corre UNA vez: si Los Álamos ya tiene habitaciones, frena sin tocar nada. Todo va en una transacción.
--   npx supabase db query --linked -f supabase/demo/inpatient_demo.sql

begin;

do $$
begin
  if exists (select 1 from public.room where institution_id = 'a0000000-0000-0000-0000-00000000000a') then
    raise exception 'Los Álamos ya tiene habitaciones cargadas: la demo no se vuelve a cargar.';
  end if;
  if not exists (select 1 from public.patient where institution_id = 'a0000000-0000-0000-0000-00000000000a' and document_number in ('12.444.504', '45.333.403') having count(*) = 2) then
    raise exception 'Faltan los pacientes del seed base (Rosa Álvarez y Valentín Núñez).';
  end if;
end;
$$;

-- Módulos de Internación y de Enfermería y medicación, si no estuvieran activos.
select private.activate_module('a0000000-0000-0000-0000-00000000000a', code)
from unnest(array['inpatient', 'medication']) code
where not public.module_enabled('a0000000-0000-0000-0000-00000000000a', code);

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

commit;
