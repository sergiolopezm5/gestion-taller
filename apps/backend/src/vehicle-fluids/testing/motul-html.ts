/**
 * Apoyo de tests de Motul (T-0088): codifica en «flatted» (nodo 0 = raíz; dentro de objetos y
 * arrays un string es el índice, en texto, de otro nodo; un nodo string es un valor; números,
 * booleanos y null van en línea) y monta la página con `__NEXT_DATA__`.
 */
export function toFlatted(root: unknown): unknown[] {
  const nodes: unknown[] = [];
  const seen = new Map<unknown, number>();
  const add = (value: unknown): unknown => {
    if (
      value === null ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    )
      return value;
    const known = seen.get(value);
    if (known !== undefined) return String(known);
    const index = nodes.length;
    nodes.push(null);
    seen.set(value, index);
    if (typeof value === 'string') nodes[index] = value;
    else if (Array.isArray(value)) nodes[index] = value.map(add);
    else
      nodes[index] = Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([k, v]) => [
          k,
          add(v),
        ]),
      );
    return String(index);
  };
  add(root);
  return nodes;
}

export interface MotulRecommendationSample {
  components: unknown[];
  [key: string]: unknown;
}

/** `__NEXT_DATA__` con `components` en «flatted» y el resto de `pageProps` en JSON normal. */
export function nextDataJson(
  sample: MotulRecommendationSample,
  overrides: Record<string, unknown> = {},
): string {
  const { components, ...rest } = sample;
  return JSON.stringify({
    props: {
      pageProps: { ...rest, components: toFlatted(components), ...overrides },
    },
    page: '/recommendations/[id]',
  });
}

export function motulHtml(json: string): string {
  return `<!DOCTYPE html><html><head><title>Motul</title></head><body><div id="__next"></div><script id="__NEXT_DATA__" type="application/json">${json}</script></body></html>`;
}

export function motulPage(
  sample: MotulRecommendationSample,
  overrides: Record<string, unknown> = {},
): string {
  return motulHtml(nextDataJson(sample, overrides));
}
