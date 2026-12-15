import { HTMLElement, parse } from 'node-html-parser';
import { upperBound } from './capacity';
import { classifyFluidKind, fold } from './fluid-kind';
import {
  FluidComponent,
  FluidsSourceError,
  IadaOption,
  RawFluidComponent,
  RawFluidProduct,
} from './fluid-profile.types';
import { iadaProductSlug } from './product';
import { cleanText, finalizeComponents } from './text';

/**
 * Parser de los fragmentos HTML de IADA. Solo se lee `.text` de cada nodo y se pasa por
 * `cleanText`: ninguna etiqueta llega a lo que se guarda o se devuelve. Los únicos atributos que
 * se leen son el `value` de las opciones (id hexadecimal validado) y el `href` del enlace de cada
 * producto, del que solo se guarda el slug si es exactamente `https://www.iada.es/product/<slug>/`.
 */

const ID = /^[A-Za-z0-9]{1,32}$/;
const MAX_OPTIONS = 2000;
const YEARS_SUFFIX = /\s*\((\d{4})\s*-\s*(\d{4})?\s*\)\s*$/;

/** `true` si el id de IADA tiene la forma esperada (hexadecimal corto). */
export function isIadaId(value: unknown): value is string {
  return typeof value === 'string' && ID.test(value);
}

function parseOption(el: HTMLElement): IadaOption | null {
  const id = el.getAttribute('value')?.trim();
  if (!id || id === '0' || !isIadaId(id)) return null;
  const label = cleanText(el.text);
  if (!label) return null;
  const match = YEARS_SUFFIX.exec(label);
  const name = match ? label.slice(0, match.index).trim() : label;
  if (!name) return null;
  const option: IadaOption = { id, label, name };
  if (match) {
    option.yearFrom = Number(match[1]);
    if (match[2]) option.yearTo = Number(match[2]);
  }
  return option;
}

/**
 * Opciones de un selector. Sin ninguna `<option>` (ni la de «Seleccione…») el fragmento no es
 * lo esperado: `BAD_RESPONSE`. Con `requireItems` (marcas) una lista vacía también lo es.
 */
export function parseIadaOptions(
  html: string,
  requireItems = false,
): IadaOption[] {
  const elements = parse(html).querySelectorAll('option');
  if (elements.length === 0) throw new FluidsSourceError('BAD_RESPONSE');
  const out: IadaOption[] = [];
  const seen = new Set<string>();
  for (const el of elements.slice(0, MAX_OPTIONS)) {
    const option = parseOption(el);
    if (!option || seen.has(option.id)) continue;
    seen.add(option.id);
    out.push(option);
  }
  if (requireItems && out.length === 0)
    throw new FluidsSourceError('BAD_RESPONSE');
  return out;
}

/**
 * «Motor AEH, AKL» -> etiqueta «Motor» y código «AEH, AKL». El código empieza en la primera
 * palabra (que no sea la inicial) con algún dígito o toda en mayúsculas.
 */
function splitTitle(title: string): { label: string; code: string } {
  const words = title.split(' ');
  const index = words.findIndex(
    (w, i) =>
      i > 0 && (/\d/.test(w) || /^[A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ,/.-]+$/.test(w)),
  );
  if (index < 0) return { label: title, code: '' };
  return {
    label: words.slice(0, index).join(' ').trim(),
    code: words.slice(index).join(' ').trim(),
  };
}

const CAPACITY =
  /^capacidad\s+(filtro\s+)?([\d.,]+(?:\s*-\s*[\d.,]+)?)\s*litros?\b\s*(?:\((.*)\))?\s*$/i;

interface CapacityLine {
  text: string;
  value?: number;
  filter: boolean;
}

function parseCapacity(line: string): CapacityLine {
  const match = CAPACITY.exec(line);
  if (match) {
    const filter = !!match[1];
    const range = match[2].replace(/\s+/g, '');
    const condition = match[3]?.trim();
    const text = `${range} L${filter ? ' (filtro)' : ''}${condition ? ` (${condition})` : ''}`;
    return { text, value: upperBound(range), filter };
  }
  // Otra unidad u otro formato: se enseña tal cual, sin número.
  const filter = /^capacidad\s+filtro\b/i.test(line);
  return {
    text: line.replace(/^capacidad\s+/i, '').trim(),
    filter,
  };
}

function itemsOf(panelItem: HTMLElement): string[] {
  return panelItem
    .querySelectorAll('li')
    .map((li) => cleanText(li.text))
    .filter(Boolean);
}

function parseComponent(
  title: string,
  panel: HTMLElement | null,
): RawFluidComponent {
  const { label, code } = splitTitle(title);
  const capacities: CapacityLine[] = [];
  const notes: string[] = [];
  const products: RawFluidProduct[] = [];
  if (code) notes.push(`Código: ${code}`);

  for (const block of panel?.querySelectorAll('.item-panel') ?? []) {
    const literal = fold(cleanText(block.querySelector('.item-literal')?.text));
    const item = block.querySelector('.item');
    if (!item) continue;
    if (literal.startsWith('capacidad')) {
      for (const line of itemsOf(item)) capacities.push(parseCapacity(line));
    } else if (literal.startsWith('uso')) {
      for (const use of itemsOf(item)) {
        if (fold(use) !== 'normal') notes.push(`Uso: ${use}`);
      }
    } else if (literal.startsWith('producto')) {
      for (const li of item.querySelectorAll('li')) {
        const full = cleanText(li.text);
        if (!full) continue;
        const name = cleanText(li.querySelector('u')?.text);
        if (!name) {
          notes.push(full);
          continue;
        }
        const note = full.replace(name, ' ').replace(/\s+/g, ' ').trim();
        // La imagen de IADA está en su página de producto (T-0084): aquí solo el slug.
        const productId = iadaProductSlug(
          li.querySelector('a')?.getAttribute('href'),
        );
        products.push({
          name,
          ...(note ? { note } : {}),
          ...(productId ? { productId } : {}),
        });
      }
    }
  }

  const volumes = capacities.filter((c) => !c.filter);
  const filters = capacities.filter((c) => c.filter);
  const component: RawFluidComponent = {
    kind: classifyFluidKind(label),
    label,
    capacityText: capacities.map((c) => c.text).join('; '),
    notes,
    products,
  };
  if (volumes.length === 1 && volumes[0].value !== undefined)
    component.capacityL = volumes[0].value;
  if (filters.length === 1 && filters[0].value !== undefined)
    component.filterCapacityL = filters[0].value;
  return component;
}

/** Recomendación de un tipo: un componente por cada `button.accordion` y su `div.panel`. */
export function parseIadaRecommendation(html: string): FluidComponent[] {
  const buttons = parse(html).querySelectorAll('button.accordion');
  if (buttons.length === 0) throw new FluidsSourceError('BAD_RESPONSE');
  const components: RawFluidComponent[] = [];
  for (const button of buttons) {
    const title = cleanText(button.querySelector('b')?.text);
    if (!title) continue;
    const next = button.nextElementSibling;
    const panel = next?.classList.contains('panel') ? next : null;
    components.push(parseComponent(title, panel));
  }
  const result = finalizeComponents(components);
  if (result.length === 0) throw new FluidsSourceError('BAD_RESPONSE');
  return result;
}
