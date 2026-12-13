#!/usr/bin/env node
// Extrae de CHANGELOG.md las notas de una versión, sin la sección Interno y sin el prefijo
// `AAAA-MM-DD · T-NNNN[x]|— · F-XXX|— · ` (con sufijo de subtarea, p. ej. T-0027b).
//
// Uso: node scripts/release/changelog-notes.mjs --version vX.Y.Z [--file CHANGELOG.md] [--json]
//   por defecto imprime markdown (para `gh release create --notes-file`); con --json, las cuatro listas.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs, parseSemver } from './lib.mjs';

const SECTIONS = {
  Novedades: 'novedades',
  Mejoras: 'mejoras',
  Correcciones: 'correcciones',
  Seguridad: 'seguridad',
};
const TITLES = Object.fromEntries(Object.entries(SECTIONS).map(([title, key]) => [key, title]));
const ENTRY_PREFIX = /^(\d{4}-\d{2}-\d{2}) · (?:T-\d{4}[a-z]?|—) · (?:F-[A-Z0-9-]+|—) · /;
// Controles C0/C1 y marcas bidireccionales (evitan texto que se lea distinto de lo que es).
// eslint-disable-next-line no-control-regex
const UNSAFE_CHARS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f؜‎‏‪-‮⁦-⁩]/g;

/**
 * @returns {{ date: string|null, notes: {novedades: string[], mejoras: string[], correcciones: string[], seguridad: string[]} }}
 */
export function extractNotes(markdown, version) {
  if (!parseSemver(version)) throw new Error(`Versión no válida: ${version} (se espera vX.Y.Z)`);
  const lines = markdown.split(/\r?\n/);
  const headerRe = /^## (\S.*?)\s*$/;
  const start = lines.findIndex((l) => {
    const m = headerRe.exec(l);
    return m && (m[1] === version || m[1].startsWith(`${version} · `));
  });
  if (start === -1) throw new Error(`CHANGELOG.md no tiene la sección "## ${version}"`);

  const dateMatch = /^## \S+ · (\d{4}-\d{2}-\d{2})\s*$/.exec(lines[start]);
  const notes = { novedades: [], mejoras: [], correcciones: [], seguridad: [] };
  let current = null; // null = fuera de sección, 'interno' = descartar

  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^## /.test(line)) break;
    const h3 = /^### (.+?)\s*$/.exec(line);
    if (h3) {
      if (h3[1] === 'Interno') current = 'interno';
      else if (SECTIONS[h3[1]]) current = SECTIONS[h3[1]];
      else throw new Error(`Sección desconocida "### ${h3[1]}" en ${version}`);
      continue;
    }
    const entry = /^- (.+)$/.exec(line);
    if (!entry || !current || current === 'interno') continue;
    const text = entry[1]
      .replace(ENTRY_PREFIX, '')
      .replace(UNSAFE_CHARS, '')
      .trim();
    if (text) notes[current].push(text);
  }

  if (Object.values(notes).every((list) => list.length === 0)) {
    throw new Error(`La sección ${version} no tiene notas públicas (solo Interno o vacía)`);
  }
  return { date: dateMatch ? dateMatch[1] : null, notes };
}

/** Markdown de las notas: una sección `###` por lista no vacía. */
export function notesToMarkdown(notes) {
  return (
    Object.keys(TITLES)
      .filter((key) => notes[key].length > 0)
      .map((key) => `### ${TITLES[key]}\n${notes[key].map((t) => `- ${t}`).join('\n')}`)
      .join('\n\n') + '\n'
  );
}

function main() {
  const args = parseArgs(process.argv.slice(2), { flags: ['json'] });
  if (!args.version) throw new Error('Uso: changelog-notes.mjs --version vX.Y.Z [--file CHANGELOG.md] [--json]');
  const { notes } = extractNotes(readFileSync(args.file ?? 'CHANGELOG.md', 'utf8'), args.version);
  process.stdout.write(args.json ? `${JSON.stringify(notes, null, 2)}\n` : notesToMarkdown(notes));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}
