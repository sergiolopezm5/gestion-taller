import { registerDecorator, ValidationOptions } from 'class-validator';

/** bcrypt solo usa los primeros 72 BYTES: un texto de 72 caracteres UTF-8 puede pasarse. */
export const MAX_PASSWORD_BYTES = 72;

export function exceedsPasswordBytes(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    Buffer.byteLength(value, 'utf8') > MAX_PASSWORD_BYTES
  );
}

export function MaxPasswordBytes(options?: ValidationOptions) {
  return (target: object, propertyName: string) =>
    registerDecorator({
      name: 'maxPasswordBytes',
      target: target.constructor,
      propertyName,
      options: {
        message: `La contraseña no puede superar ${MAX_PASSWORD_BYTES} bytes.`,
        ...options,
      },
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && !exceedsPasswordBytes(value),
      },
    });
}
