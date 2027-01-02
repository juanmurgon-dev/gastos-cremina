-- Horas extras: no hace falta columna nueva. NO APLICADA.
--
-- El PDF y la captura de nómina ya guardan las horas extras en columnas
-- que existen desde el MVP: `nomina_lineas.horas` (cantidad) y
-- `nomina_lineas.prestaciones` (pago). Gastos Fijos lee esas mismas
-- columnas. Las semanas actuales siguen en cero o nulo, así que los
-- totales de hoy no se mueven.
--
-- Esta migración solo cierra la fila de "horas extras" en gastos fijos
-- para quien no es owner ni admin, igual que la fila de Nómina.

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
          or lower(concepto) like '%hora extra%' or lower(concepto) like '%horas extra%'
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
          or lower(concepto) like '%hora extra%' or lower(concepto) like '%horas extra%'
          then public.es_dueno_o_admin(org_id)
        else public.es_jefe()
      end
    )
  );
