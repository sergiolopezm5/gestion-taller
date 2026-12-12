import { SERVICE_TEMPLATE_NAME_MAX } from '../dto/create-service-template.dto';

const DUPLICATE_SUFFIX = ' (copia)';

/** Nombre de la copia: «nombre (copia)», recortando el original para no pasar del máximo. */
export function duplicateName(name: string): string {
  const max = SERVICE_TEMPLATE_NAME_MAX - DUPLICATE_SUFFIX.length;
  return `${name.slice(0, max).trimEnd()}${DUPLICATE_SUFFIX}`;
}
