import {
  FluidComponent,
  FluidKind,
  FluidProduct,
  RawFluidComponent,
  RawFluidProduct,
} from './fluid-profile.types';
import { isRecord } from './guards';
import { safeImageUrl, safeProductId } from './product';

export const MAX_TEXT_LENGTH = 200;
export const MAX_COMPONENTS = 30;
export const MAX_PRODUCTS = 10;
export const MAX_NOTES = 10;

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  aacute: 'á',
  eacute: 'é',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  Aacute: 'Á',
  Eacute: 'É',
  Iacute: 'Í',
  Oacute: 'Ó',
  Uacute: 'Ú',
  ntilde: 'ñ',
  Ntilde: 'Ñ',
  uuml: 'ü',
  Uuml: 'Ü',
  deg: '°',
  ordm: 'º',
  ordf: 'ª',
  reg: '®',
  copy: '©',
  trade: '™',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (all, body) => {
    const name = String(body);
    if (name[0] === '#') {
      const code =
        name[1] === 'x' || name[1] === 'X'
          ? parseInt(name.slice(2), 16)
          : parseInt(name.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return ' ';
      try {
        return String.fromCodePoint(code);
      } catch {
        return ' ';
      }
    }
    return NAMED_ENTITIES[name] ?? NAMED_ENTITIES[name.toLowerCase()] ?? ' ';
  });
}

function stripTags(text: string): string {
  return text
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/?[a-zA-Z!][^>]*>/g, ' ');
}

/**
 * Texto plano de un dato del proveedor: sin etiquetas ni entidades, espacios juntos y
 * recortado. Nunca devuelve HTML: tras decodificar se vuelven a quitar etiquetas y se
 * eliminan los `<` y `>` que sobren.
 */
export function cleanText(value: unknown, max = MAX_TEXT_LENGTH): string {
  if (typeof value !== 'string') return '';
  // Se corta la entrada antes de las regex: un texto enorme no cuesta más CPU que uno largo.
  const plain = stripTags(decodeEntities(stripTags(value.slice(0, max * 10))))
    // Un `<` o `>` suelto (p. ej. «>-40°C») no es una etiqueta, pero tampoco se deja ASCII.
    .replace(/</g, '＜')
    .replace(/>/g, '＞')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > max ? plain.slice(0, max).trim() : plain;
}

