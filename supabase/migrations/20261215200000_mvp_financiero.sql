-- MVP financiero, paso 1. NO APLICADA: se revisa y se corre a mano.
--
-- Todo es aditivo. No se borra ni se renombra ninguna columna.
-- Las líneas viejas de tickets no se reclasifican: la cuenta vive en
-- el jsonb lineas (claves cuenta y, si se llena, cuenta_id) y las
-- filas que ya están se quedan como están.
--
-- Nómina: solo owner y admin del mismo restaurante. No usa es_jefe(),
-- porque esa función también incluye a gerente y a chef.
-- El resto de las tablas nuevas: miembro jefe de su org, igual que
-- cortes y tickets. anon no tiene privilegios ni policy.

-- ── Dueño o admin de ESTE restaurante (no el rol mezclado entre orgs) ──
create or replace function public.es_dueno_o_admin(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.miembros m
     where m.usuario = (select auth.uid())
       and m.org_id = p_org
       and m.rol in ('owner', 'admin')
  );
$$;

revoke all on function public.es_dueno_o_admin(uuid) from public, anon;
grant execute on function public.es_dueno_o_admin(uuid) to authenticated, service_role;

comment on function public.es_dueno_o_admin(uuid) is
  'True si quien llama es owner o admin de ese org. No incluye gerente ni chef.';

-- ── Plan de cuentas ───────────────────────────────────────────
create table if not exists public.cuentas_contables (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default public.mi_org() references public.orgs(id),
  codigo text not null,
  grupo text not null,
  nombre text not null,
  es_fijo text,
  orden integer not null default 0,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  constraint cuentas_contables_org_codigo unique (org_id, codigo),
  constraint cuentas_contables_es_fijo check (
    es_fijo is null or es_fijo in ('fijo', 'variable', 'semi-fijo')
  )
);

comment on table public.cuentas_contables is
  'Plan de cuentas del restaurante. es_fijo null = cuenta de ventas o de resultado que no entra al punto de equilibrio.';

-- ── Mapeo de categorías de Platify a categoría financiera ─────
create table if not exists public.categorias_venta (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default public.mi_org() references public.orgs(id),
  nombre_financiero text not null,
  categoria_platify text not null,
  cuenta_cogs text,
  creado_en timestamptz not null default now(),
  constraint categorias_venta_org_cat unique (org_id, categoria_platify)
);

-- ── Métodos de pago ───────────────────────────────────────────
create table if not exists public.metodos_pago (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default public.mi_org() references public.orgs(id),
  nombre text not null,
  orden integer not null default 0,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  constraint metodos_pago_org_nombre unique (org_id, nombre)
);

-- ── Gastos sin ticket ─────────────────────────────────────────
create table if not exists public.gastos (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default public.mi_org() references public.orgs(id),
  fecha date not null,
  cuenta_id uuid references public.cuentas_contables(id),
  monto numeric(14,2) not null default 0,
  proveedor text not null default '',
  metodo_pago_id uuid references public.metodos_pago(id),
  comprobante_url text not null default '',
  periodo_correspondiente date,
  recurrente boolean not null default false,
  ticket_id uuid,
  notas text not null default '',
  creado_en timestamptz not null default now(),
  editado_en timestamptz,
  constraint gastos_monto_ok check (monto >= 0)
);

comment on column public.gastos.periodo_correspondiente is
  'Primer día del mes al que corresponde el gasto, si se pagó en otro mes.';
comment on column public.gastos.ticket_id is
  'Opcional. Si el gasto salió de un ticket, el id de public.tickets. Sin FK para no acoplar el borrado.';

-- ── Nómina (solo owner / admin) ───────────────────────────────
create table if not exists public.nomina_periodos (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default public.mi_org() references public.orgs(id),
  periodo_inicio date not null,
  periodo_fin date not null,
  fecha_pago date not null,
  estado text not null default 'abierto',
  creado_en timestamptz not null default now(),
  editado_en timestamptz,
  constraint nomina_periodos_fechas check (periodo_fin >= periodo_inicio),
  constraint nomina_periodos_estado check (estado in ('abierto', 'pagado'))
);

create table if not exists public.nomina_lineas (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default public.mi_org() references public.orgs(id),
  periodo_id uuid not null references public.nomina_periodos(id) on delete cascade,
  empleado text not null,
  area text not null default '',
  horas numeric(12,3),
  sueldo_bruto numeric(14,2) not null default 0,
  impuestos_patronales numeric(14,2) not null default 0,
  prestaciones numeric(14,2) not null default 0,
  propinas_pagadas numeric(14,2) not null default 0,
  creado_en timestamptz not null default now(),
  constraint nomina_lineas_montos_ok check (
    sueldo_bruto >= 0 and impuestos_patronales >= 0
    and prestaciones >= 0 and propinas_pagadas >= 0
    and (horas is null or horas >= 0)
  )
);

comment on table public.nomina_periodos is
  'Nómina de un periodo. Solo la leen y escriben owner y admin de ese org.';

