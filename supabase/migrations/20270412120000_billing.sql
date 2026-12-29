-- Semanas 26 y 27 — Prefacturación del mes, exportación y cierre de período (flujo 19).
-- Reglas 1, 2, 3, 6, 7, 10 y 11 de CLAUDE.md. Decisiones del 29/12/2026 (ADR 0023):
--   · La prefacturación se calcula en la base (private.billing_lines): por paciente, la prestación de las reglas a la
--     fecha del mes, la cantidad (sesiones atendidas, 1 por módulo, días de internación) y el precio vigente.
--   · Mes futuro: estimación (frecuencia semanal × semanas del mes). No se cierra ni se exporta.
--   · El cierre se bloquea con "No definido", y también sin precio o sin cobertura: las tres hacen perder plata sin aviso.
--   · Cerrar es una sola operación: guarda la foto (billing_snapshot_line), pasa las autorizaciones a Presentada y
--     marca el período. Desde ahí la base rechaza cambios en turnos, autorizaciones (salvo el cobro) y precios del mes.
--   · Reabrir: solo Dirección, con motivo. La foto anterior queda, atada a su cierre.

create table public.billing_period (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institution (id),
  period date not null check (extract(day from period) = 1),
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default clock_timestamp(),
  unique (institution_id, id),
  unique (institution_id, period)
);

comment on table public.billing_period is 'Mes de facturación de una institución. Cerrado: no se modifica. Su historia está en billing_period_event.';

create trigger reject_delete before delete on public.billing_period
  for each row execute function private.reject_delete();

create table public.billing_period_event (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  billing_period_id uuid not null,
  kind text not null check (kind in ('closed', 'reopened')),
  reason text,
  patient_count integer,
  total_amount numeric(14, 2),
  submitted_authorizations integer,
  occurred_at timestamptz not null default clock_timestamp(),
  occurred_by uuid references public.user_profile (id),
  unique (institution_id, id),
  check (kind <> 'reopened' or length(trim(coalesce(reason, ''))) > 0),
  foreign key (institution_id, billing_period_id) references public.billing_period (institution_id, id)
);

comment on table public.billing_period_event is 'Cada cierre y reapertura de un período, con quién, cuándo, motivo y totales. Solo inserción.';

create trigger reject_change before update or delete on public.billing_period_event
  for each row execute function private.reject_change();

-- La foto del cierre: lo facturado, congelado.
create table public.billing_snapshot_line (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  event_id uuid not null,
  patient_id uuid not null,
  patient_name text not null,
  document_number text,
  member_number text,
  payer_id uuid not null,
  payer_name text not null,
  service_id uuid not null,
  service_code text,
  service_name text not null,
  source text not null check (source in ('rule', 'exception')),
  quantity numeric(10, 2) not null,
  unit_price numeric(12, 2) not null,
  amount numeric(14, 2) not null,
  authorization_id uuid,
  unique (institution_id, id),
  foreign key (institution_id, event_id) references public.billing_period_event (institution_id, id),
  foreign key (institution_id, patient_id) references public.patient (institution_id, id),
  foreign key (institution_id, payer_id) references public.payer (institution_id, id),
  foreign key (institution_id, service_id) references public.service (institution_id, id),
  foreign key (institution_id, authorization_id) references public.payer_authorization (institution_id, id)
);

comment on table public.billing_snapshot_line is 'Foto de la prefacturación al cerrar el período: paciente, obra social, prestación, cantidad, precio e importe. No cambia.';

create index billing_snapshot_line_event_idx on public.billing_snapshot_line (institution_id, event_id);

create trigger reject_change before update or delete on public.billing_snapshot_line
  for each row execute function private.reject_change();

insert into public.audit_action (code, name) values
  ('billing_period_closed',   'Cerró un período de facturación'),
  ('billing_period_reopened', 'Reabrió un período de facturación'),
  ('billing_exported',        'Exportó la prefacturación');

