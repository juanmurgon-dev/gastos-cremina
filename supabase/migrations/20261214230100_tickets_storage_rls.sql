-- Orden 2 de 4. Se puede aplicar junto con la migración 1, ANTES de
-- volver privado el bucket. Mientras el bucket siga público, las fotos
-- viejas siguen abriendo por su URL. Estas policies solo cambian quién
-- puede leer o subir por la API (sesión iniciada).
--
-- Quién: un miembro autenticado del mismo restaurante.
--   · la primera carpeta del archivo tiene que ser su org
--   · las fotos viejas (323) no tienen carpeta: solo las lee el
--     restaurante que ya estaba en la policy (Cremina). Un segundo
--     restaurante no las ve.
-- Borrar sigue siendo solo de jefes, como hoy.

drop policy if exists fotos_ver on storage.objects;
drop policy if exists fotos_subir on storage.objects;
drop policy if exists fotos_borrar on storage.objects;

create policy fotos_ver
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'tickets'
    and (select public.es_miembro())
    and (
      split_part(name, '/', 1) = (select public.mi_org())::text
      or (
        position('/' in name) = 0
        and (select public.mi_org()) = 'c0ffee00-0000-4000-8000-000000000000'::uuid
      )
    )
  );

create policy fotos_subir
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'tickets'
    and (select public.es_miembro())
    and split_part(name, '/', 1) = (select public.mi_org())::text
  );

create policy fotos_borrar
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'tickets'
    and (select public.es_jefe())
    and split_part(name, '/', 1) = (select public.mi_org())::text
  );
