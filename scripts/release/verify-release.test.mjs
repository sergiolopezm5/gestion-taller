import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, copyFileSync, cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const releaseDir = join(root, 'contracts/platform/release');
const script = join(root, 'scripts/release/verify-release.sh');
const json = join(releaseDir, 'release.example.json');
const sig = join(releaseDir, 'release.example.json.sig');
const testPub = join(releaseDir, 'test-keys/cosign-test.pub');
const tmp = mkdtempSync(join(tmpdir(), 'verify-release-'));

const run = (...args) => spawnSync('bash', [script, ...args], { encoding: 'utf8' });

test('acepta el ejemplo firmado con la clave de pruebas solo con --allow-test-key', () => {
  const ok = run(json, sig, testPub, '--allow-test-key');
  assert.equal(ok.status, 0, ok.stderr);
  const sinFlag = run(json, sig, testPub);
  assert.notEqual(sinFlag.status, 0);
  assert.match(sinFlag.stderr, /PRUEBAS/);
});

test('rechaza un release.json alterado (un byte)', () => {
  const tampered = join(tmp, 'release.json');
  writeFileSync(tampered, readFileSync(json, 'utf8').replace('"v0.4.0"', '"v0.4.1"'));
  const r = run(tampered, sig, testPub, '--allow-test-key');
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /firma NO corresponde/);
});

test('rechaza una firma que no es base64 o ficheros que no existen', () => {
  const badSig = join(tmp, 'bad.sig');
  writeFileSync(badSig, 'esto no es una firma');
  assert.notEqual(run(json, badSig, testPub, '--allow-test-key').status, 0);
  assert.notEqual(run(json, join(tmp, 'no-existe.sig'), testPub, '--allow-test-key').status, 0);
  assert.notEqual(run(json, sig).status, 0);
});

test('rechaza otra clave pública (firma ajena)', () => {
  const other = join(tmp, 'other.pub');
  const gen = spawnSync('sh', ['-c', `openssl ecparam -name prime256v1 -genkey -noout | openssl ec -pubout -out '${other}' 2>/dev/null`]);
  assert.equal(gen.status, 0);
  copyFileSync(json, join(tmp, 'x.json'));
  const r = run(json, sig, other);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /firma NO corresponde/);
});

// --- P2-3: la clave de pruebas no se cuela ni sin test-keys/ ni con otra codificación ---
const sh = (cmd) => spawnSync('sh', ['-c', cmd], { encoding: 'utf8' });

test('con parámetros EC explícitos la misma clave de pruebas se rechaza (no por huella: por forma)', () => {
  const explicit = join(tmp, 'explicit.pub');
  const gen = sh(`openssl ec -pubin -in '${testPub}' -param_enc explicit -pubout -out '${explicit}' 2>/dev/null`);
  if (gen.status !== 0) return; // este openssl no sabe escribir parámetros explícitos
  // Con --allow-test-key también: una clave no canónica nunca vale.
  for (const flags of [[], ['--allow-test-key']]) {
    const r = run(json, sig, explicit, ...flags);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /P-256|huella/);
  }
});

test('el script copiado sin test-keys/ sigue rechazando la clave de pruebas', () => {
  const lone = join(tmp, 'lone');
  mkdirSync(lone, { recursive: true });
  const copy = join(lone, 'verify-release.sh');
  cpSync(script, copy);
  cpSync(join(root, 'scripts/release/validate-release.mjs'), join(lone, 'validate-release.mjs'));
  const r = spawnSync('bash', [copy, json, sig, testPub], { encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /PRUEBAS/);
});

test('rechaza una clave vacía, basura o que no es P-256', () => {
  const empty = join(tmp, 'empty.pub');
  writeFileSync(empty, '');
  const garbage = join(tmp, 'garbage.pub');
  writeFileSync(garbage, 'no es una clave');
  const p384 = join(tmp, 'p384.pub');
  assert.equal(sh(`openssl ecparam -name secp384r1 -genkey -noout | openssl ec -pubout -out '${p384}' 2>/dev/null`).status, 0);
  for (const key of [empty, garbage, p384]) {
    for (const flags of [[], ['--allow-test-key']]) {
      const r = run(json, sig, key, ...flags);
      assert.notEqual(r.status, 0, key);
      assert.match(r.stderr, /P-256|huella/);
    }
  }
});
