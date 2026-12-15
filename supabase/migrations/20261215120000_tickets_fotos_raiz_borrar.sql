-- Fotos viejas de Cremina en la raíz del bucket `tickets`.
--
-- fotos_borrar solo deja borrar si la PRIMERA carpeta es la org. Las
-- ~323 fotos de antes de las carpetas (julio–agosto 2026) no tienen
-- carpeta, así que un jefe no puede borrarlas. fotos_ver ya las deja
-- VER, pero solo a Cremina (c0ffee00-0000-4000-8000-000000000000).
-- Esta policy copia esa misma excepción para DELETE.
--
-- Por qué no se mueven los archivos con un UPDATE a storage.objects:
-- esa tabla solo guarda el nombre. El archivo vive en el almacén de
-- objetos. Cambiar `name` a mano deja el archivo huérfano (se sigue
-- cobrando y ya no se puede abrir) y foto_url apuntaría a una ruta
-- que no existe. Moverlos de verdad es la API de Storage (`move`),
-- con permiso de update, no un SQL. Mientras tanto, el jefe de Cremina
-- puede borrar la foto vieja igual que una nueva.
--
-- Orden de despliegue (no depende de la app):
--   1. Publicar Platify v3.406 (GitHub Pages, rama main). Las fotos
--      nuevas ya van a <org>/<fecha>-<id>.jpg. El service worker
--      cremina-gastos-v3406 tira la caché anterior al reabrir.
--   2. Aplicar ESTE archivo en el proyecto gastos-cremina
--      (ntnyqezytwvwidzsleye). Se puede correr antes o después de
--      publicar; no cambia foto_url ni cierra el bucket.
--   No volver a correr las migraciones del 14 dic 2026: el bucket ya
--   es privado y foto_url ya guarda la ruta.
--
-- Quién borra: solo un jefe (owner, admin, gerente, chef) de SU
-- restaurante. Un segundo restaurante no ve ni borra las fotos de la
-- raíz. Las fotos nuevas, dentro de su carpeta, siguen igual.

drop policy if exists fotos_borrar on storage.objects;

create policy fotos_borrar
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'tickets'
    and (select public.es_jefe())
    and (
      split_part(name, '/', 1) = (select public.mi_org())::text
      or (
        position('/' in name) = 0
        and (select public.mi_org()) = 'c0ffee00-0000-4000-8000-000000000000'::uuid
      )
    )
  );
