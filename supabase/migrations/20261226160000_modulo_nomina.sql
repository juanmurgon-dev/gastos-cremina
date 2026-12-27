-- Módulo de nómina semanal. NO APLICADA: se revisa y se corre a mano.
--
-- Solo owner y admin del mismo restaurante. No usa es_jefe(), porque esa
-- función también incluye a gerente y a chef.
-- No borra periodos ni líneas que ya existan. Las columnas nuevas son aditivas.

-- ── Catálogo de empleados ─────────────────────────────────────
create table if not exists public.nomina_empleados (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default public.mi_org() references public.orgs(id),
  nombre text not null,
  puesto text not null default '',
  area text not null default '',
  sueldo_semanal_base numeric(14,2) not null default 0 check (sueldo_semanal_base >= 0),
  puntos_propina numeric(6,2) not null default 0,
  horas_turno numeric(5,2) not null default 8,
  activo boolean not null default true,
  fecha_ingreso date,
  fecha_baja date,
  notas text not null default '',
  creado_en timestamptz not null default now(),
  editado_en timestamptz not null default now(),
  unique (org_id, nombre)
);

comment on table public.nomina_empleados is
  'Catálogo de nómina. Solo owner y admin del mismo restaurante.';

-- ── Semana: columnas nuevas sobre la tabla que ya existe ──────
alter table public.nomina_periodos add column if not exists anio int;
alter table public.nomina_periodos add column if not exists semana_numero int;
alter table public.nomina_periodos add column if not exists propinas_bolsa_mxn numeric(14,2) not null default 0;
alter table public.nomina_periodos add column if not exists propinas_bolsa_usd numeric(14,2) not null default 0;
alter table public.nomina_periodos add column if not exists notas text not null default '';
alter table public.nomina_periodos add column if not exists propinas_diarias jsonb not null default '{"lun":0,"mar":0,"mie":0,"jue":0,"vie":0,"sab":0,"dom":0}'::jsonb;
alter table public.nomina_periodos add column if not exists propinas_efectivo_mxn numeric(14,2) not null default 0;
alter table public.nomina_periodos add column if not exists propinas_tarjeta_mxn numeric(14,2) not null default 0;
alter table public.nomina_periodos add column if not exists tipo_cambio_usd numeric(10,4);
alter table public.nomina_periodos add column if not exists comision_propina numeric(14,2) not null default 0;

alter table public.nomina_empleados add column if not exists puntos_propina numeric(6,2) not null default 0;
alter table public.nomina_empleados add column if not exists horas_turno numeric(5,2) not null default 8;

create unique index if not exists nomina_periodos_org_semana_uidx
  on public.nomina_periodos (org_id, anio, semana_numero)
  where semana_numero is not null;

-- ── Línea de la semana ────────────────────────────────────────
alter table public.nomina_lineas add column if not exists empleado_id uuid references public.nomina_empleados(id) on delete set null;
alter table public.nomina_lineas add column if not exists puesto text not null default '';
alter table public.nomina_lineas add column if not exists sueldo_base numeric(14,2) not null default 0;
alter table public.nomina_lineas add column if not exists dias_trabajados numeric(5,2) not null default 7;
alter table public.nomina_lineas add column if not exists ajuste numeric(14,2) not null default 0;
alter table public.nomina_lineas add column if not exists tipo text not null default 'normal';
alter table public.nomina_lineas add column if not exists propina_usd numeric(14,2) not null default 0;
alter table public.nomina_lineas add column if not exists propina_nota text not null default '';
alter table public.nomina_lineas add column if not exists notas text not null default '';
alter table public.nomina_lineas add column if not exists puntos_propina numeric(6,2) not null default 0;
alter table public.nomina_lineas add column if not exists horas_turno numeric(5,2) not null default 8;
alter table public.nomina_lineas add column if not exists propina_manual boolean not null default false;
alter table public.nomina_lineas add column if not exists bonos numeric(14,2) not null default 0;
alter table public.nomina_lineas add column if not exists descuentos_adelantos numeric(14,2) not null default 0;
alter table public.nomina_lineas add column if not exists metodo_pago text not null default 'efectivo';
alter table public.nomina_lineas add column if not exists monto_efectivo numeric(14,2) not null default 0;
alter table public.nomina_lineas add column if not exists monto_transferencia numeric(14,2) not null default 0;
alter table public.nomina_lineas add column if not exists imss_patronal numeric(14,2) not null default 0;
alter table public.nomina_lineas add column if not exists isn_estatal numeric(14,2) not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'nomina_lineas_metodo_ok'
       and conrelid = 'public.nomina_lineas'::regclass
  ) then
    alter table public.nomina_lineas
      add constraint nomina_lineas_metodo_ok
      check (metodo_pago in ('efectivo', 'transferencia', 'mixto'));
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'nomina_lineas_tipo_ok'
       and conrelid = 'public.nomina_lineas'::regclass
  ) then
    alter table public.nomina_lineas
      add constraint nomina_lineas_tipo_ok
      check (tipo in ('normal', 'finiquito', 'bono', 'honorarios'));
  end if;