-- ---------------------------------------------------------------------------
-- Auxiliares
-- ---------------------------------------------------------------------------
create function private.period_closed(p_institution_id uuid, p_date date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.billing_period
                 where institution_id = p_institution_id and period = date_trunc('month', p_date)::date and status = 'closed');
$$;

revoke all on function private.period_closed(uuid, date) from public;

-- Días internado en el mes. La semana 34 la reescribe con las internaciones.
create function private.patient_inpatient_days(p_institution_id uuid, p_patient_id uuid, p_period date)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select 0;
$$;

revoke all on function private.patient_inpatient_days(uuid, uuid, date) from public;

-- Líneas de la prefacturación de un mes, calculadas. problem: undefined | no_price | no_coverage | null.
create function private.billing_lines(p_institution_id uuid, p_period date)
returns table (
  patient_id uuid, patient_name text, document_number text, member_number text,
  payer_id uuid, payer_name text, service_id uuid, service_code text, service_name text, unit text,
  source text, quantity numeric, unit_price numeric, amount numeric, problem text, authorization_id uuid, authorization_status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ref date := private.period_reference_date(p_period);
  v_from timestamptz := p_period::timestamp at time zone 'America/Argentina/Mendoza';
  v_to timestamptz := (p_period + interval '1 month')::timestamp at time zone 'America/Argentina/Mendoza';
  v_future boolean := p_period > private.local_today();
  v_weeks numeric := round(extract(day from (p_period + interval '1 month - 1 day')) / 7.0, 1);
begin
  return query
  with candidates as (
    select p.id, coalesce(p.chosen_name, p.first_name) || ' ' || p.last_name as name, p.document_number
    from public.patient p
    where p.institution_id = p_institution_id
      and (exists (select 1 from public.appointment a
                   where a.institution_id = p.institution_id and a.patient_id = p.id and a.status = 'attended'
                     and a.starts_at >= v_from and a.starts_at < v_to)
           or (p.deleted_at is null and exists (select 1 from public.patient_status st
                   where st.id = private.patient_status_on(p.institution_id, p.id, v_ref) and st.is_billable)))
  ),
  resolved as (
    select c.*, r.service_id as svc, r.source as src, r.payer_id as pay, r.weekly_frequency as freq,
           (select count(*) from public.appointment a
             where a.institution_id = p_institution_id and a.patient_id = c.id and a.status = 'attended'
               and a.starts_at >= v_from and a.starts_at < v_to) as attended
    from candidates c
    cross join lateral private.resolve_coverage(p_institution_id, c.id, v_ref) r
  ),
  priced as (
    select rs.*, s.code, s.name as sname, s.unit,
           case
             when rs.svc is null then 0::numeric
             when s.unit = 'inpatient_day' then private.patient_inpatient_days(p_institution_id, rs.id, p_period)::numeric
             when s.unit = 'module' then case when v_future or rs.attended > 0 then 1::numeric else 0::numeric end
             when v_future then (rs.freq * v_weeks)::numeric
             else rs.attended::numeric
           end as qty,
           private.price_on(p_institution_id, rs.svc, rs.pay, v_ref) as price
    from resolved rs
    left join public.service s on s.id = rs.svc
  )
  select pr.id, pr.name, pr.document_number,
         (select c.member_number from public.patient_coverage c
           where c.institution_id = p_institution_id and c.patient_id = pr.id and c.payer_id = pr.pay
             and c.valid_from <= v_ref and (c.valid_to is null or c.valid_to > v_ref) limit 1),
         pr.pay, py.name, pr.svc, pr.code, pr.sname, pr.unit,
         pr.src, pr.qty, pr.price, round(pr.qty * coalesce(pr.price, 0), 2),
         case when pr.pay is null then 'no_coverage' when pr.svc is null then 'undefined' when pr.price is null then 'no_price' end,
         au.id, au.status
  from priced pr
  left join public.payer py on py.id = pr.pay
  left join lateral (select a.id, a.status from public.payer_authorization a
                     where a.institution_id = p_institution_id and a.patient_id = pr.id and a.period = p_period and a.service_id = pr.svc
                     limit 1) au on true
  -- Sin problema y sin cantidad no hay nada que facturar.
  where pr.qty > 0 or pr.pay is null or pr.svc is null;
end;
$$;

revoke all on function private.billing_lines(uuid, date) from public;

-- ---------------------------------------------------------------------------
-- Ver la prefacturación de un mes: calculada, estimada o la foto del cierre.
-- ---------------------------------------------------------------------------
create function public.billing_preview(p_institution_id uuid, p_period date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_period date;
  v_today date := private.local_today();
  v_state text;
  v_event public.billing_period_event%rowtype;
  v_lines jsonb;
begin
  if auth.uid() is null or not private.can_manage_authorizations(p_institution_id) then
    return null;
  end if;
  v_period := private.require_period_window(p_period);

  if private.period_closed(p_institution_id, v_period) then
    v_state := 'closed';
    select e.* into v_event from public.billing_period_event e
    join public.billing_period bp on bp.id = e.billing_period_id
    where bp.institution_id = p_institution_id and bp.period = v_period and e.kind = 'closed'
    order by e.occurred_at desc limit 1;
    select coalesce(jsonb_agg(jsonb_build_object(
             'patientId', l.patient_id, 'patientName', l.patient_name, 'documentNumber', l.document_number, 'memberNumber', l.member_number,
             'payerId', l.payer_id, 'payerName', l.payer_name, 'serviceCode', l.service_code, 'serviceName', l.service_name,
             'source', l.source, 'quantity', l.quantity, 'unitPrice', l.unit_price, 'amount', l.amount, 'problem', null,
             'authorizationStatus', (select a.status from public.payer_authorization a where a.id = l.authorization_id))
           order by l.payer_name, l.patient_name), '[]'::jsonb)
      into v_lines
    from public.billing_snapshot_line l where l.event_id = v_event.id;
  else
    v_state := case when v_period > v_today then 'estimate'
                    when (v_period + interval '1 month')::date <= v_today then 'ended'
                    else 'current' end;
    select coalesce(jsonb_agg(jsonb_build_object(
             'patientId', l.patient_id, 'patientName', l.patient_name, 'documentNumber', l.document_number, 'memberNumber', l.member_number,
             'payerId', l.payer_id, 'payerName', l.payer_name, 'serviceCode', l.service_code, 'serviceName', l.service_name,
             'source', l.source, 'quantity', l.quantity, 'unitPrice', l.unit_price, 'amount', l.amount, 'problem', l.problem,
             'authorizationStatus', l.authorization_status)
           order by l.payer_name nulls first, l.patient_name), '[]'::jsonb)
      into v_lines
    from private.billing_lines(p_institution_id, v_period) l;
  end if;

  return jsonb_build_object(
    'period', v_period,
    'state', v_state,
    'lines', v_lines,
    'closedAt', v_event.occurred_at,
    'closedBy', (select full_name from public.user_profile where id = v_event.occurred_by),
    'lastReopen', (select jsonb_build_object('at', e.occurred_at, 'reason', e.reason, 'by', (select full_name from public.user_profile where id = e.occurred_by))
                   from public.billing_period_event e join public.billing_period bp on bp.id = e.billing_period_id
                   where bp.institution_id = p_institution_id and bp.period = v_period and e.kind = 'reopened'
                   order by e.occurred_at desc limit 1)
  );
end;
$$;

-- Deja en la auditoría cada exportación (flujo 19). El archivo lo arma la pantalla con lo que muestra.
create function public.record_billing_export(p_institution_id uuid, p_period date, p_payer_id uuid default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period date;
begin
  if auth.uid() is null or not private.can_manage_authorizations(p_institution_id) then
    return private.deny_professional_management(p_institution_id, 'billing_period', 'Intentó exportar la prefacturación sin permiso');
  end if;
  v_period := private.require_period_window(p_period);
  if v_period > private.local_today() then
    raise exception 'Una estimación no se exporta: no es una prefacturación.';
  end if;
  perform private.write_audit(p_institution_id, 'billing_exported', 'billing_period', null,
    jsonb_build_object('period', v_period, 'payer', (select name from public.payer where id = p_payer_id and institution_id = p_institution_id),
                       'closed', private.period_closed(p_institution_id, v_period)));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Cerrar (regla 10: una sola transacción)
-- ---------------------------------------------------------------------------
create function public.close_billing_period(p_institution_id uuid, p_period date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period date;
  v_bp public.billing_period%rowtype;
  v_problems integer;
  v_event uuid;
  v_patients integer;
  v_total numeric;
  v_submitted integer;
begin
  if auth.uid() is null or not private.can_manage_authorizations(p_institution_id) then
    perform private.deny_professional_management(p_institution_id, 'billing_period', 'Intentó cerrar un período sin permiso');
    return null;
  end if;
  perform private.require_coverage_module(p_institution_id);
  v_period := private.require_period_window(p_period);
  if (v_period + interval '1 month')::date > private.local_today() then
    raise exception 'Un mes se cierra cuando terminó.';
  end if;

  insert into public.billing_period (institution_id, period) values (p_institution_id, v_period)
  on conflict (institution_id, period) do nothing;
  select * into v_bp from public.billing_period where institution_id = p_institution_id and period = v_period for update;
  if v_bp.status = 'closed' then
    raise exception 'Ese mes ya está cerrado.';
  end if;

  drop table if exists pg_temp.billing_close_lines;
  create temporary table billing_close_lines on commit drop as
    select * from private.billing_lines(p_institution_id, v_period);
  select count(*) into v_problems from billing_close_lines where problem is not null;
  if v_problems > 0 then
    raise exception 'No se puede cerrar: hay % paciente(s) para resolver (No definido, sin precio o sin cobertura).', v_problems;
  end if;

  -- Cerrar es presentar: las Autorizadas del mes pasan a Presentada (antes de marcar el período cerrado).
  perform set_config('app.authorization_reason', 'Cierre del período', true);
  update public.payer_authorization set status = 'submitted'
   where institution_id = p_institution_id and period = v_period and status = 'authorized';
  get diagnostics v_submitted = row_count;
  perform set_config('app.authorization_reason', '', true);

  select count(distinct patient_id), coalesce(sum(amount), 0) into v_patients, v_total from billing_close_lines;
  insert into public.billing_period_event (institution_id, billing_period_id, kind, patient_count, total_amount, submitted_authorizations, occurred_by)
  values (p_institution_id, v_bp.id, 'closed', v_patients, v_total, v_submitted, auth.uid())
  returning id into v_event;

  insert into public.billing_snapshot_line (institution_id, event_id, patient_id, patient_name, document_number, member_number,
                                            payer_id, payer_name, service_id, service_code, service_name, source, quantity, unit_price, amount, authorization_id)
  select p_institution_id, v_event, patient_id, patient_name, document_number, member_number,
         payer_id, payer_name, service_id, service_code, service_name, source, quantity, unit_price, amount, authorization_id
  from billing_close_lines;

  update public.billing_period set status = 'closed' where id = v_bp.id;

  perform private.write_audit(p_institution_id, 'billing_period_closed', 'billing_period', v_bp.id,
    jsonb_build_object('period', v_period, 'patients', v_patients, 'total', v_total, 'submitted_authorizations', v_submitted));
  return jsonb_build_object('patients', v_patients, 'total', v_total, 'submittedAuthorizations', v_submitted);
end;
$$;

-- Reabrir: solo Dirección, con motivo. Las Presentadas (no cobradas) vuelven a Autorizada.
create function public.reopen_billing_period(p_institution_id uuid, p_period date, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bp public.billing_period%rowtype;
  v_count integer;
begin
  if not private.require_director(p_institution_id, 'Intentó reabrir un período de facturación') then
    return false;
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Escribí por qué se reabre el período.';
  end if;
  select * into v_bp from public.billing_period
  where institution_id = p_institution_id and period = date_trunc('month', p_period)::date for update;
  if v_bp.id is null or v_bp.status <> 'closed' then
    raise exception 'Ese mes no está cerrado.';
  end if;
  update public.billing_period set status = 'open' where id = v_bp.id;

  perform set_config('app.authorization_reason', 'Reapertura del período: ' || trim(p_reason), true);
  update public.payer_authorization set status = 'authorized'
   where institution_id = p_institution_id and period = v_bp.period and status = 'submitted';
  get diagnostics v_count = row_count;
  perform set_config('app.authorization_reason', '', true);

  insert into public.billing_period_event (institution_id, billing_period_id, kind, reason, submitted_authorizations, occurred_by)
  values (p_institution_id, v_bp.id, 'reopened', trim(p_reason), v_count, auth.uid());
  perform private.write_audit(p_institution_id, 'billing_period_reopened', 'billing_period', v_bp.id,
    jsonb_build_object('period', v_bp.period, 'reason', trim(p_reason), 'authorizations_back_to_authorized', v_count));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Lo que la base rechaza en un período cerrado (flujo 19)
-- ---------------------------------------------------------------------------
create function private.reject_closed_period_appointment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.period_closed(new.institution_id, (new.starts_at at time zone 'America/Argentina/Mendoza')::date)
     or (tg_op = 'UPDATE' and private.period_closed(old.institution_id, (old.starts_at at time zone 'America/Argentina/Mendoza')::date)) then
    raise exception 'Ese mes ya se cerró para facturar: sus turnos no se modifican. Dirección puede reabrirlo.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger reject_closed_period before insert or update on public.appointment
  for each row execute function private.reject_closed_period_appointment();

create function private.reject_closed_period_authorization()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.period_closed(new.institution_id, new.period) then
    if tg_op = 'INSERT' then
      raise exception 'Ese mes ya se cerró para facturar: no se registran pedidos nuevos.' using errcode = 'insufficient_privilege';
    end if;
    -- Solo se registra el cobro.
    if not (old.status = 'submitted' and new.status = 'paid') then
      raise exception 'Ese mes ya se cerró para facturar: solo se registra el cobro.' using errcode = 'insufficient_privilege';
    end if;
  end if;
  return new;
end;
$$;

create trigger reject_closed_period before insert or update on public.payer_authorization
  for each row execute function private.reject_closed_period_authorization();

create function private.reject_closed_period_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.billing_period
             where institution_id = new.institution_id and status = 'closed'
               and (period + interval '1 month - 1 day')::date >= new.valid_from) then
    raise exception 'Hay meses cerrados desde esa fecha: el precio nuevo tiene que regir después del último mes cerrado.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger reject_closed_period before insert on public.price_list_item
  for each row execute function private.reject_closed_period_price();

revoke all on function public.billing_preview(uuid, date) from public, anon;
revoke all on function public.record_billing_export(uuid, date, uuid) from public, anon;
revoke all on function public.close_billing_period(uuid, date) from public, anon;
revoke all on function public.reopen_billing_period(uuid, date, text) from public, anon;
grant execute on function public.billing_preview(uuid, date) to authenticated;
grant execute on function public.record_billing_export(uuid, date, uuid) to authenticated;
grant execute on function public.close_billing_period(uuid, date) to authenticated;
grant execute on function public.reopen_billing_period(uuid, date, text) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS: la aplicación solo lee.
-- ---------------------------------------------------------------------------
revoke all on public.billing_period, public.billing_period_event, public.billing_snapshot_line from anon, authenticated;
grant select on public.billing_period, public.billing_period_event, public.billing_snapshot_line to authenticated;

alter table public.billing_period enable row level security;
alter table public.billing_period_event enable row level security;
alter table public.billing_snapshot_line enable row level security;

create policy billing_period_select on public.billing_period
  for select to authenticated using (private.can_manage_authorizations(institution_id));
create policy billing_period_event_select on public.billing_period_event
  for select to authenticated using (private.can_manage_authorizations(institution_id));
create policy billing_snapshot_line_select on public.billing_snapshot_line
  for select to authenticated using (private.can_manage_authorizations(institution_id));
