import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extractNotes, notesToMarkdown } from './changelog-notes.mjs';

const doc = (body) => `# Novedades\n\n## Sin publicar\n\n### Interno\n- 2026-01-01 · T-0001 · F-X · pendiente\n\n${body}`;

test('extrae por sección, quita el prefijo y excluye Interno', () => {
  const md = doc(`## v1.2.3 · 2026-02-03

### Novedades
- 2026-02-03 · T-0010 · F-PLAN · Planificación nueva.

### Correcciones
- 2026-02-02 · — · F-AUTH · Se arregla el acceso.

### Interno
- 2026-02-02 · T-0011 · F-DOCS · Refactor interno.

## v1.2.2 · 2026-01-01

### Mejoras
- 2026-01-01 · — · — · Otra cosa.
`);
  const { date, notes } = extractNotes(md, 'v1.2.3');
  assert.equal(date, '2026-02-03');
  assert.deepEqual(notes, {
    novedades: ['Planificación nueva.'],
    mejoras: [],
    correcciones: ['Se arregla el acceso.'],
    seguridad: [],
  });
});

test('falla si la sección no existe (y no confunde v1.2.3 con v1.2.30)', () => {
  const md = doc('## v1.2.30 · 2026-02-03\n\n### Novedades\n- 2026-02-03 · — · — · Algo.\n');
  assert.throws(() => extractNotes(md, 'v1.2.3'), /no tiene la sección/);
});

test('falla si solo hay Interno', () => {
  const md = doc('## v1.0.0 · 2026-02-03\n\n### Interno\n- 2026-02-03 · T-0001 · — · Solo interno.\n');
  assert.throws(() => extractNotes(md, 'v1.0.0'), /no tiene notas públicas/);
});

test('falla si la sección está vacía', () => {
  const md = doc('## v1.0.0 · 2026-02-03\n\n## v0.9.0 · 2026-01-01\n\n### Mejoras\n- 2026-01-01 · — · — · x\n');
  assert.throws(() => extractNotes(md, 'v1.0.0'), /no tiene notas públicas/);
});

test('falla con una versión que no es semver o una sección desconocida', () => {
  assert.throws(() => extractNotes('', '1.0'), /Versión no válida/);
  const md = doc('## v1.0.0 · 2026-02-03\n\n### Rarezas\n- 2026-02-03 · — · — · x\n');
  assert.throws(() => extractNotes(md, 'v1.0.0'), /Sección desconocida/);
});

test('conserva los "·" del texto y solo quita el prefijo', () => {
  const md = doc('## v1.0.0 · 2026-02-03\n\n### Mejoras\n- 2026-02-03 · T-0010 · F-PLAN · Vista Hoy · Semana · Mes.\n');
  assert.deepEqual(extractNotes(md, 'v1.0.0').notes.mejoras, ['Vista Hoy · Semana · Mes.']);
});

test('prefijos con raya larga en tarea y feature', () => {
  const md = doc('## v1.0.0 · 2026-02-03\n\n### Mejoras\n- 2026-02-03 · — · — · Sin tarea ni feature.\n- 2026-02-03 · — · F-TV · Sin tarea.\n- 2026-02-03 · T-0123 · — · Sin feature.\n');
  assert.deepEqual(extractNotes(md, 'v1.0.0').notes.mejoras, ['Sin tarea ni feature.', 'Sin tarea.', 'Sin feature.']);
});

test('ids de subtarea con sufijo de letra (T-0027b) también pierden el prefijo', () => {
  // En v0.5.0 la entrada `T-0027b` salía con el prefijo en las notas y hubo que reescribirla a mano.
  const md = doc('## v1.0.0 · 2026-02-03\n\n### Mejoras\n- 2026-02-03 · T-0027b · F-SAAS · Con subtarea.\n- 2026-02-03 · T-0008a · — · Otra subtarea.\n');
  assert.deepEqual(extractNotes(md, 'v1.0.0').notes.mejoras, ['Con subtarea.', 'Otra subtarea.']);
});

test('una línea sin prefijo se conserva tal cual', () => {
  const md = doc('## v1.0.0 · 2026-02-03\n\n### Mejoras\n- Texto libre.\n');
  assert.deepEqual(extractNotes(md, 'v1.0.0').notes.mejoras, ['Texto libre.']);
});

test('caracteres raros: comillas, HTML y emojis se conservan; controles y bidi se eliminan', () => {
  const md = doc(
    '## v1.0.0 · 2026-02-03\r\n\r\n### Seguridad\r\n' +
      '- 2026-02-03 · — · — · Dice "hola" y \'adiós\' <script>alert(1)</script> 🚗✅\r\n' +
      '- 2026-02-03 · — · — · a‮b⁦c‏d\u0007e\r\n',
  );
  const { seguridad } = extractNotes(md, 'v1.0.0').notes;
  assert.equal(seguridad[0], 'Dice "hola" y \'adiós\' <script>alert(1)</script> 🚗✅');
  assert.equal(seguridad[1], 'abcde');
});

test('markdown: una sección por lista no vacía y salto final', () => {
  const md = notesToMarkdown({ novedades: ['A'], mejoras: [], correcciones: ['B', 'C'], seguridad: [] });
  assert.equal(md, '### Novedades\n- A\n\n### Correcciones\n- B\n- C\n');
});

test('CHANGELOG.md real: v0.3.2 solo trae la corrección pública', () => {
  const real = readFileSync(new URL('../../CHANGELOG.md', import.meta.url), 'utf8');
  const { date, notes } = extractNotes(real, 'v0.3.2');
  assert.equal(date, '2026-11-25');
  assert.equal(notes.correcciones.length, 1);
  assert.ok(notes.correcciones[0].startsWith('La búsqueda automática de matrícula'));
  assert.equal(notes.novedades.length + notes.mejoras.length + notes.seguridad.length, 0);
});
