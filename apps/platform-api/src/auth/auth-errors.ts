import { ForbiddenException, HttpException } from '@nestjs/common';

export function accountLocked(retryAfter: number) {
  return new HttpException(
    {
      statusCode: 423,
      code: 'ACCOUNT_LOCKED',
      message: 'Cuenta bloqueada temporalmente por demasiados intentos.',
      retryAfter,
    },
    423,
  );
}

export function passwordChangeRequired() {
  return new ForbiddenException({
    statusCode: 403,
    code: 'PASSWORD_CHANGE_REQUIRED',
    message: 'Debes cambiar la contraseña temporal antes de continuar.',
  });
}

export function invalidTotp() {
  return new ForbiddenException({
    statusCode: 403,
    code: 'TOTP_INVALID',
    message: 'El código no es correcto.',
  });
}
