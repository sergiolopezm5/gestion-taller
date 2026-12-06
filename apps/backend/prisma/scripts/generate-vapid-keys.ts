/**
 * Genera un par de claves VAPID para los avisos push (D-257).
 *
 *   pnpm push:vapid-keys
 *
 * Imprime las dos variables listas para pegar en el `.env` de la instalación. La privada es un
 * secreto: no se sube al repositorio ni se comparte. Hay que añadir también
 * `WEB_PUSH_SUBJECT` (un buzón de soporte, `mailto:…`, o una URL `https://…`).
 */
import * as webpush from 'web-push';

const keys = webpush.generateVAPIDKeys();
console.log(`WEB_PUSH_VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`WEB_PUSH_VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log(
  '# Falta WEB_PUSH_SUBJECT=mailto:<buzón de soporte> (no un correo personal)',
);
