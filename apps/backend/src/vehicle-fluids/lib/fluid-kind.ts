import { FluidKind } from './fluid-profile.types';

/** Texto sin tildes y en minúsculas, para comparar y clasificar por nombre. */
export function fold(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * Tipos de fluido cuyos productos llevan imagen del bote: aceite de motor (D-452) y refrigerante
 * (T-0085). El resto no se sirve aunque la fuente dé imagen.
 */
export const FLUID_IMAGE_KINDS: ReadonlySet<FluidKind> = new Set<FluidKind>([
  'ENGINE_OIL',
  'COOLANT',
]);

/** Tipo de fluido a partir del nombre del componente en español (Castrol e IADA). */
export function classifyFluidKind(name: string): FluidKind {
  const n = fold(name);
  if (/diferencial|transferencia/.test(n)) return 'OTHER';
  if (/transmision|caja de cambio|cambio/.test(n)) {
    if (/manual/.test(n)) return 'MANUAL_GEARBOX';
    if (/automatic/.test(n)) return 'AUTO_GEARBOX';
    return 'OTHER';
  }
  if (/refrigera/.test(n)) return 'COOLANT';
  if (/freno|embrague/.test(n)) return 'BRAKE';
  if (/direccion/.test(n)) return 'POWER_STEERING';
  if (/aire|climatiza/.test(n)) return 'AC';
  if (/grasa|engrase/.test(n)) return 'GREASE';
  if (/^motor/.test(n)) return 'ENGINE_OIL';
  return 'OTHER';
}
