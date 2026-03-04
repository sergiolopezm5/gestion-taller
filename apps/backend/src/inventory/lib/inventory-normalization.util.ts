export function normalizeInventoryText(value: string) {
  return value.trim().replace(/\s+/g, ' ');
}

export function normalizeInventoryName(value: string) {
  return normalizeInventoryText(value).toUpperCase();
}

export function sanitizeSkuToken(value: string) {
  return normalizeInventoryText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 6);
}
