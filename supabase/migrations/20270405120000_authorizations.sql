-- Semanas 24 y 25 — Autorizaciones de obras sociales y tablero mes por mes (flujo 18).
-- Reglas 1, 2, 3, 6, 7, 10 y 11 de CLAUDE.md. Decisiones del 29/12/2026 (ADR 0022):
--   · Tabla payer_authorization ("authorization" es palabra reservada de PostgreSQL).
--   · Un pedido por paciente, mes y prestación. Estados: Solicitada → Autorizada / No autorizada → Presentada → Cobrada;
--     No autorizada → Solicitada (se vuelve a pedir). Presentada solo la pone el cierre del período (semana 27).
--   · La prestación sale de las reglas de cobertura (o de una excepción). Con No definido no se pide.
--   · El consumo se calcula de los turnos atendidos del mes; el ausente sin aviso descuenta si la obra social
--     lo dice (payer.no_show_consumes_authorization, por defecto sí: ADR 0013). Exceder se permite y se marca.
--   · Aviso 15 días antes del vencimiento. Los pedidos de meses futuros no cuentan como "sin respuesta".
--   · Solicitar, avanzar y cobrar: Dirección y Administración. Ver: ellas y el equipo tratante.

alter table public.payer add column no_show_consumes_authorization boolean not null default true;
comment on column public.payer.no_show_consumes_authorization is 'Si el ausente sin aviso descuenta de la autorización (ADR 0013). La cancelación con aviso nunca descuenta.';

create table public.payer_authorization (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  patient_id uuid not null,
  payer_id uuid not null,
  service_id uuid not null,
  -- El mes que cubre: siempre el día 1.
  period date not null check (extract(day from period) = 1),
  status text not null default 'requested' check (status in ('requested', 'authorized', 'rejected', 'submitted', 'paid')),
  quantity integer check (quantity is null or quantity > 0),
  expires_on date,
  payer_reference text,
  paid_on date,
  paid_amount numeric(12, 2) check (paid_amount is null or paid_amount >= 0),
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid references public.user_profile (id),
  updated_at timestamptz,
  updated_by uuid references public.user_profile (id),
  unique (institution_id, id),
  unique (institution_id, patient_id, period, service_id),
  check (status not in ('authorized', 'submitted', 'paid') or (quantity is not null and expires_on is not null)),
  check ((status = 'paid') = (paid_on is not null)),
  foreign key (institution_id, patient_id) references public.patient (institution_id, id),
  foreign key (institution_id, payer_id) references public.payer (institution_id, id),
  foreign key (institution_id, service_id) references public.service (institution_id, id)
);

comment on table public.payer_authorization is 'Autorización de una obra social para un paciente, un mes y una prestación. No se borra; su historial está en payer_authorization_history.';

create index payer_authorization_period_idx on public.payer_authorization (institution_id, period);

create trigger reject_delete before delete on public.payer_authorization
  for each row execute function private.reject_delete();
create trigger prevent_institution_change before update on public.payer_authorization
  for each row execute function private.prevent_institution_change();

-- Los saltos de estado válidos los impone la base (flujo 18: Solicitada → Cobrada se rechaza).
create function private.guard_payer_authorization()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.patient_id, new.payer_id, new.service_id, new.period, new.created_at, new.created_by)
     is distinct from (old.patient_id, old.payer_id, old.service_id, old.period, old.created_at, old.created_by) then
    raise exception 'El paciente, la obra social, la prestación y el mes de un pedido no cambian.' using errcode = 'insufficient_privilege';
  end if;
  if new.status is distinct from old.status and (old.status, new.status) not in (
      ('requested', 'authorized'), ('requested', 'rejected'), ('rejected', 'requested'),
      ('authorized', 'submitted'), ('submitted', 'authorized'), ('submitted', 'paid')) then
    raise exception 'Una autorización no pasa de % a %.', old.status, new.status using errcode = 'check_violation';
  end if;
  if old.status in ('submitted', 'paid') and new.status = old.status
     and (new.quantity, new.expires_on, new.payer_reference) is distinct from (old.quantity, old.expires_on, old.payer_reference) then
    raise exception 'Una autorización presentada no se modifica.' using errcode = 'insufficient_privilege';
  end if;
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  return new;
end;
$$;

