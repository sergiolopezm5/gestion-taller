import { AssistantUnit } from './assistant-actions.parser';

type Magnitude = 'count' | 'volume' | 'mass' | 'length';

/** Magnitud de cada unidad y su factor respecto a la unidad menor (ml, g, mm). */
const UNITS: Record<AssistantUnit, { magnitude: Magnitude; factor: number }> = {
  ud: { magnitude: 'count', factor: 1 },
  ml: { magnitude: 'volume', factor: 1 },
  cl: { magnitude: 'volume', factor: 10 },
  L: { magnitude: 'volume', factor: 1000 },
  g: { magnitude: 'mass', factor: 1 },
  kg: { magnitude: 'mass', factor: 1000 },
  mm: { magnitude: 'length', factor: 1 },
  cm: { magnitude: 'length', factor: 10 },
  m: { magnitude: 'length', factor: 1000 },
};

/** Decimales máximos de una cantidad de línea de material. */
export const QUANTITY_DECIMALS = 3;

/** Cantidad máxima de una línea dictada (la misma que admiten el analizador y el PATCH). */
export const QUANTITY_LIMIT = 9999;

/** `reason` solo viene cuando no se puede convertir (el tsconfig no es estricto: sin uniones). */
export interface UnitConversion {
  ok: boolean;
  quantity: number | null;
  reason: 'MAGNITUDE' | 'DECIMALS' | 'RANGE' | null;
}

/**
 * Pasa una cantidad de `from` a `to`. Solo dentro de la misma magnitud (volumen, masa,
 * longitud) y solo si el resultado es exacto con 3 decimales; si no, no convierte.
 * Cálculo en milésimas enteras para no arrastrar errores de coma flotante.
 */
export function convertQuantity(
  quantity: number,
  from: AssistantUnit,
  to: AssistantUnit,
): UnitConversion {
  if (from === to) return { ok: true, quantity, reason: null };
  const source = UNITS[from];
  const target = UNITS[to];
  if (source.magnitude !== target.magnitude || source.magnitude === 'count')
    return { ok: false, quantity: null, reason: 'MAGNITUDE' };
  const exact = quantity * 10 ** QUANTITY_DECIMALS;
  const milli = Math.round(exact);
  // Por debajo de una milésima (o con más decimales) no hay conversión exacta: no se redondea a 0.
  if (milli <= 0 || Math.abs(exact - milli) > 1e-6)
    return { ok: false, quantity: null, reason: 'DECIMALS' };
  const scaled = milli * source.factor;
  if (scaled % target.factor !== 0)
    return { ok: false, quantity: null, reason: 'DECIMALS' };
  const converted = scaled / target.factor / 10 ** QUANTITY_DECIMALS;
  if (converted > QUANTITY_LIMIT)
    return { ok: false, quantity: null, reason: 'RANGE' };
  return { ok: true, quantity: converted, reason: null };
}
