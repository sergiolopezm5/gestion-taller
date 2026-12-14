import { FluidComponent } from './fluid-profile.types';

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
  const plain = stripTags(decodeEntities(stripTags(value)))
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
 * Última pasada común a los dos proveedores: limpia todos los textos, aplica los topes,
 * y descarta los componentes sin capacidad, sin productos y sin notas.
 */
export function finalizeComponents(
  components: FluidComponent[],
): FluidComponent[] {
  const out: FluidComponent[] = [];
  for (const raw of components) {
    const products: FluidComponent['products'] = [];
    for (const product of raw.products) {
      const name = cleanText(product.name);
      if (!name || products.some((p) => p.name === name)) continue;
      const note = cleanText(product.note);
      products.push(note ? { name, note } : { name });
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