create trigger guard_payer_authorization before update on public.payer_authorization
  for each row execute function private.guard_payer_authorization();

create table public.payer_authorization_history (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null,
  authorization_id uuid not null,
  from_status text,
  to_status text not null,
  reason text,
  changed_at timestamptz not null default clock_timestamp(),
  changed_by uuid references public.user_profile (id),
  unique (institution_id, id),
  foreign key (institution_id, authorization_id) references public.payer_authorization (institution_id, id)
);

comment on table public.payer_authorization_history is 'Cada cambio de estado de una autorización: de, a, cuándo, quién y por qué. Solo inserción.';

create index payer_authorization_history_idx on public.payer_authorization_history (institution_id, authorization_id, changed_at);

create trigger reject_change before update or delete on public.payer_authorization_history
  for each row execute function private.reject_change();

-- Cada cambio de estado deja su fila de historial, con el motivo que pasó la función (app.authorization_reason).
create function private.log_payer_authorization()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.payer_authorization_history (institution_id, authorization_id, from_status, to_status, reason, changed_by)
    values (new.institution_id, new.id, case when tg_op = 'UPDATE' then old.status end, new.status,
            nullif(current_setting('app.authorization_reason', true), ''), auth.uid());
    perform private.write_audit(new.institution_id, 'authorization_status_changed', 'payer_authorization', new.id,
      jsonb_build_object('patient_id', new.patient_id, 'period', new.period,
                         'from', case when tg_op = 'UPDATE' then private.authorization_status_name(old.status) end,
                         'to', private.authorization_status_name(new.status),
                         'reason', nullif(current_setting('app.authorization_reason', true), '')));
  end if;
  return new;
end;
$$;

