import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateRelease } from './validate-release.mjs';

const root = new URL('../../', import.meta.url).pathname;
const example = () => JSON.parse(readFileSync(join(root, 'contracts/platform/release/release.example.json'), 'utf8'));
const updater = { repository: 'ghcr.io/example-owner/taller-updater', digest: `sha256:${'d'.repeat(64)}` };

test('el ejemplo valida y uno con updater tambien', () => {
  assert.deepEqual(validateRelease(example()), []);
  const r = example();
  r.images.updater = updater;
  assert.deepEqual(validateRelease(r), []);
});

const invalidos = {
  'campo extra en la raiz': (r) => { r.extra = 1; },
  'campo extra en una imagen': (r) => { r.images.backend.tag = 'latest'; },
  'campo extra en notes': (r) => { r.notes.otro = []; },
  'digest sin prefijo sha256': (r) => { r.images.backend.digest = 'a'.repeat(64); },
  'digest corto': (r) => { r.images.backend.digest = `sha256:${'a'.repeat(63)}`; },
  'digest con mayusculas': (r) => { r.images.backend.digest = `sha256:${'A'.repeat(64)}`; },
  'digest con no hex': (r) => { r.images.backend.digest = `sha256:${'g'.repeat(64)}`; },
  'repository fuera del registry': (r) => { r.images.backend.repository = 'ghcr.io/otro-owner/taller-backend'; },
  'repository de otro nombre de imagen': (r) => { r.images.backend.repository = 'ghcr.io/example-owner/taller-frontend'; },
  'repository en otro registro': (r) => { r.images.frontend.repository = 'docker.io/example-owner/taller-frontend'; },
  'registry sin ghcr.io': (r) => { r.registry = 'docker.io/example-owner'; },
  'falta migrate': (r) => { delete r.images.migrate; },
  'schemaVersion 2': (r) => { r.schemaVersion = 2; },
  'version sin v': (r) => { r.version = '0.4.0'; },
  'fecha mal formada': (r) => { r.date = '01/12/2026'; },
  'minFromVersion mayor que version': (r) => { r.minFromVersion = 'v0.5.0'; },
  'revokedKeys repetidas': (r) => { r.revokedKeys = ['a', 'a']; },
  'nota que no es texto': (r) => { r.notes.novedades = [1]; },
  'nota vacia': (r) => { r.notes.mejoras = ['']; },
  'updater con repository ajeno': (r) => { r.images.updater = { ...updater, repository: 'ghcr.io/otro/taller-updater' }; },
};

for (const [nombre, mutar] of Object.entries(invalidos)) {
  test(`rechaza: ${nombre}`, () => {
    const r = example();
    mutar(r);
    assert.notEqual(validateRelease(r).length, 0);
  });
}

for (const key of ['constructor', 'toString', 'hasOwnProperty', '__proto__']) {
  test(`rechaza el campo heredado ${key} (en la raiz y en una imagen)`, () => {
    const raiz = JSON.parse(JSON.stringify(example()).replace(/^\{/, `{"${key}":1,`));
    assert.notEqual(validateRelease(raiz).length, 0);
    const imagen = JSON.parse(JSON.stringify(example()).replace('"backend":{', `"backend":{"${key}":1,`));
    assert.notEqual(validateRelease(imagen).length, 0);
  });
}

test('un esquema con required heredado no se da por cumplido', () => {
  const schema = { type: 'object', required: ['constructor'], properties: {}, additionalProperties: false };
  assert.notEqual(validateRelease({}, schema).length, 0);
});

test('el CLI sale con codigo distinto de 0 con un JSON invalido o no JSON', () => {
  const dir = mkdtempSync(join(tmpdir(), 'validate-release-'));
  const bad = join(dir, 'bad.json');
  const r = example();
  r.extra = true;
  writeFileSync(bad, JSON.stringify(r));
  const cli = (f) => spawnSync('node', [join(root, 'scripts/release/validate-release.mjs'), f], { encoding: 'utf8' });
  assert.notEqual(cli(bad).status, 0);
  writeFileSync(bad, '{no es json');
  assert.notEqual(cli(bad).status, 0);
  assert.notEqual(cli(join(dir, 'no-existe.json')).status, 0);
});