-- ── Metas de KPI ──────────────────────────────────────────────
create table if not exists public.metas_kpi (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default public.mi_org() references public.orgs(id),
  kpi text not null,
  meta numeric(14,4) not null,
  desde date not null default current_date,
  nota text not null default '',
  creado_en timestamptz not null default now(),
  constraint metas_kpi_org_kpi_desde unique (org_id, kpi, desde)
);

comment on table public.metas_kpi is
  'Meta de un indicador a partir de una fecha. Mientras no haya fila, la pantalla puede usar una referencia de industria y decirlo.';

-- ── Periodos contables (el bloqueo se enciende en un paso posterior) ──
create table if not exists public.periodos_contables (
  org_id uuid not null default public.mi_org() references public.orgs(id),
  periodo date not null,
  estado text not null default 'abierto',
  cerrado_por uuid,
  cerrado_en timestamptz,
  reabierto_por uuid,
  motivo_reapertura text not null default '',
  creado_en timestamptz not null default now(),
  constraint periodos_contables_pkey primary key (org_id, periodo),
  constraint periodos_contables_estado check (estado in ('abierto', 'cerrado'))
);

comment on table public.periodos_contables is
  'Mes contable. periodo es el primer día del mes. Esta migración no bloquea escrituras: el candado llega en un paso aparte.';

-- ── Columnas nuevas en tablas que ya existen ──────────────────
alter table public.cortes add column if not exists venta_bruta numeric(14,2);
alter table public.cortes add column if not exists descuentos numeric(14,2);
alter table public.cortes add column if not exists reembolsos numeric(14,2);
alter table public.cortes add column if not exists impuestos numeric(14,2);
alter table public.cortes add column if not exists venta_neta numeric(14,2);
alter table public.cortes add column if not exists propinas numeric(14,2);
alter table public.cortes add column if not exists num_pagos integer;
alter table public.cortes add column if not exists origen text;

comment on column public.cortes.ventas_total is
  'Venta con IVA, la que cuadra con el corte de caja. No se renombra.';
comment on column public.cortes.impuestos is
  'IVA del día, guardado en positivo. En el Resumen de Parrot el impuesto viene en negativo: la app lo guarda en valor absoluto.';
comment on column public.cortes.venta_neta is
  'Venta sin IVA. Si es null, la app estima ventas_total / 1.16. La del Resumen de Parrot manda sobre la suma del detalle por producto.';
comment on column public.cortes.origen is
  'parrot o manual. Null en cortes cargados antes de esta columna.';

alter table public.productos_venta add column if not exists descuentos numeric(14,2);
alter table public.productos_venta add column if not exists impuestos numeric(14,2);
alter table public.productos_venta add column if not exists venta_neta numeric(14,2);

comment on column public.productos_venta.venta is
  'Venta del producto como ya se importaba (con IVA, la columna de venta del detalle). No se renombra.';
comment on column public.productos_venta.venta_neta is
  'Venta neta del producto si el detalle de Parrot la trae. No se usa para la venta neta del día: esa sale del Resumen.';

alter table public.tickets add column if not exists folio_factura text not null default '';
alter table public.tickets add column if not exists metodo_pago text not null default '';

comment on column public.tickets.lineas is
  'Jsonb. Cada línea puede traer cuenta (texto del plan) y cuenta_id (uuid). Las líneas ya guardadas no se reescriben.';

alter table public.gastos_fijos add column if not exists cuenta_id uuid references public.cuentas_contables(id);

-- ── Índices de las columnas que filtra la RLS y las fechas ───
create index if not exists cuentas_contables_org_idx on public.cuentas_contables (org_id);
create index if not exists categorias_venta_org_idx on public.categorias_venta (org_id);
create index if not exists metodos_pago_org_idx on public.metodos_pago (org_id);
create index if not exists gastos_org_fecha_idx on public.gastos (org_id, fecha);
create index if not exists nomina_periodos_org_idx on public.nomina_periodos (org_id, periodo_inicio);
create index if not exists nomina_lineas_org_idx on public.nomina_lineas (org_id, periodo_id);
create index if not exists metas_kpi_org_idx on public.metas_kpi (org_id, kpi, desde);
create index if not exists periodos_contables_org_idx on public.periodos_contables (org_id, periodo);

-- ── RLS ───────────────────────────────────────────────────────
-- Jefe del restaurante (owner, admin, gerente, chef), como cortes.
-- anon no entra: no hay policy para anon y se le quitan los grants.

do $$
declare
  t text;
