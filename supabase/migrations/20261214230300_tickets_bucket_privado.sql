-- Orden 4 de 4. EL ÚLTIMO PASO.
--
-- No correr hasta que la app v3.404 esté publicada. Esa versión pide
-- un enlace de unos minutos para enseñar la foto. Si el bucket se
-- cierra antes, la app que todavía está en los celulares abre la URL
-- pública y la foto no carga hasta que la persona vuelve a abrir Platify
-- (ahí se actualiza sola).
--
-- Se puede aplicar en el mismo momento que la migración 3, después de
-- la app nueva. El orden entre 3 y 4 no rompe la app nueva: ella
-- entiende las dos formas de foto_url.

update storage.buckets
   set public = false
 where id = 'tickets';
