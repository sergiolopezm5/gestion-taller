import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const V1_DIR = resolve(__dirname, '../../../../contracts/platform/v1');

export const readJson = (...parts: string[]) =>
  JSON.parse(readFileSync(join(V1_DIR, ...parts), 'utf8'));

/** Valida contra los esquemas de contracts/platform/v1/schemas (la fuente común, D-044). */
export function contractValidator() {
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  for (const file of readdirSync(join(V1_DIR, 'schemas'))) {
    ajv.addSchema(readJson('schemas', file), file.replace('.schema.json', ''));
  }
  return (schema: string, data: unknown) => {
    const validate = ajv.getSchema(schema);
    if (!validate) throw new Error(`Esquema desconocido: ${schema}`);
    const ok = validate(data) as boolean;
    return { ok, errors: ok ? [] : validate.errors };
  };
}
