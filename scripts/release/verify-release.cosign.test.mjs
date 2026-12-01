// Casos de verify-release.sh que necesitan una firma hecha con el propio cosign (formato real de CI).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const releaseDir = join(root, 'contracts/platform/release');
const script = join(root, 'scripts/release/verify-release.sh');
const testKey = join(releaseDir, 'test-keys/cosign-test.key');
const testPub = join(releaseDir, 'test-keys/cosign-test.pub');
const tmp = mkdtempSync(join(tmpdir(), 'verify-cosign-'));
const hasCosign = spawnSync('cosign', ['version']).status === 0;
const skip = hasCosign ? false : 'cosign no instalado';

const run = (...args) => spawnSync('bash', [script, ...args], { encoding: 'utf8' });
const sign = (file, key = testKey) => {
  const out = join(tmp, `${Math.random().toString(36).slice(2)}.sig`);
  const r = spawnSync('cosign', ['sign-blob', '--yes', '--key', key, '--tlog-upload=false', '--use-signing-config=false', '--new-bundle-format=false', '--output-signature', out, file], {
    encoding: 'utf8',
    env: { ...process.env, COSIGN_PASSWORD: '' },
  });
  assert.equal(r.status, 0, r.stderr);
  return out;
};
const example = () => JSON.parse(readFileSync(join(releaseDir, 'release.example.json'), 'utf8'));
const write = (obj) => {
  const f = join(tmp, `${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(f, `${JSON.stringify(obj, null, 2)}\n`);
  return f;
};

test('una firma hecha por cosign sign-blob verifica (formato real de CI)', { skip }, () => {
  const f = write(example());
  const r = run(f, sign(f), testPub, '--allow-test-key');
  assert.equal(r.status, 0, r.stderr);
});

test('firma valida pero esquema invalido: rechaza con mensaje de esquema', { skip }, () => {
  const bad = example();
  bad.extra = 'no permitido';
  const f = write(bad);
  const r = run(f, sign(f), testPub, '--allow-test-key');
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /esquema/);
});

test('firma valida pero digest mal formado o repository fuera del registry: rechaza', { skip }, () => {
  for (const mutar of [
    (r) => { r.images.backend.digest = 'sha256:zz'; },
    (r) => { r.images.backend.repository = 'ghcr.io/otro/taller-backend'; },
  ]) {
    const bad = example();
    mutar(bad);
    const f = write(bad);
    assert.notEqual(run(f, sign(f), testPub, '--allow-test-key').status, 0);
  }
});

test('firma vacia o solo espacios: rechaza', () => {
  const f = write(example());
  for (const contenido of ['', '\n', '   \n']) {
    const s = join(tmp, 'empty.sig');
    writeFileSync(s, contenido);
    assert.notEqual(run(f, s, testPub, '--allow-test-key').status, 0, `contenido ${JSON.stringify(contenido)}`);
  }
});

test('firma de otro fichero (cambia una nota): rechaza', { skip }, () => {
  const a = write(example());
  const sigA = sign(a);
  const b = example();
  b.notes.novedades = ['Texto distinto'];
  assert.notEqual(run(write(b), sigA, testPub, '--allow-test-key').status, 0);
});

test('firma de otra clave de cosign: rechaza aunque se pase la clave de pruebas', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'other-key-'));
  const gen = spawnSync('cosign', ['generate-key-pair'], { cwd: dir, encoding: 'utf8', env: { ...process.env, COSIGN_PASSWORD: '' } });
  assert.equal(gen.status, 0, gen.stderr);
  const f = write(example());
  const r = run(f, sign(f, join(dir, 'cosign.key')), testPub, '--allow-test-key');
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /firma NO corresponde/);
  // y con la clave correcta de esa firma pero sin flag no hay problema (no es la de pruebas)
  const ok = run(f, sign(f, join(dir, 'cosign.key')), join(dir, 'cosign.pub'));
  assert.equal(ok.status, 0, ok.stderr);
});

test('una clave publica que no es PEM: rechaza', () => {
  const f = write(example());
  const pub = join(tmp, 'junk.pub');
  writeFileSync(pub, 'no es una clave');
  assert.notEqual(run(f, join(releaseDir, 'release.example.json.sig'), pub).status, 0);
});
