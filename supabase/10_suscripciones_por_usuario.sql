-- Suscripciones push: una por usuario y navegador.
-- Antes p256dh era UNIQUE sola: un navegador tenía una única fila, a nombre del primer usuario
-- que se suscribió. Si después otro usuario entraba en ese navegador, el upsert intentaba
-- pasarle esa fila y la RLS ("las propias") lo rechazaba, con razón: nadie puede modificar
-- la suscripción de otro. Con la clave (usuario_id, p256dh) cada usuario tiene su propia fila
-- y la RLS queda igual.

alter table public.suscripciones_push drop constraint suscripciones_push_p256dh_key;

alter table public.suscripciones_push
  add constraint suscripciones_push_usuario_p256dh_key unique (usuario_id, p256dh);