end $$;

create unique index if not exists nomina_lineas_periodo_empleado_uidx
  on public.nomina_lineas (periodo_id, empleado);

-- ── Aguinaldos ────────────────────────────────────────────────
create table if not exists public.nomina_aguinaldos (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default public.mi_org() references public.orgs(id),
  anio int not null,
  empleado text not null,
  puesto text not null default '',
  monto numeric(14,2) not null default 0 check (monto >= 0),
  pagado boolean not null default false,
  fecha_pago date,
  notas text not null default '',
  creado_en timestamptz not null default now(),
  unique (org_id, anio, empleado)
);

comment on table public.nomina_aguinaldos is
  'Aguinaldo por empleado y año. Solo owner y admin del mismo restaurante.';

-- ── RLS: las cuatro tablas de nómina ──────────────────────────
alter table public.nomina_empleados enable row level security;
alter table public.nomina_aguinaldos enable row level security;
alter table public.nomina_periodos enable row level security;
alter table public.nomina_lineas enable row level security;

drop policy if exists nomina_empleados_dueno on public.nomina_empleados;
create policy nomina_empleados_dueno
  on public.nomina_empleados
  for all
  to authenticated
  using (
    org_id in (select public.mis_orgs())
    and (select public.es_dueno_o_admin(org_id))
  )
  with check (
    org_id in (select public.mis_orgs())
    and (select public.es_dueno_o_admin(org_id))
  );

drop policy if exists nomina_aguinaldos_dueno on public.nomina_aguinaldos;
create policy nomina_aguinaldos_dueno
  on public.nomina_aguinaldos
  for all
  to authenticated
  using (
    org_id in (select public.mis_orgs())
    and (select public.es_dueno_o_admin(org_id))
  )
  with check (
    org_id in (select public.mis_orgs())
    and (select public.es_dueno_o_admin(org_id))
  );

-- Las policies de periodos y líneas ya existen desde el MVP. Se vuelven
-- a crear por si esa migración se aplicó a medias.
drop policy if exists nomina_periodos_dueno on public.nomina_periodos;
create policy nomina_periodos_dueno
  on public.nomina_periodos
  for all
  to authenticated
  using (
    org_id in (select public.mis_orgs())
    and (select public.es_dueno_o_admin(org_id))
  )
  with check (
    org_id in (select public.mis_orgs())
    and (select public.es_dueno_o_admin(org_id))
  );

drop policy if exists nomina_lineas_dueno on public.nomina_lineas;
create policy nomina_lineas_dueno
  on public.nomina_lineas
  for all
  to authenticated
  using (
    org_id in (select public.mis_orgs())
    and (select public.es_dueno_o_admin(org_id))
  )
  with check (
    org_id in (select public.mis_orgs())
    and (select public.es_dueno_o_admin(org_id))
  );

revoke all on table public.nomina_empleados from public, anon;
revoke all on table public.nomina_aguinaldos from public, anon;
revoke all on table public.nomina_periodos from public, anon;
revoke all on table public.nomina_lineas from public, anon;

revoke truncate, references, trigger on table public.nomina_empleados from authenticated;
revoke truncate, references, trigger on table public.nomina_aguinaldos from authenticated;
revoke truncate, references, trigger on table public.nomina_periodos from authenticated;
revoke truncate, references, trigger on table public.nomina_lineas from authenticated;

grant select, insert, update, delete on table public.nomina_empleados to authenticated, service_role;
grant select, insert, update, delete on table public.nomina_aguinaldos to authenticated, service_role;
grant select, insert, update, delete on table public.nomina_periodos to authenticated, service_role;
grant select, insert, update, delete on table public.nomina_lineas to authenticated, service_role;

-- ── gastos_fijos: la fila de Nómina no la lee chef ni gerente ─
-- La policy actual es FOR ALL con es_jefe(), y es_jefe incluye a los dos.
-- Se reemplaza: el resto de los fijos sigue igual; la fila cuyo concepto
-- dice nómina (con o sin acento) solo la ve owner o admin de ese org.
drop policy if exists gastos_fijos_org on public.gastos_fijos;
create policy gastos_fijos_org
  on public.gastos_fijos
  for all
  to authenticated
  using (
    org_id in (select public.mis_orgs())
    and (
      case
        when lower(concepto) like '%nómina%' or lower(concepto) like '%nomina%'
          then public.es_dueno_o_admin(org_id)
        else public.es_jefe()
      end
    )
  )
  with check (
    org_id in (select public.mis_orgs())
    and (
      case
        when lower(concepto) like '%nómina%' or lower(concepto) like '%nomina%'
          then public.es_dueno_o_admin(org_id)
        else public.es_jefe()
      end
    )
  );
