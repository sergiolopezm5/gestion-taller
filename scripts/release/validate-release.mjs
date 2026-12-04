#!/usr/bin/env node
// Valida un release.json contra contracts/platform/release/release.schema.json, sin dependencias.
// Implementa solo el subconjunto de JSON Schema que usa ese esquema (type, const, enum, pattern,
// required, properties, additionalProperties, items, uniqueItems, minimum/maximum, minLength/maxLength,
// $ref local a #/$defs) y añade las reglas que un esquema no expresa (semver, coherencia de repositorios).
//
// Uso: node scripts/release/validate-release.mjs <release.json>
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compareSemver, parseSemver } from './lib.mjs';

export const SCHEMA_PATH = new URL('../../contracts/platform/release/release.schema.json', import.meta.url);

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (Number.isInteger(value)) return 'integer';
  return typeof value;
}

function typeMatches(expected, value) {
  const actual = typeOf(value);
  return actual === expected || (expected === 'number' && actual === 'integer');
}

function validateNode(schema, value, path, root, errors) {
  if (schema.$ref) {
    const target = schema.$ref.startsWith('#/') ? schema.$ref.slice(2).split('/').reduce((n, k) => (n && Object.hasOwn(n, k) ? n[k] : undefined), root) : undefined;
    if (!target) throw new Error(`$ref no soportada: ${schema.$ref}`);
    return validateNode(target, value, path, root, errors);
  }
  if ('const' in schema && value !== schema.const) {
    errors.push(`${path}: debe valer ${JSON.stringify(schema.const)}`);
    return;
  }
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: valor no permitido`);
  if (schema.type && !typeMatches(schema.type, value)) {
    errors.push(`${path}: debe ser ${schema.type}`);
    return;
  }
  if (typeof value === 'string') {
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${path}: no cumple el formato ${schema.pattern}`);
    if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${path}: demasiado corto`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) errors.push(`${path}: demasiado largo`);
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path}: menor que ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path}: mayor que ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.uniqueItems && new Set(value.map((v) => JSON.stringify(v))).size !== value.length) errors.push(`${path}: elementos repetidos`);
    if (schema.items) value.forEach((item, i) => validateNode(schema.items, item, `${path}[${i}]`, root, errors));
  }
  if (typeOf(value) === 'object') {
    for (const key of schema.required ?? []) {
      if (!Object.hasOwn(value, key)) errors.push(`${path}.${key}: falta (obligatorio)`);
    }
    const props = schema.properties ?? {};
    for (const [key, v] of Object.entries(value)) {
      // hasOwn: `constructor`, `toString` o `__proto__` no son propiedades declaradas del esquema.
      if (Object.hasOwn(props, key)) validateNode(props[key], v, `${path}.${key}`, root, errors);
      else if (Object.hasOwn(schema, 'additionalProperties') && schema.additionalProperties === false) errors.push(`${path}.${key}: campo no permitido`);
    }
  }
}

/** Devuelve la lista de errores (vacía si es válido). */
export function validateRelease(release, schema = JSON.parse(readFileSync(SCHEMA_PATH, 'utf8'))) {
  const errors = [];
  validateNode(schema, release, '$', schema, errors);
  if (errors.length > 0) return errors;

  // Reglas que el esquema no expresa.
  if (!parseSemver(release.version)) errors.push('$.version: no es semver vX.Y.Z');
  else if (!parseSemver(release.minFromVersion)) errors.push('$.minFromVersion: no es semver vX.Y.Z');
  else if (compareSemver(release.minFromVersion, release.version) > 0) errors.push('$.minFromVersion: no puede ser mayor que version');
  for (const [name, image] of Object.entries(release.images)) {
    if (image.repository !== `${release.registry}/taller-${name}`) {
      errors.push(`$.images.${name}.repository: debe ser ${release.registry}/taller-${name}`);
    }
  }
  if (Number.isNaN(Date.parse(`${release.date}T00:00:00Z`))) errors.push('$.date: fecha inexistente');
  return errors;
}

function main() {
  const file = process.argv[2];
  if (!file || process.argv.length !== 3) throw new Error('Uso: validate-release.mjs <release.json>');
  let release;
  try {
    release = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`No se puede leer ${file} como JSON: ${err.message}`);
  }
  const errors = validateRelease(release);
  if (errors.length > 0) {
    console.error(`release.json no válido:\n${errors.map((e) => `  - ${e}`).join('\n')}`);
    process.exit(1);
  }
  console.log(`release.json válido (${release.version})`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}
