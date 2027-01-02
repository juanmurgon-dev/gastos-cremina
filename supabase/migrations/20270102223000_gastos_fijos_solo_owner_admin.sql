-- Gastos fijos: solo owner y admin del mismo restaurante. NO APLICADA.
--
-- Antes, es_jefe() dejaba leer renta, luz y el resto a gerente y chef.
-- La fila de Nómina ya estaba cerrada; ahora se cierra la tabla entera.
-- SELECT, INSERT, UPDATE y DELETE quedan en policies separadas.

alter table public.gastos_fijos enable row level security;

drop policy if exists gastos_fijos_org on public.gastos_fijos;
drop policy if exists gastos_fijos_select on public.gastos_fijos;
drop policy if exists gastos_fijos_insert on public.gastos_fijos;
drop policy if exists gastos_fijos_update on public.gastos_fijos;
drop policy if exists gastos_fijos_delete on public.gastos_fijos;

create policy gastos_fijos_select
  on public.gastos_fijos
  for select
  to authenticated
  using (
    org_id in (select public.mis_orgs())
    and public.es_dueno_o_admin(org_id)
  );

create policy gastos_fijos_insert
  on public.gastos_fijos
  for insert
  to authenticated
  with check (
    org_id in (select public.mis_orgs())
    and public.es_dueno_o_admin(org_id)
  );

create policy gastos_fijos_update
  on public.gastos_fijos
  for update
  to authenticated
  using (
    org_id in (select public.mis_orgs())
    and public.es_dueno_o_admin(org_id)
  )
  with check (
    org_id in (select public.mis_orgs())
    and public.es_dueno_o_admin(org_id)
  );

create policy gastos_fijos_delete
  on public.gastos_fijos
  for delete
  to authenticated
  using (
    org_id in (select public.mis_orgs())
    and public.es_dueno_o_admin(org_id)
  );
