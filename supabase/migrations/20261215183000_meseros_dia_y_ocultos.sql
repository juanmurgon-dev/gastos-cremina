-- NO APLICADA. Se deja en el repo para correrla a mano cuando se apruebe.
-- No borra tablas ni filas. No toca ordenes_mesero.
--
-- ordenes_mesero es una fila por ORDEN (llave: referencia). El Reporte de
-- usuarios de Parrot es otra cosa: un archivo por día, una fila por usuario.
-- Meter eso en ordenes_mesero mezclaría dos granos y rompería la pantalla
-- vieja de meseros, que sigue en el código por si otro restaurante la prende.
--
-- meseros_dia guarda un día de un usuario. Volver a cargar el mismo día
-- reemplaza la fila (org_id, fecha, mesero), no duplica.
--
-- Columnas, en el orden del Excel "Reporte de usuarios":
--   Nombre                          mesero
--   Órdenes cerradas                ordenes
--   Orden promedio                  orden_promedio   (se guarda; la pantalla
--                                                     usa venta / ordenes)
--   Órdenes canceladas (conteo)     ordenes_canceladas
--   Órdenes canceladas (monto)      cancelaciones_monto
--   Transferencias (conteo)         transferencias
--   Transferencias (monto)          transferencias_monto
--   Reimp. de comanda               reimpresiones
--   Descuentos de artículo (conteo) desc_articulo
--   Descuentos de artículo (monto)  desc_articulo_monto
--   Descuentos de orden (conteo)    desc_orden
--   Descuentos de orden (monto)     desc_orden_monto
--   Venta total                     venta
--   Cargos por servicio (conteo)    cargos_servicio
--   Cargos por servicio (monto)     cargos_servicio_monto
--   Propina de tarjeta              propina_tarjeta
--   Propina de pay                  propina_pay
--   (la fecha del archivo)          fecha
--   (el restaurante)                org_id
--
-- Carga de un día (idempotente). org_id de Cremina está en el ejemplo;
-- otro restaurante pone el suyo. Los montos van como los trae Parrot.
--
--   insert into public.meseros_dia (
--     org_id, fecha, mesero, ordenes, orden_promedio,
--     ordenes_canceladas, cancelaciones_monto,
--     transferencias, transferencias_monto, reimpresiones,
--     desc_articulo, desc_articulo_monto, desc_orden, desc_orden_monto,
--     venta, cargos_servicio, cargos_servicio_monto,
--     propina_tarjeta, propina_pay
--   ) values (
--     'c0ffee00-0000-4000-8000-000000000000', '2026-12-15', 'Nombre',
--     18, 420.50,
--     1, 80,
--     0, 0, 2,
--     1, 35, 0, 0,
--     7569, 0, 0,
--     120, 40
--   )
--   on conflict (org_id, fecha, mesero) do update set
--     ordenes = excluded.ordenes,
--     orden_promedio = excluded.orden_promedio,
--     ordenes_canceladas = excluded.ordenes_canceladas,
--     cancelaciones_monto = excluded.cancelaciones_monto,
--     transferencias = excluded.transferencias,
--     transferencias_monto = excluded.transferencias_monto,
--     reimpresiones = excluded.reimpresiones,
--     desc_articulo = excluded.desc_articulo,
--     desc_articulo_monto = excluded.desc_articulo_monto,
--     desc_orden = excluded.desc_orden,
--     desc_orden_monto = excluded.desc_orden_monto,
--     venta = excluded.venta,
--     cargos_servicio = excluded.cargos_servicio,
--     cargos_servicio_monto = excluded.cargos_servicio_monto,
--     propina_tarjeta = excluded.propina_tarjeta,
--     propina_pay = excluded.propina_pay,
--     actualizado_en = now();

