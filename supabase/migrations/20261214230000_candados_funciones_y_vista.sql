-- Orden 1 de 4. Se puede aplicar en cuanto se apruebe, ANTES de publicar
-- la app y ANTES de volver privado el bucket de fotos.
--
-- La app ya no llama a Claude. No hay que desplegar extraer-ticket ni
-- extraer-reporte: después de publicar, se BORRAN del proyecto y se
-- quita el secreto ANTHROPIC_API_KEY. Esta migración no las toca.
--
-- Qué hace:
--   1. consumir_uso_ia deja de ser ejecutable sin sesión, exige ser
--      miembro del restaurante y fija search_path. Misma firma de
--      antes (p_org, p_limite). Ya nadie la llama; el candado se queda
--      por si algún cliente viejo la encuentra.
--   2. panel_actividad deja de correr con permisos del dueño y anon
--      ya no puede leerla.
--   3. search_path fijo en las otras funciones que marca el asesor
--      (set_updated_at, _parece_basura).

-- ── 1. Contador que quedó de cuando había chat ────────────────
-- Sigue siendo SECURITY DEFINER porque uso_ia tiene RLS y ninguna
-- policy. Sin la membresía, anon podía sumar el contador de cualquier
-- restaurante y con cualquier límite.

create or replace function public.consumir_uso_ia(p_org text, p_limite integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v int;
  v_org uuid;
begin
  if auth.uid() is null then
    raise exception 'Hay que iniciar sesión.';
  end if;
  if p_limite is null or p_limite < 1 then
    raise exception 'Límite inválido.';
  end if;

  begin
    v_org := p_org::uuid;
  exception when invalid_text_representation then
    raise exception 'Restaurante inválido.';
  end;

  if not exists (
    select 1
      from public.miembros m
     where m.usuario = auth.uid()
       and m.org_id = v_org
       and m.rol in ('owner', 'admin', 'gerente', 'chef', 'compras', 'barista', 'ayudante', 'staff')
  ) then
    raise exception 'No perteneces a este restaurante.';
  end if;

  insert into public.uso_ia (org_id, fecha, conteo)
    values (v_org::text, current_date, 0)
    on conflict (org_id, fecha) do nothing;

  select conteo into v
    from public.uso_ia
   where org_id = v_org::text
     and fecha = current_date
   for update;

  if v is null then
    raise exception 'No pude registrar el uso.';
  end if;

  if v >= p_limite then
    return -1;
  end if;

  update public.uso_ia
     set conteo = conteo + 1
   where org_id = v_org::text
     and fecha = current_date;

  return v + 1;
end;
$$;

revoke all on function public.consumir_uso_ia(text, integer) from public;
revoke all on function public.consumir_uso_ia(text, integer) from anon;
grant execute on function public.consumir_uso_ia(text, integer) to authenticated, service_role;

comment on function public.consumir_uso_ia(text, integer) is
  'Suma el contador del día solo si quien llama es miembro de ese restaurante. Devuelve -1 al llegar a p_limite.';

-- ── 2. Vista del panel ────────────────────────────────────────
-- security_invoker hace que valga la RLS de actividad (solo jefes de
-- su restaurante). anon pierde el select: con la vista vieja veía
-- el resumen de todos los restaurantes sin entrar.

alter view public.panel_actividad set (security_invoker = true);

revoke all on table public.panel_actividad from public;
revoke all on table public.panel_actividad from anon;
revoke all on table public.panel_actividad from authenticated;
grant select on table public.panel_actividad to authenticated, service_role;

-- ── 3. search_path que marca el asesor ────────────────────────
alter function public.set_updated_at() set search_path = public;
alter function public._parece_basura(text) set search_path = public;
