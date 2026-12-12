import {
  BadRequestException,
  ValidationPipe,
  ValidationError as NestValidationError,
} from '@nestjs/common';
import { getMetadataStorage, ValidationError } from 'class-validator';

export interface FieldError {
  field: string;
  constraint: string;
  message: string;
}

type Msg = (n?: string) => string;

const withN =
  (base: string, tail: string): Msg =>
  (n) =>
    n ? `${base} ${n}${tail}` : base;

const MESSAGES: Record<string, Msg> = {
  isNotEmpty: () => 'Obligatorio',
  isDefined: () => 'Obligatorio',
  isString: () => 'Debe ser texto',
  maxLength: (n) => (n ? `Máximo ${n} caracteres` : 'Demasiado largo'),
  minLength: (n) => (n ? `Mínimo ${n} caracteres` : 'Demasiado corto'),
  length: () => 'Longitud no válida',
  isEmail: () => 'Email no válido',
  isInt: () => 'Debe ser un número entero',
  isNumber: () => 'Debe ser un número',
  isPositive: () => 'Debe ser mayor que 0',
  min: withN('Mínimo', ''),
  max: withN('Máximo', ''),
  matches: () => 'Formato no válido',
  isEnum: () => 'Valor no permitido',
  isIn: () => 'Valor no permitido',
  isUUID: () => 'Identificador no válido',
  isDateString: () => 'Fecha no válida',
  isISO8601: () => 'Fecha no válida',
  isBoolean: () => 'Debe ser sí o no',
  isArray: () => 'Debe ser una lista',
  arrayMinSize: (n) => (n ? `Mínimo ${n} elementos` : 'Faltan elementos'),
  arrayMaxSize: (n) => (n ? `Máximo ${n} elementos` : 'Demasiados elementos'),
  nestedValidation: () => 'Valor no válido',
  whitelistValidation: () => 'Valor no válido',
  unknownValue: () => 'Valor no válido',
};

/** Número del mensaje en inglés de class-validator (último recurso). */
function numberFromMessage(original: string): string | undefined {
  return /(-?\d+(?:\.\d+)?)/.exec(original)?.[1];
}

/** Valor del primer argumento del constraint según los metadatos del DTO. */
function metaArg(
  target: object | undefined,
  property: string,
  constraint: string,
): { n?: string; custom?: string } {
  if (!target || typeof target !== 'function') return {};
  const metas = getMetadataStorage().getTargetValidationMetadatas(
    target as new () => unknown,
    '',
    false,
    false,
  );
  const meta = metas.find(
    (m) =>
      m.propertyName === property &&
      (m.name === constraint || m.type === constraint),
  );
  if (!meta) return {};
  const first: unknown = meta.constraints?.[0];
  // El mensaje propio solo vale si no nombra el campo: «workdayStartTime must be in HH:MM
  // format» o «date debe tener formato…» no sirven bajo un campo del formulario.
  const custom =
    typeof meta.message === 'string' &&
    meta.message &&
    !new RegExp(`\\b${property}\\b`).test(meta.message)
      ? meta.message
      : undefined;
  return {
    n: typeof first === 'number' ? String(first) : undefined,
    custom,
  };
}

function flatten(
  errors: ValidationError[],
  parent: string,
  out: FieldError[],
  flat: string[],
): void {
  for (const e of errors) {
    const field = parent ? `${parent}.${e.property}` : e.property;
    for (const [constraint, original] of Object.entries(e.constraints ?? {})) {
      // Igual que el pipe por defecto de Nest: prefijo con la ruta del padre.
      flat.push(parent ? `${parent}.${original}` : original);
      const { n, custom } = metaArg(
        e.target?.constructor,
        e.property,
        constraint,
      );
      const base = MESSAGES[constraint];
      const message =
        custom ??
        (base ? base(n ?? numberFromMessage(original)) : 'Valor no válido');
      out.push({ field, constraint, message });
    }
    if (e.children?.length) flatten(e.children, field, out, flat);
  }
}

export function buildValidationException(
  errors: NestValidationError[],
): BadRequestException {
  const list: FieldError[] = [];
  const message: string[] = [];
  flatten(errors as ValidationError[], '', list, message);
  return new BadRequestException({
    statusCode: 400,
    error: 'Bad Request',
    message,
    errors: list,
  });
}

export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    transform: true,
    whitelist: true,
    exceptionFactory: buildValidationException,
  });
}