function uniqueLimited(values: string[], limit: number): string[] {
  const out: string[] = [];
  for (const value of values) {
    if (value && !out.includes(value)) out.push(value);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Última pasada común a los proveedores (y a lo guardado al leerlo): limpia todos los textos,
 * valida id e imagen de cada producto, aplica los topes y descarta los componentes sin capacidad,
 * sin productos y sin notas. El rol sale de la posición: el primer producto es el único
 * `RECOMMENDED` y el resto son `ALTERNATIVE`, en el orden de la fuente (D-453).
 */
export function finalizeComponents(
  components: RawFluidComponent[],
): FluidComponent[] {
  const out: FluidComponent[] = [];
  for (const raw of components) {
    const products: FluidProduct[] = [];
    const seen = new Set<string>();
    for (const product of raw.products) {
      const name = cleanText(product.name);
      const note = cleanText(product.note);
      // Repetido: mismo nombre (o, con `byCondition`, mismo nombre y nota).
      const key = product.byCondition ? `${name}\u0000${note}` : name;
      if (!name || seen.has(key)) continue;
      seen.add(key);
      const productId = safeProductId(product.productId);
      const imageUrl = safeImageUrl(product.imageUrl);
      products.push({
        name,
        ...(note ? { note } : {}),
        ...(productId ? { productId } : {}),
        role: products.length === 0 ? 'RECOMMENDED' : 'ALTERNATIVE',
        ...(imageUrl ? { imageUrl } : {}),
        ...(product.byCondition ? { byCondition: true } : {}),
      });
      if (products.length >= MAX_PRODUCTS) break;
    }
    const notes = uniqueLimited(
      raw.notes.map((n) => cleanText(n)),
      MAX_NOTES,
    );
    const capacityText = cleanText(raw.capacityText);
    if (!capacityText && products.length === 0 && notes.length === 0) continue;
    const interval = cleanText(raw.interval);
    const component: FluidComponent = {
      kind: raw.kind,
      label: cleanText(raw.label) || 'Otro',
      capacityText,
      notes,
      products,
    };
    if (raw.capacityL !== undefined && Number.isFinite(raw.capacityL))
      component.capacityL = raw.capacityL;
    if (
      raw.filterCapacityL !== undefined &&
      Number.isFinite(raw.filterCapacityL)
    )
      component.filterCapacityL = raw.filterCapacityL;
    if (interval) component.interval = interval;
    out.push(component);
    if (out.length >= MAX_COMPONENTS) break;
  }
  return out;
}

const FLUID_KINDS: readonly FluidKind[] = [
  'ENGINE_OIL',
  'MANUAL_GEARBOX',
  'AUTO_GEARBOX',
  'COOLANT',
  'BRAKE',
  'POWER_STEERING',
  'AC',
  'GREASE',
  'OTHER',
];

/** Nota con la que Castrol marcaba el recomendado antes de `role` (perfiles `v: 1`). */
const LEGACY_RECOMMENDED_NOTE = 'Recomendado';

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

function storedProduct(value: unknown): RawFluidProduct | null {
  if (!isRecord(value)) return null;
  const productId = safeProductId(value.productId);
  const imageUrl = safeImageUrl(value.imageUrl);
  return {
    name: typeof value.name === 'string' ? value.name : '',
    ...(typeof value.note === 'string' ? { note: value.note } : {}),
    ...(productId ? { productId } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...(value.byCondition === true ? { byCondition: true } : {}),
  };
}

function storedComponent(
  value: unknown,
  legacy: boolean,
): RawFluidComponent | null {
  if (!isRecord(value)) return null;
  const kind = FLUID_KINDS.find((k) => k === value.kind) ?? 'OTHER';
  const products = (Array.isArray(value.products) ? value.products : [])
    .map(storedProduct)
    .filter((p): p is RawFluidProduct => p !== null);
  if (legacy && products[0]?.note === LEGACY_RECOMMENDED_NOTE)
    delete products[0].note;
  const capacityL = finiteNumber(value.capacityL);
  const filterCapacityL = finiteNumber(value.filterCapacityL);
  return {
    kind,
    label: typeof value.label === 'string' ? value.label : '',
    capacityText:
      typeof value.capacityText === 'string' ? value.capacityText : '',
    ...(capacityL !== undefined ? { capacityL } : {}),
    ...(filterCapacityL !== undefined ? { filterCapacityL } : {}),
    notes: (Array.isArray(value.notes) ? value.notes : []).filter(
      (n): n is string => typeof n === 'string',
    ),
    ...(typeof value.interval === 'string' ? { interval: value.interval } : {}),
    products,
  };
}

/**
 * Componentes de un `VehicleFluidProfile.data` guardado, de cualquier versión. Se recomponen con
 * tolerancia (un `data` raro da `[]` o descarta lo que no encaja, nunca lanza) y pasan por
 * `finalizeComponents`: los perfiles `v: 1` reciben así el rol (el primero, recomendado) sin
 * migrar datos, y pierden la nota «Recomendado» de Castrol, que ya expresa el rol (D-453).
 */
export function readStoredComponents(data: unknown): FluidComponent[] {
  if (!isRecord(data) || !Array.isArray(data.components)) return [];
  const legacy = data.v !== 2;
  const components = data.components
    .slice(0, MAX_COMPONENTS * 2)
    .map((c) => storedComponent(c, legacy))
    .filter((c): c is RawFluidComponent => c !== null);
  return finalizeComponents(components);
}
