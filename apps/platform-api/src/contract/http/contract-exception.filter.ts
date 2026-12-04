import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
  ValidationError,
} from '@nestjs/common';
import { Response } from 'express';

export class ContractValidationException extends BadRequestException {
  constructor(public readonly fields: string[]) {
    super('INVALID_REQUEST');
  }
}

/** Rutas de los campos inválidos (nombres del DTO e índices): nunca el valor recibido. */
export function validationFields(
  errors: ValidationError[],
  prefix = '',
): string[] {
  return errors.flatMap((error) => {
    const path = prefix ? `${prefix}.${error.property}` : error.property;
    return error.children?.length
      ? validationFields(error.children, path)
      : [path];
  });
}

function isClientError(error: unknown): error is { status: number } {
  const status = (error as { status?: unknown } | null)?.status;
  return (
    typeof (error as { type?: unknown } | null)?.type === 'string' &&
    typeof status === 'number' &&
    status >= 400 &&
    status < 500
  );
}

const INTERNAL = { error: 'INTERNAL_ERROR', message: 'Error interno.' };

const BY_STATUS: Record<number, { error: string; message: string }> = {
  400: {
    error: 'INVALID_REQUEST',
    message: 'Los datos enviados no son válidos.',
  },
  401: { error: 'UNAUTHORIZED', message: 'Credenciales no válidas.' },
  403: { error: 'FORBIDDEN', message: 'Operación no permitida.' },
  404: { error: 'NOT_FOUND', message: 'Recurso no encontrado.' },
  405: { error: 'METHOD_NOT_ALLOWED', message: 'Método no permitido.' },
  415: {
    error: 'UNSUPPORTED_MEDIA_TYPE',
    message: 'El tipo de contenido debe ser application/json.',
  },
  413: {
    error: 'PAYLOAD_TOO_LARGE',
    message: 'La petición es demasiado grande.',
  },
  429: {
    error: 'RATE_LIMITED',
    message: 'Demasiadas peticiones. Inténtalo de nuevo más tarde.',
  },
};

/**
 * Filtro de la app de contrato: cuerpo de error uniforme `{ statusCode, error, message }`.
 * Sin trazas, sin el mensaje original y sin reflejar valores del cliente (SEC-20).
 */
@Catch()
export class ContractExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Contrato');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    let status = 500;
    if (exception instanceof HttpException) {
      status = exception.getStatus();
    } else if (isClientError(exception)) {
      // Errores del analizador de cuerpo (http-errors): 413 por tamaño, 400 por JSON roto.
      status = exception.status;
    } else {
      const name = (exception as { name?: string } | null)?.name ?? 'Error';
      const code = (exception as { code?: string } | null)?.code;
      this.logger.error(
        `Error no controlado: ${name}${code ? ` (${code})` : ''}`,
      );
    }
    // Todo 4xx no listado se trata como 400 INVALID_REQUEST y todo 5xx como 500: el conjunto de
    // códigos de `error` es cerrado y está documentado en platform-contract.md.
    const effective = BY_STATUS[status] ? status : status >= 500 ? 500 : 400;
    const known = BY_STATUS[effective] ?? INTERNAL;
    const body: Record<string, unknown> = {
      statusCode: effective,
      error: known.error,
      message: known.message,
    };
    if (exception instanceof ContractValidationException) {
      body.fields = exception.fields;
    }
    if (status === 429) {
      const retryAfter = Number(res.getHeader('Retry-After'));
      if (Number.isFinite(retryAfter)) body.retryAfter = retryAfter;
    }
    res.status(body.statusCode as number).json(body);
  }
}
