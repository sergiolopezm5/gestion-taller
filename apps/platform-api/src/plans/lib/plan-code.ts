/** Código del plan: es lo que va firmado en la licencia y no cambia nunca. */
export const PLAN_CODE_REGEX = /^[A-Z0-9_]{2,32}$/;
export const PLAN_CODE_MESSAGE =
  'El código debe tener de 2 a 32 caracteres: mayúsculas, números y guion bajo.';
export const MAX_PLAN_LIMIT = 1_000_000;
