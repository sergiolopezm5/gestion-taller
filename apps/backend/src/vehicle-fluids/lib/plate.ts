import { BadRequestException } from '@nestjs/common';

/** Mayúsculas y solo A-Z0-9 (sin espacios, guiones ni puntos). */
export function normalizeFluidPlate(raw: string): string {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

const CURRENT_PLATE = /^\d{4}[BCDFGHJKLMNPRSTVWXYZ]{3}$/;
const PROVINCIAL_PLATE = /^[A-Z]{1,2}\d{4}[A-Z]{0,2}$/;

/** Matrícula española ya normalizada: formato actual o provincial antiguo. */
export function isSpanishPlate(plate: string): boolean {
  return CURRENT_PLATE.test(plate) || PROVINCIAL_PLATE.test(plate);
}

/** Matrícula normalizada o 400 «Matrícula no válida». */
export function requireFluidPlate(raw: string): string {
  const plate = normalizeFluidPlate(raw);
  if (!isSpanishPlate(plate))
    throw new BadRequestException('Matrícula no válida');
  return plate;
}