begin
  foreach t in array array[
    'cuentas_contables', 'categorias_venta', 'metodos_pago', 'gastos',
    'metas_kpi', 'periodos_contables'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_org', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (org_id in (select public.mis_orgs()) and (select public.es_jefe()))
         with check (org_id in (select public.mis_orgs()) and (select public.es_jefe()))',
      t || '_org', t
    );
    execute format('revoke all on table public.%I from public, anon', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated, service_role', t);
  end loop;
end $$;

alter table public.nomina_periodos enable row level security;
alter table public.nomina_lineas enable row level security;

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

revoke all on table public.nomina_periodos from public, anon;
revoke all on table public.nomina_lineas from public, anon;
grant select, insert, update, delete on table public.nomina_periodos to authenticated, service_role;
grant select, insert, update, delete on table public.nomina_lineas to authenticated, service_role;

-- ── Semilla del plan para Cremina. Otros restaurantes no la heredan. ──
-- Idempotente por (org, codigo). No pisa una cuenta que ya exista.

insert into public.cuentas_contables (org_id, codigo, grupo, nombre, es_fijo, orden)
select 'c0ffee00-0000-4000-8000-000000000000', v.codigo, v.grupo, v.nombre, v.es_fijo::text, v.orden::int
  from (values
    ('4100', 'Ventas', 'Ventas bebidas café', null, 10),
    ('4110', 'Ventas', 'Ventas bebidas frías / otras bebidas', null, 20),
    ('4120', 'Ventas', 'Ventas alimentos / bistro', null, 30),
    ('4130', 'Ventas', 'Ventas panadería / postres', null, 40),
    ('4140', 'Ventas', 'Ventas retail / granos', null, 50),
    ('4190', 'Ventas', 'Otras ventas', null, 60),
    ('4900', 'Ventas', 'Descuentos, cortesías y reembolsos', null, 70),
    ('5100', 'Costo de ventas', 'Costo de alimentos', 'variable', 110),
    ('5110', 'Costo de ventas', 'Costo de bebidas', 'variable', 120),
    ('5120', 'Costo de ventas', 'Empaques y desechables', 'variable', 130),
    ('6100', 'Mano de obra', 'Sueldos y salarios', 'semi-fijo', 210),
    ('6110', 'Mano de obra', 'Impuestos y cuotas patronales de nómina', 'semi-fijo', 220),
    ('6120', 'Mano de obra', 'Propinas pagadas por el restaurante', 'variable', 230),
    ('6130', 'Mano de obra', 'Beneficios y prestaciones', 'fijo', 240),
    ('7100', 'Gastos operativos', 'Renta', 'fijo', 310),
    ('7110', 'Gastos operativos', 'Servicios (luz, agua, gas, internet)', 'semi-fijo', 320),
    ('7120', 'Gastos operativos', 'Mantenimiento y reparaciones', 'variable', 330),
    ('7130', 'Gastos operativos', 'Marketing y publicidad', 'fijo', 340),
    ('7140', 'Gastos operativos', 'Comisiones bancarias y de terminal', 'variable', 350),
    ('7150', 'Gastos operativos', 'Comisiones de apps de delivery', 'variable', 360),
    ('7160', 'Gastos operativos', 'Seguros', 'fijo', 370),
    ('7170', 'Gastos operativos', 'Licencias y permisos', 'fijo', 380),
    ('7180', 'Gastos operativos', 'Software y suscripciones', 'fijo', 390),
    ('7190', 'Gastos operativos', 'Limpieza y artículos de operación', 'variable', 400),
    ('7200', 'Gastos operativos', 'Estacionamiento', 'fijo', 410),
    ('7290', 'Gastos operativos', 'Varios', 'fijo', 420),
    ('8100', 'Otros', 'Intereses', null, 510),
    ('8110', 'Otros', 'Depreciación', null, 520),
    ('8120', 'Otros', 'Impuestos (ISR)', null, 530),
    ('9900', 'Otros', 'Por revisar', null, 900)
  ) as v(codigo, grupo, nombre, es_fijo, orden)
 where not exists (
   select 1 from public.cuentas_contables c
    where c.org_id = 'c0ffee00-0000-4000-8000-000000000000'
      and c.codigo = v.codigo
 );

insert into public.categorias_venta (org_id, nombre_financiero, categoria_platify)
select 'c0ffee00-0000-4000-8000-000000000000', v.fin, v.plat
  from (values
    ('Bebidas café', 'Barra de Café'),
    ('Bebidas frías / otras bebidas', 'Bebidas'),
    ('Bebidas frías / otras bebidas', 'Mimosas'),
    ('Alimentos / bistro', 'Desayunos'),
    ('Alimentos / bistro', 'Comida'),
    ('Alimentos / bistro', 'Entradas'),
    ('Panadería / postres', 'Postres'),
    ('Otros', 'Extras'),
    ('Otros', 'Promocionales')
  ) as v(fin, plat)
 where not exists (
   select 1 from public.categorias_venta c
    where c.org_id = 'c0ffee00-0000-4000-8000-000000000000'
      and c.categoria_platify = v.plat
 );

insert into public.metodos_pago (org_id, nombre, orden)
select 'c0ffee00-0000-4000-8000-000000000000', v.nombre, v.orden
  from (values
    ('efectivo', 10),
    ('tarjeta', 20),
    ('transferencia', 30),
    ('dolares', 40),
    ('app_delivery', 50),
    ('certificado_regalo', 60),
    ('otro', 90)
  ) as v(nombre, orden)
 where not exists (
   select 1 from public.metodos_pago m
    where m.org_id = 'c0ffee00-0000-4000-8000-000000000000'
      and m.nombre = v.nombre
 );
