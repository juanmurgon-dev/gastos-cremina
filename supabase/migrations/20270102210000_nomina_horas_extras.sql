-- Horas extras de la nómina semanal. NO APLICADA: se revisa y se corre a mano.
--
-- nomina_lineas ya guarda `horas` (MVP, casi sin uso) y `horas_turno`
-- (horas del turno, para puntos de propina). Ninguna de las dos es el
-- desglose de horas extras ni su monto. Estas columnas lo separan de
-- la nómina base. No reescriben semanas ya guardadas: el default es 0.

alter table public.nomina_lineas
  add column if not exists horas_extras numeric(6,2) not null default 0;

alter table public.nomina_lineas
  add column if not exists monto_horas_extras numeric(14,2) not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'nomina_lineas_horas_extras_ok'
       and conrelid = 'public.nomina_lineas'::regclass
  ) then
    alter table public.nomina_lineas
      add constraint nomina_lineas_horas_extras_ok
      check (horas_extras >= 0 and monto_horas_extras >= 0);
  end if;
end $$;

comment on column public.nomina_lineas.horas_extras is
  'Horas extras de esa persona en la semana. Van aparte del sueldo base.';
comment on column public.nomina_lineas.monto_horas_extras is
  'Pago de horas extras. Entra al costo laboral y al neto, no a las propinas.';

-- La fila de horas extras en gastos fijos, igual que Nómina, solo la
-- leen owner y admin. El resto de los fijos sigue igual.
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
