-- Tasa de IVA del restaurante. Aplicada el 2026-12-15.
--
-- No cambia columnas. Solo escribe config.data.tasaIva = 0.08 en Cremina
-- si esa llave todavía no existe. La app calcula venta sin IVA como
-- venta con IVA ÷ (1 + tasaIva) en todos los días. No usa el IVA por
-- producto que guarda Parrot.
--
-- 0.08 es una fracción (8%). La app también acepta 8.

update public.config
   set data = jsonb_set(coalesce(data, '{}'::jsonb), '{tasaIva}', '0.08'::jsonb, true)
 where org_id = 'c0ffee00-0000-4000-8000-000000000000'
   and (data->'tasaIva') is null;
