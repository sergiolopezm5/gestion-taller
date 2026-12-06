import { registerDecorator, ValidationOptions } from 'class-validator';
import { isAuthSecret, isP256dh } from '../lib/push-keys';

function decorator(
  name: string,
  check: (value: unknown) => boolean,
  message: string,
) {
  return (validationOptions?: ValidationOptions) =>
    (object: object, propertyName: string) =>
      registerDecorator({
        name,
        target: object.constructor,
        propertyName,
        options: { message, ...validationOptions },
        validator: { validate: check },
      });
}

/** base64url que decodifica a 65 bytes y empieza por 0x04 (clave pública P-256 sin comprimir). */
export const IsP256dhKey = decorator(
  'isP256dhKey',
  isP256dh,
  'La clave pública de la suscripción no es válida',
);

/** base64url que decodifica a 16 bytes. */
export const IsAuthSecret = decorator(
  'isAuthSecret',
  isAuthSecret,
  'El secreto de la suscripción no es válido',
);
