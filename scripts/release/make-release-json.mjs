#!/usr/bin/env node
// Genera release.json (salida canónica: claves en orden fijo, 2 espacios, "\n" final).
// La firma va sobre los bytes exactos de este fichero: no lo reformatees después de firmar.
//
// Uso: node scripts/release/make-release-json.mjs --version vX.Y.Z --registry ghcr.io/<owner> \
//        --backend-digest sha256:… --frontend-digest sha256:… --migrate-digest sha256:… [--updater-digest sha256:…] \
//        [--output release.json] [--meta scripts/release/release-meta.json] [--keyring contracts/platform/keyring.json] \
//        [--changelog CHANGELOG.md] [--date AAAA-MM-DD]
// Cada argumento tiene su variable de entorno: RELEASE_VERSION, RELEASE_REGISTRY, RELEASE_BACKEND_DIGEST,
// RELEASE_FRONTEND_DIGEST, RELEASE_MIGRATE_DIGEST, RELEASE_UPDATER_DIGEST (los argumentos mandan).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extractNotes } from './changelog-notes.mjs';
import { parseArgs } from './lib.mjs';
import { validateRelease } from './validate-release.mjs';

const IMAGES = ['backend', 'frontend', 'migrate', 'updater'];

function readJson(file, what) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`No se puede leer ${what} (${file}): ${err.message}`);
  }
}

/** Construye el objeto release (ya validado). `opts` lleva rutas y valores; no toca el disco salvo para leer. */
export function buildRelease(opts) {
  const { version, registry, digests, metaFile, keyringFile, changelogFile } = opts;
  if (!version) throw new Error('Falta la versión (--version o RELEASE_VERSION)');
  if (!registry) throw new Error('Falta el registro (--registry o RELEASE_REGISTRY)');
  for (const name of ['backend', 'frontend', 'migrate']) {
    if (!digests[name]) throw new Error(`Falta el digest de ${name} (--${name}-digest o RELEASE_${name.toUpperCase()}_DIGEST)`);
  }

  const meta = readJson(metaFile, 'release-meta.json');
  const keyring = readJson(keyringFile, 'el llavero');
  const { date: changelogDate, notes } = extractNotes(readFileSync(changelogFile, 'utf8'), version);
  const date = opts.date ?? changelogDate;
  if (!date) throw new Error(`La sección ${version} del CHANGELOG no tiene fecha: pásala con --date`);

  const images = {};
  for (const name of IMAGES) {
    if (digests[name]) images[name] = { repository: `${registry}/taller-${name}`, digest: digests[name] };
  }
  const revokedKeys = (keyring.keys ?? [])
    .filter((k) => k.status === 'revoked')
    .map((k) => k.kid)
    .sort();

  const release = {
    schemaVersion: 1,
    version,
    date,
    registry,
    images,
    contractVersion: meta.contractVersion,
    minFromVersion: meta.minFromVersion,
    revokedKeys,
    notes: {
      novedades: notes.novedades,
      mejoras: notes.mejoras,
      correcciones: notes.correcciones,
      seguridad: notes.seguridad,
    },
  };
  const errors = validateRelease(release);
  if (errors.length > 0) throw new Error(`release.json no válido:\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  return release;
}

export function serialize(release) {
  return `${JSON.stringify(release, null, 2)}\n`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const env = process.env;
  const release = buildRelease({
    version: args.version ?? env.RELEASE_VERSION,
    registry: args.registry ?? env.RELEASE_REGISTRY,
    digests: {
      backend: args['backend-digest'] ?? env.RELEASE_BACKEND_DIGEST,
      frontend: args['frontend-digest'] ?? env.RELEASE_FRONTEND_DIGEST,
      migrate: args['migrate-digest'] ?? env.RELEASE_MIGRATE_DIGEST,
      updater: args['updater-digest'] ?? env.RELEASE_UPDATER_DIGEST,
    },
    metaFile: args.meta ?? new URL('./release-meta.json', import.meta.url),
    keyringFile: args.keyring ?? new URL('../../contracts/platform/keyring.json', import.meta.url),
    changelogFile: args.changelog ?? new URL('../../CHANGELOG.md', import.meta.url),
    date: args.date,
  });
  if (args.output) writeFileSync(args.output, serialize(release));
  else process.stdout.write(serialize(release));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}