create function private.authorization_status_name(p_status text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_status when 'requested' then 'Solicitada' when 'authorized' then 'Autorizada' when 'rejected' then 'No autorizada'
                       when 'submitted' then 'Presentada' when 'paid' then 'Cobrada' else p_status end;
$$;

create trigger log_payer_authorization after insert or update on public.payer_authorization
  for each row execute function private.log_payer_authorization();

insert into public.audit_action (code, name) values
  ('authorization_status_changed', 'Cambió el estado de una autorización'),
  ('authorization_paid',           'Registró el cobro de una autorización');

-- ---------------------------------------------------------------------------
-- Auxiliares
-- ---------------------------------------------------------------------------
create function private.can_manage_authorizations(p_institution_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_institution_id, array['director', 'administration']);
$$;

revoke all on function private.can_manage_authorizations(uuid) from public;
grant execute on function private.can_manage_authorizations(uuid) to authenticated;

-- El mes que se mira, del día 1: de 5 meses atrás a 3 adelante (flujo 18).
create function private.require_period_window(p_period date)
returns date
language plpgsql
stable
set search_path = ''
as $$
declare
  v_period date := date_trunc('month', p_period)::date;
  v_current date := date_trunc('month', private.local_today())::date;
begin
  if p_period is null then
    raise exception 'Elegí el mes.';
  end if;
  if v_period < (v_current - interval '5 months')::date or v_period > (v_current + interval '3 months')::date then
    raise exception 'Se puede mirar de 5 meses atrás a 3 adelante.';
  end if;
  return v_period;
end;
$$;

-- Fecha con la que se decide la prestación de un mes: hoy si es el mes en curso, el último día si terminó,
-- el primero si es futuro.
create function private.period_reference_date(p_period date)
returns date
language sql
stable
set search_path = ''
as $$
  select case
    when p_period > private.local_today() then p_period
    when (p_period + interval '1 month - 1 day')::date < private.local_today() then (p_period + interval '1 month - 1 day')::date
    else private.local_today() end;
$$;

-- Cuánto se consumió: turnos atendidos del mes, más los ausentes si la obra social los descuenta.
create function private.authorization_consumed(p_institution_id uuid, p_patient_id uuid, p_payer_id uuid, p_period date)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.appointment a
  where a.institution_id = p_institution_id and a.patient_id = p_patient_id
    and a.starts_at >= (p_period::timestamp at time zone 'America/Argentina/Mendoza')
    and a.starts_at <  ((p_period + interval '1 month')::timestamp at time zone 'America/Argentina/Mendoza')
    and (a.status = 'attended'
         or (a.status = 'no_show' and (select py.no_show_consumes_authorization from public.payer py where py.id = p_payer_id)));
$$;

revoke all on function private.require_period_window(date) from public;
revoke all on function private.period_reference_date(date) from public;
revoke all on function private.authorization_consumed(uuid, uuid, uuid, date) from public;

-- ---------------------------------------------------------------------------
-- Solicitar
-- ---------------------------------------------------------------------------
create function public.request_authorization(p_institution_id uuid, p_patient_id uuid, p_period date, p_service_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period date;
  v_ref date;
  v_payer uuid;
  v_service uuid := p_service_id;
  v_id uuid;
begin
  if auth.uid() is null or not private.can_manage_authorizations(p_institution_id) then
    perform private.deny_professional_management(p_institution_id, 'payer_authorization', 'Intentó pedir una autorización sin permiso');
    return null;
  end if;
  perform private.require_coverage_module(p_institution_id);
  v_period := private.require_period_window(p_period);
  v_ref := private.period_reference_date(v_period);
  if not exists (select 1 from public.patient where institution_id = p_institution_id and id = p_patient_id and deleted_at is null) then
    raise exception 'Ese paciente no existe.';
  end if;
  v_payer := coalesce(private.patient_payer_on(p_institution_id, p_patient_id, v_ref),
                      private.patient_payer_on(p_institution_id, p_patient_id, private.local_today()));
  if v_payer is null then
    raise exception 'El paciente no tiene cobertura cargada para ese mes.';
  end if;
  if (select kind from public.payer where id = v_payer) = 'private' then
    raise exception 'Particular no lleva autorización.';
  end if;
  if v_service is null then
    select r.service_id into v_service from private.resolve_coverage(p_institution_id, p_patient_id, v_ref) r;
    if v_service is null then
      raise exception 'La prestación da No definido: resolvelo con una regla o una excepción antes de pedir la autorización.';
    end if;
  elsif not exists (select 1 from public.service where institution_id = p_institution_id and id = v_service and deleted_at is null) then
    raise exception 'Elegí una prestación vigente.';
  end if;
  if exists (select 1 from public.payer_authorization where institution_id = p_institution_id and patient_id = p_patient_id and period = v_period and service_id = v_service) then
    raise exception 'Ya hay un pedido de esa prestación para ese mes.';
  end if;

  insert into public.payer_authorization (institution_id, patient_id, payer_id, service_id, period, created_by)
  values (p_institution_id, p_patient_id, v_payer, v_service, v_period, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Avanzar: respuesta de la obra social, volver a pedir y cobro.
-- ---------------------------------------------------------------------------
create function private.lock_authorization(p_institution_id uuid, p_authorization_id uuid)
returns public.payer_authorization
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.payer_authorization%rowtype;
begin
  select * into v from public.payer_authorization where institution_id = p_institution_id and id = p_authorization_id for update;
  if v.id is null then
    raise exception 'Esa autorización no existe.';
  end if;
  return v;
end;
$$;

revoke all on function private.lock_authorization(uuid, uuid) from public;

create function public.respond_authorization(
  p_institution_id uuid,
  p_authorization_id uuid,
  p_approved boolean,
  p_quantity integer default null,
  p_expires_on date default null,
  p_payer_reference text default null,
  p_reason text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.payer_authorization%rowtype;
begin
  if auth.uid() is null or not private.can_manage_authorizations(p_institution_id) then
    return private.deny_professional_management(p_institution_id, 'payer_authorization', 'Intentó cambiar una autorización sin permiso');
  end if;
  v := private.lock_authorization(p_institution_id, p_authorization_id);
  if v.status <> 'requested' then
    raise exception 'Solo se registra la respuesta de una autorización Solicitada.';
  end if;
  if p_approved then
    if p_quantity is null or p_quantity <= 0 then
      raise exception 'Cargá la cantidad autorizada.';
    end if;
    if p_expires_on is null then
      raise exception 'Cargá el vencimiento de la autorización.';
    end if;
    if p_expires_on < v.period then
      raise exception 'El vencimiento no puede ser anterior al mes que cubre.';
    end if;
  elsif length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Escribí el motivo del rechazo.';
  end if;
  perform set_config('app.authorization_reason', coalesce(trim(p_reason), ''), true);
  update public.payer_authorization
     set status = case when p_approved then 'authorized' else 'rejected' end,
         quantity = case when p_approved then p_quantity else quantity end,
         expires_on = case when p_approved then p_expires_on else expires_on end,
         payer_reference = coalesce(nullif(trim(coalesce(p_payer_reference, '')), ''), payer_reference)
   where id = v.id;
  perform set_config('app.authorization_reason', '', true);
  return true;
end;
$$;

create function public.rerequest_authorization(p_institution_id uuid, p_authorization_id uuid, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.payer_authorization%rowtype;
begin
  if auth.uid() is null or not private.can_manage_authorizations(p_institution_id) then
    return private.deny_professional_management(p_institution_id, 'payer_authorization', 'Intentó cambiar una autorización sin permiso');
  end if;
  v := private.lock_authorization(p_institution_id, p_authorization_id);
  if v.status <> 'rejected' then
    raise exception 'Solo se vuelve a pedir una autorización No autorizada.';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Escribí con qué respaldo se vuelve a pedir.';
  end if;
  perform set_config('app.authorization_reason', trim(p_reason), true);
  update public.payer_authorization set status = 'requested' where id = v.id;
  perform set_config('app.authorization_reason', '', true);
  return true;
end;
$$;

create function public.register_authorization_payment(p_institution_id uuid, p_authorization_id uuid, p_paid_on date, p_amount numeric default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.payer_authorization%rowtype;
begin
  if auth.uid() is null or not private.can_manage_authorizations(p_institution_id) then
    return private.deny_professional_management(p_institution_id, 'payer_authorization', 'Intentó registrar un cobro sin permiso');
  end if;
  v := private.lock_authorization(p_institution_id, p_authorization_id);
  if v.status <> 'submitted' then
    raise exception 'El cobro se registra en una autorización Presentada.';
  end if;
  if p_paid_on is null or p_paid_on > private.local_today() then
    raise exception 'Cargá la fecha del cobro: hoy o antes.';
  end if;
  if p_amount is not null and p_amount < 0 then
    raise exception 'El importe cobrado no puede ser negativo.';
  end if;
  update public.payer_authorization set status = 'paid', paid_on = p_paid_on, paid_amount = round(p_amount, 2) where id = v.id;
  perform private.write_audit(p_institution_id, 'authorization_paid', 'payer_authorization', v.id,
    jsonb_build_object('paid_on', p_paid_on, 'amount', p_amount, 'period', v.period));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tablero de un mes (flujo 18): pedidos con su consumo, avisos y "A pedir".
-- ---------------------------------------------------------------------------
create function public.authorization_board(p_institution_id uuid, p_period date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_period date;
  v_ref date;
  v_today date := private.local_today();
  v_current date := date_trunc('month', private.local_today())::date;
  v_items jsonb;
  v_to_request jsonb;
begin
  if auth.uid() is null or not private.can_manage_authorizations(p_institution_id) then
    return null;
  end if;
  v_period := private.require_period_window(p_period);
  v_ref := private.period_reference_date(v_period);

  select coalesce(jsonb_agg(item order by item ->> 'patientName'), '[]'::jsonb) into v_items
  from (
    select jsonb_build_object(
      'id', a.id,
      'patientId', a.patient_id,
      'patientName', coalesce(p.chosen_name, p.first_name) || ' ' || p.last_name,
      'payerName', py.name,
      'serviceName', s.name,
      'status', a.status,
      'quantity', a.quantity,
      'consumed', c.consumed,
      'expiresOn', a.expires_on,
      'payerReference', a.payer_reference,
      'paidOn', a.paid_on,
      'paidAmount', a.paid_amount,
      'requestedAt', a.created_at,
      'expiringSoon', a.status = 'authorized' and a.expires_on between v_today and v_today + 15,
      'expired', a.status = 'authorized' and a.expires_on < v_today,
      'exceeded', a.quantity is not null and c.consumed > a.quantity,
      'exhausted', a.quantity is not null and c.consumed = a.quantity,
      'awaiting', a.status = 'requested' and a.period <= v_current
    ) as item
    from public.payer_authorization a
    join public.patient p on p.id = a.patient_id
    join public.payer py on py.id = a.payer_id
    join public.service s on s.id = a.service_id
    cross join lateral (select private.authorization_consumed(a.institution_id, a.patient_id, a.payer_id, a.period) as consumed) c
    where a.institution_id = p_institution_id and a.period = v_period
  ) x;

  -- A pedir: pacientes en un estado que se factura, con obra social (no Particular), sin pedido ese mes.
  -- En los meses que terminaron no se muestra: ya no se piden.
  if v_period >= v_current then
    select coalesce(jsonb_agg(item order by item ->> 'patientName'), '[]'::jsonb) into v_to_request
    from (
      select jsonb_build_object(
        'patientId', p.id,
        'patientName', coalesce(p.chosen_name, p.first_name) || ' ' || p.last_name,
        'payerName', py.name,
        'serviceName', (select s.name from public.service s where s.id = r.service_id),
        'undefined', r.service_id is null
      ) as item
      from public.patient p
      join public.patient_status st on st.id = p.status_id and st.is_billable
      join public.payer py on py.id = private.patient_payer_on(p.institution_id, p.id, greatest(v_ref, v_today)) and py.kind <> 'private'
      cross join lateral private.resolve_coverage(p.institution_id, p.id, greatest(v_ref, v_today)) r
      where p.institution_id = p_institution_id and p.deleted_at is null
        and not exists (select 1 from public.payer_authorization a where a.institution_id = p.institution_id and a.patient_id = p.id and a.period = v_period)
    ) x;
  end if;

  return jsonb_build_object('period', v_period, 'items', v_items, 'toRequest', coalesce(v_to_request, '[]'::jsonb),
                            'isFuture', v_period > v_current, 'isPast', v_period < v_current);
end;
$$;

-- Avisos para el Panel de turnos y el menú: cuántas por vencer, excedidas y sin respuesta (de hoy).
create function public.authorization_alerts(p_institution_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when auth.uid() is null or not private.can_manage_authorizations(p_institution_id) then null else
    jsonb_build_object(
      'expiringSoon', count(*) filter (where a.status = 'authorized' and a.expires_on between private.local_today() and private.local_today() + 15),
      'exceeded', count(*) filter (where a.quantity is not null and a.status in ('authorized', 'submitted')
                                     and private.authorization_consumed(a.institution_id, a.patient_id, a.payer_id, a.period) > a.quantity),
      'awaiting', count(*) filter (where a.status = 'requested' and a.period <= date_trunc('month', private.local_today())::date)
    ) end
  from public.payer_authorization a
  where a.institution_id = p_institution_id
    and a.period >= (date_trunc('month', private.local_today()) - interval '5 months')::date;
$$;

-- Autorización vigente de un paciente para un turno (Sesión N de M). La ve también su equipo tratante.
create function public.patient_authorizations(p_institution_id uuid, p_patient_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when auth.uid() is null or not (private.can_manage_authorizations(p_institution_id) or private.is_on_care_team(p_institution_id, p_patient_id)) then null else
    coalesce(jsonb_agg(jsonb_build_object(
      'id', a.id, 'period', a.period, 'status', a.status, 'serviceName', s.name, 'payerName', py.name,
      'quantity', a.quantity, 'expiresOn', a.expires_on,
      'consumed', private.authorization_consumed(a.institution_id, a.patient_id, a.payer_id, a.period)
    ) order by a.period desc), '[]'::jsonb) end
  from public.payer_authorization a
  join public.service s on s.id = a.service_id
  join public.payer py on py.id = a.payer_id
  where a.institution_id = p_institution_id and a.patient_id = p_patient_id
    and a.period >= (date_trunc('month', private.local_today()) - interval '5 months')::date;
$$;

-- La obra social dice si el ausente descuenta (Dirección y Administración, como el resto del padrón).
create function public.set_payer_no_show_rule(p_institution_id uuid, p_payer_id uuid, p_consumes boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.can_manage_authorizations(p_institution_id) then
    return private.deny_professional_management(p_institution_id, 'payer', 'Intentó cambiar una obra social sin permiso');
  end if;
  update public.payer set no_show_consumes_authorization = coalesce(p_consumes, true)
   where institution_id = p_institution_id and id = p_payer_id and deleted_at is null;
  if not found then
    raise exception 'Esa obra social no existe.';
  end if;
  perform private.write_audit(p_institution_id, 'authorization_status_changed', 'payer', p_payer_id,
    jsonb_build_object('change', 'no_show_rule', 'consumes', coalesce(p_consumes, true)));
  return true;
end;
$$;

revoke all on function public.request_authorization(uuid, uuid, date, uuid) from public, anon;
revoke all on function public.respond_authorization(uuid, uuid, boolean, integer, date, text, text) from public, anon;
revoke all on function public.rerequest_authorization(uuid, uuid, text) from public, anon;
revoke all on function public.register_authorization_payment(uuid, uuid, date, numeric) from public, anon;
revoke all on function public.authorization_board(uuid, date) from public, anon;
revoke all on function public.authorization_alerts(uuid) from public, anon;
revoke all on function public.patient_authorizations(uuid, uuid) from public, anon;
revoke all on function public.set_payer_no_show_rule(uuid, uuid, boolean) from public, anon;
grant execute on function public.request_authorization(uuid, uuid, date, uuid) to authenticated;
grant execute on function public.respond_authorization(uuid, uuid, boolean, integer, date, text, text) to authenticated;
grant execute on function public.rerequest_authorization(uuid, uuid, text) to authenticated;
grant execute on function public.register_authorization_payment(uuid, uuid, date, numeric) to authenticated;
grant execute on function public.authorization_board(uuid, date) to authenticated;
grant execute on function public.authorization_alerts(uuid) to authenticated;
grant execute on function public.patient_authorizations(uuid, uuid) to authenticated;
grant execute on function public.set_payer_no_show_rule(uuid, uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS: la aplicación solo lee.
-- ---------------------------------------------------------------------------
revoke all on public.payer_authorization, public.payer_authorization_history from anon, authenticated;
grant select on public.payer_authorization, public.payer_authorization_history to authenticated;

alter table public.payer_authorization enable row level security;
alter table public.payer_authorization_history enable row level security;

create policy payer_authorization_select on public.payer_authorization
  for select to authenticated
  using (private.can_manage_authorizations(institution_id) or private.is_on_care_team(institution_id, patient_id));

create policy payer_authorization_history_select on public.payer_authorization_history
  for select to authenticated
  using (private.can_manage_authorizations(institution_id));