create table if not exists public.meseros_dia (
  org_id uuid not null default public.mi_org(),
  fecha date not null,
  mesero text not null,
  ordenes integer not null default 0,
  orden_promedio numeric not null default 0,
  ordenes_canceladas integer not null default 0,
  cancelaciones_monto numeric not null default 0,
  transferencias integer not null default 0,
  transferencias_monto numeric not null default 0,
  reimpresiones integer not null default 0,
  desc_articulo integer not null default 0,
  desc_articulo_monto numeric not null default 0,
  desc_orden integer not null default 0,
  desc_orden_monto numeric not null default 0,
  venta numeric not null default 0,
  cargos_servicio integer not null default 0,
  cargos_servicio_monto numeric not null default 0,
  propina_tarjeta numeric not null default 0,
  propina_pay numeric not null default 0,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  constraint meseros_dia_pkey primary key (org_id, fecha, mesero),
  constraint meseros_dia_mesero_ok check (char_length(btrim(mesero)) between 1 and 120),
  constraint meseros_dia_ordenes_ok check (ordenes >= 0),
  constraint meseros_dia_canceladas_ok check (ordenes_canceladas >= 0),
  constraint meseros_dia_transferencias_ok check (transferencias >= 0),
  constraint meseros_dia_reimpresiones_ok check (reimpresiones >= 0),
  constraint meseros_dia_desc_art_ok check (desc_articulo >= 0),
  constraint meseros_dia_desc_orden_ok check (desc_orden >= 0),
  constraint meseros_dia_cargos_ok check (cargos_servicio >= 0)
);

comment on table public.meseros_dia is
  'Un día de un usuario del Reporte de usuarios de Parrot. Una fila por restaurante, fecha y nombre. La pantalla de meseros suma la semana y calcula el ticket como venta / ordenes.';

create index if not exists meseros_dia_org_fecha_idx
  on public.meseros_dia (org_id, fecha);

alter table public.meseros_dia enable row level security;

drop policy if exists meseros_dia_org on public.meseros_dia;
create policy meseros_dia_org
  on public.meseros_dia
  for all
  to authenticated
  using (
    (org_id in (select public.mis_orgs()))
    and (select public.es_jefe())
  )
  with check (
    (org_id in (select public.mis_orgs()))
    and (select public.es_jefe())
  );

revoke all on table public.meseros_dia from public, anon;
grant select, insert, update, delete on table public.meseros_dia to authenticated, service_role;

-- ── Cremina: qué se ve ────────────────────────────────────────
-- Se apagan, sin borrar código ni datos: Inventario (y sus tres
-- pantallas), la pantalla vieja de Meseros, Comensales y
-- Rentabilidad por área. ocultos gana sobre extras y sobre el plan,
-- así que se pueden volver a prender quitándolas de ocultos y, si no
-- vienen en el plan, poniéndolas en extras.
-- v.semana es la pantalla nueva. No está en el plan Pro: solo Cremina.

update public.orgs
   set extras = (
         select coalesce(array_agg(x order by x), '{}'::text[])
           from (
             select distinct unnest(coalesce(extras, '{}'::text[]) || array['v.semana']::text[]) as x
           ) s
          where x not in ('inventario', 'n.conteo', 'n.catalogo', 'n.cierre')
       ),
       ocultos = (
         select coalesce(array_agg(x order by x), '{}'::text[])
           from (
             select distinct unnest(
               coalesce(ocultos, '{}'::text[])
               || array[
                 'inventario', 'n.conteo', 'n.catalogo', 'n.cierre',
                 'v.meseros', 'c.comensales', 'c.rentabilidad'
               ]::text[]
             ) as x
           ) s
       )
 where id = 'c0ffee00-0000-4000-8000-000000000000';

-- Gerencia no compite. Se suma el nombre sin borrar el resto de
-- config.meseros (criterios, metas). La pantalla también deja editar
-- la lista; esto solo deja a Cremina lista el día que se aplique.

update public.config c
   set data = jsonb_set(
         c.data,
         '{meseros,excluidos}',
         (
           select coalesce(jsonb_agg(to_jsonb(n) order by n), '[]'::jsonb)
             from (
               select distinct btrim(n) as n
                 from (
                   select jsonb_array_elements_text(coalesce(c.data #> '{meseros,excluidos}', '[]'::jsonb)) as n
                   union all
                   select 'Alicia Giselle'
                 ) u
                where length(btrim(n)) > 0
             ) d
         ),
         true
       )
 where c.org_id = 'c0ffee00-0000-4000-8000-000000000000';
