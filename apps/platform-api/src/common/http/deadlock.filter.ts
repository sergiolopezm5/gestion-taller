import {
  ArgumentsHost,
  Catch,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from '@prisma/client';

/** Interbloqueo (40P01) o fallo de serialización (40001) de Postgres, tal como lo devuelve Prisma. */
export function isDeadlock(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2034') return true;
    const sqlState = (error.meta as { code?: unknown } | undefined)?.code;
    if (sqlState === '40P01' || sqlState === '40001') return true;
  }
  const message = (error as { message?: unknown } | null)?.message;
  return (
    typeof message === 'string' &&
    (message.includes('40P01') || message.includes('deadlock detected'))
  );
}

export const DEADLOCK_MESSAGE =
  'Otro cambio simultáneo ha chocado con este. Recarga e inténtalo de nuevo.';

/**
 * Último recurso: si dos operaciones se interbloquean pese al orden fijo de bloqueos, el usuario
 * ve un 409 ("recarga e inténtalo de nuevo") y no un 500. El resto de errores sigue su curso.
 */
@Catch(
  Prisma.PrismaClientKnownRequestError,
  Prisma.PrismaClientUnknownRequestError,
)
@Injectable()
export class DeadlockFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    super.catch(
      isDeadlock(exception)
        ? new ConflictException(DEADLOCK_MESSAGE)
        : exception,
      host,
    );
  }
}
