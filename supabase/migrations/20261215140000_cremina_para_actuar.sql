-- Prende la tarjeta "Para actuar" solo en Cremina.
--
-- Cremina ya es plan Pro. Pro no trae c.actuar de fábrica, y no se
-- mete al plan: otro restaurante Pro no debe verla solo por esto.
-- extras es la perilla de ESTE restaurante. Si algún día la apagan,
-- basta con quitarla de extras o ponerla en ocultos.
--
-- Quién la ve, con los permisos que ya existen (no cambia roles):
--   · dueño, admin y gerente ven Inicio completo, tarjeta incluida
--   · chef ve Inicio (ya ve utilidad y food cost) y por eso ve la tarjeta
--   · compras abre su tablero de precios, no esta tarjeta
--   · barista y ayudante no tienen Inicio
--
-- Orden: se puede correr antes o después de publicar v3.407. La tarjeta
-- ya está en la app desde antes; este SQL solo la enciende. No toca
-- tickets ni fotos. El otro archivo de esta entrega
-- (20261215120000_tickets_fotos_raiz_borrar.sql) es independiente.

update public.orgs
   set extras = coalesce(extras, '{}'::text[]) || array['c.actuar']::text[]
 where id = 'c0ffee00-0000-4000-8000-000000000000'
   and not ('c.actuar' = any (coalesce(extras, '{}'::text[])));
