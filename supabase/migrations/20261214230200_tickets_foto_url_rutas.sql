-- Orden 3 de 4. SOLO después de que GitHub Pages esté sirviendo la
-- app v3.404 (la que pide un enlace firmado y entiende tanto la URL
-- pública vieja como la ruta del archivo).
--
-- Si se corre antes, la app vieja intenta abrir la ruta como si fuera
-- una página y la foto no carga.
--
-- No borra nada: cambia el texto de foto_url, de la URL pública a la
-- ruta dentro del bucket. La app nueva ya deriva esa ruta sola; esto
-- deja la columna alineada con lo que se guarda a partir de v3.404.

update public.tickets
   set foto_url = split_part(
         split_part(foto_url, '/storage/v1/object/public/tickets/', 2),
         '?',
         1
       )
 where foto_url like '%/storage/v1/object/public/tickets/%'
   and split_part(foto_url, '/storage/v1/object/public/tickets/', 2) <> '';
