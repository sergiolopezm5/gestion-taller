/**
 * Piezas comunes de las fuentes sobre la plataforma OATS (TotalEnergies y Shell): tipo de fluido,
 * potencia, código de motor y años de un equipo.
 */
import { fold } from './fluid-kind';
import { FluidKind } from './fluid-profile.types';

/** Tipo de fluido de una aplicación OATS: `app_type_original` (Engine, Transmission, Coolant…) y su nombre. */
export function oatsKind(typeOriginal: string, appName: string): FluidKind {
  const type = fold(typeOriginal);
  const name = fold(appName);
  if (type.startsWith('engine')) return 'ENGINE_OIL';
  if (type.startsWith('transmission')) {
    if (/manual/.test(name)) return 'MANUAL_GEARBOX';
    if (/autom/.test(name)) return 'AUTO_GEARBOX';
    return 'OTHER';
  }
  if (type.startsWith('coolant')) return 'COOLANT';
  if (type.startsWith('brake')) return 'BRAKE';
  if (type.startsWith('steering')) return 'POWER_STEERING';
  if (type.startsWith('grease')) return 'GREASE';
  if (/aire acondicionado|air condition|climatiza/.test(name)) return 'AC';
  return 'OTHER';
}

/** Último paréntesis del texto: «… 55kW (AFF)» -> «AFF». */
export function lastParenthesis(text: string): string | undefined {
  const all = [...text.matchAll(/\(([^()]+)\)/g)];
  return all.length ? all[all.length - 1][1].trim() : undefined;
}

export function kwFrom(text: string): number | undefined {
  const match = /(\d+(?:[.,]\d+)?)\s*kW/i.exec(text);
  return match ? Number(match[1].replace(',', '.')) : undefined;
}

export function yearOf(value: unknown): number | undefined {
  const n = Number(typeof value === 'string' ? value : NaN);
  return Number.isInteger(n) && n > 1800 && n < 3000 ? n : undefined;
}
