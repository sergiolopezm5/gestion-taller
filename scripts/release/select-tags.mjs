#!/usr/bin/env node
// Tags de partida para la prueba de migraciones de una versión.
//   n2:       último patch de la minor (versión.minor - 2) de la misma major; si no existe, el tag más antiguo.
//   previous: el tag anterior a la versión.
// Uso: node scripts/release/select-tags.mjs --version vX.Y.Z [--print n2|previous] [--tags "v0.1.0 v0.2.0"]
//   sin --tags lee `git tag --list 'v*'`. Sin --print imprime JSON. Sale con 1 si no hay tags anteriores.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { compareSemver, parseArgs, parseSemver, sortTags } from './lib.mjs';

export function selectTags(version, allTags) {
  const v = parseSemver(version);
  if (!v) throw new Error(`Versión no válida: ${version} (se espera vX.Y.Z)`);
  const older = sortTags(allTags).filter((t) => compareSemver(t, version) < 0);
  if (older.length === 0) return { n2: null, previous: null };
  const previous = older[older.length - 1];
  const sameMinor = older.filter((t) => {
    const p = parseSemver(t);
    return p[0] === v[0] && p[1] === v[1] - 2;
  });
  const n2 = sameMinor.length > 0 ? sameMinor[sameMinor.length - 1] : older[0];
  return { n2, previous };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.version) throw new Error('Uso: select-tags.mjs --version vX.Y.Z [--print n2|previous] [--tags "..."]');
  const tags = args.tags !== undefined ? args.tags.split(/\s+/).filter(Boolean) : execFileSync('git', ['tag', '--list', 'v*'], { encoding: 'utf8' }).split('\n').filter(Boolean);
  const result = selectTags(args.version, tags);
  if (!result.n2) throw new Error(`No hay tags anteriores a ${args.version}`);
  if (args.print) {
    if (!['n2', 'previous'].includes(args.print)) throw new Error('--print admite n2 o previous');
    console.log(result[args.print]);
  } else {
    console.log(JSON.stringify(result));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}
