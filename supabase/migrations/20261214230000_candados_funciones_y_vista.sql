-- Orden 1 de 4. Se puede aplicar en cuanto se apruebe, ANTES de publicar
-- la app y ANTES de volver privado el bucket de fotos.
--
-- NO desplegar las edge functions extraer-ticket / extraer-reporte
-- hasta que esta migración esté aplicada: la firma de consumir_uso_ia
-- cambia y las funciones nuevas la llaman así.
--
-- Qué hace:
--   1. consumir_uso_ia deja de ser ejecutable sin sesión, exige ser
--      miembro del restaurante y fija search_path.
--   2. panel_actividad deja de correr con permisos del dueño y anon
--      ya no puede leerla.
--   3. search_path fijo en las otras funciones que marca el asesor
--      (set_updated_at, _parece_basura).

-- ── 1. Uso de IA ──────────────────────────────────────────────
-- Por qué el contador se quedó en el 2 de agosto de 2026:
--   las únicas llamadas venían del chat de IA. Ese chat se quitó de
--   la app el 4 de agosto (v3.148) y la función "preguntar" ya no está
--   desplegada. extraer-ticket y extraer-reporte nunca llamaron este
--   contador. Las 5 filas que hay usan org_id = 'app' (el id de la fila
--   de config), no el uuid del restaurante, así que no se mezclan con
--   el conteo nuevo.
--
-- Sigue siendo SECURITY DEFINER porque uso_ia tiene RLS y ninguna
-- policy: sin esto nadie podría sumar el contador. La membresía se
-- comprueba aquí adentro.

drop function if exists public.consumir_uso_ia(text, integer);

create or replace function public.consumir_uso_ia(p_usuario uuid, p_org text, p_limite integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v int;
  v_org uuid;
  v_usuario uuid;
  -- Tope real. p_limite no puede subirlo (quien llama no elige el cupo).
  -- El mismo 40 está en supabase/functions/_shared/exigir_uso.ts.
  v_limite constant int := 40;
  v_rol text := coalesce(auth.role(), '');
begin
  -- p_limite no sube el tope. Null se acepta (el tope sigue siendo 40).
  if p_limite is not null and (p_limite < 1 or p_limite > v_limite) then
    raise exception 'Límite inválido.';
  end if;

  begin
    v_org := p_org::uuid;
  exception when invalid_text_representation then
    raise exception 'Restaurante inválido.';
  end;

  -- session_user cubre la llave nueva de servicio, que entra como ese
  -- rol aunque el JWT no traiga el claim role.
  if v_rol = 'service_role' or session_user = 'service_role' then
    v_usuario := p_usuario;
    if v_usuario is null then
      raise exception 'Hay que iniciar sesión.';
    end if;
  else
    if auth.uid() is null then
      raise exception 'Hay que iniciar sesión.';
    end if;
    -- Una sesión normal solo puede descontar a su propio nombre.
    if p_usuario is not null and p_usuario is distinct from auth.uid() then
      raise exception 'No autorizado.';
    end if;
    v_usuario := auth.uid();
  end if;

  if not exists (
    select 1
      from public.miembros m
     where m.usuario = v_usuario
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
    raise exception 'No pude registrar el uso de IA.';
  end if;

  if v >= v_limite then
    return -1;
  end if;

  update public.uso_ia
     set conteo = conteo + 1
   where org_id = v_org::text
     and fecha = current_date;

  return v + 1;
end;
$$;

revoke all on function public.consumir_uso_ia(uuid, text, integer) from public;
revoke all on function public.consumir_uso_ia(uuid, text, integer) from anon;
grant execute on function public.consumir_uso_ia(uuid, text, integer) to authenticated, service_role;

comment on function public.consumir_uso_ia(uuid, text, integer) is
  'Descuenta una lectura de IA del día. Solo miembros del restaurante. Tope fijo de 40. Devuelve -1 si ya se llegó.';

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
