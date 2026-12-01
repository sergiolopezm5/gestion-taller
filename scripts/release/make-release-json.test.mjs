import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildRelease, serialize } from './make-release-json.mjs';
import { validateRelease } from './validate-release.mjs';

const D = (c) => `sha256:${c.repeat(64)}`;
const dir = mkdtempSync(join(tmpdir(), 'release-test-'));
const write = (name, content) => {
  const file = join(dir, name);
  writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  return file;
};
const changelogFile = write('CHANGELOG.md', '# x\n\n## v1.2.0 · 2026-03-04\n\n### Novedades\n- 2026-03-04 · T-0001 · F-X · Algo · nuevo.\n\n### Interno\n- 2026-03-04 · T-0002 · — · Oculto.\n');
const metaFile = write('meta.json', { contractVersion: 1, minFromVersion: 'v1.0.0' });
const keyringFile = write('keyring.json', {
  version: 1,
  keys: [
    { kid: 'k-b', status: 'revoked' },
    { kid: 'k-act', status: 'active' },
    { kid: 'k-a', status: 'revoked' },
  ],
});
const base = {
  version: 'v1.2.0',
  registry: 'ghcr.io/acme',
  digests: { backend: D('a'), frontend: D('b'), migrate: D('c') },
  metaFile,
  keyringFile,
  changelogFile,
};

test('genera un release válido con claves revocadas ordenadas y sin Interno', () => {
  const r = buildRelease(base);
  assert.deepEqual(validateRelease(r), []);
  assert.deepEqual(r.revokedKeys, ['k-a', 'k-b']);
  assert.deepEqual(r.notes.novedades, ['Algo · nuevo.']);
  assert.equal(r.date, '2026-03-04');
  assert.equal(r.images.backend.repository, 'ghcr.io/acme/taller-backend');
  assert.equal(r.images.updater, undefined);
});

test('la salida es canónica: estable, con salto final y reproducible', () => {
  const a = serialize(buildRelease(base));
  assert.equal(a, serialize(buildRelease(base)));
  assert.ok(a.endsWith('}\n') && !a.endsWith('\n\n'));
  assert.deepEqual(Object.keys(JSON.parse(a)).slice(0, 3), ['schemaVersion', 'version', 'date']);
});

test('updater opcional', () => {
  const r = buildRelease({ ...base, digests: { ...base.digests, updater: D('d') } });
  assert.equal(r.images.updater.repository, 'ghcr.io/acme/taller-updater');
});

test('rechaza versión no semver, minFromVersion mayor y digests mal formados', () => {
  assert.throws(() => buildRelease({ ...base, version: 'v1.2' }), /Versión no válida/);
  assert.throws(() => buildRelease({ ...base, metaFile: write('m2.json', { contractVersion: 1, minFromVersion: 'v1.3.0' }) }), /minFromVersion/);
  assert.throws(() => buildRelease({ ...base, metaFile: write('m3.json', { contractVersion: 1, minFromVersion: '1.0' }) }), /minFromVersion/);
  assert.throws(() => buildRelease({ ...base, digests: { ...base.digests, backend: 'sha256:xyz' } }), /digest/);
  assert.throws(() => buildRelease({ ...base, digests: { ...base.digests, migrate: undefined } }), /Falta el digest de migrate/);
});

test('rechaza un registro con mayúsculas o sin ghcr.io', () => {
  assert.throws(() => buildRelease({ ...base, registry: 'ghcr.io/Acme' }), /registry/);
  assert.throws(() => buildRelease({ ...base, registry: 'docker.io/acme' }), /registry/);
});

test('el esquema rechaza campos extra y faltantes', () => {
  const r = buildRelease(base);
  assert.ok(validateRelease({ ...r, extra: 1 }).some((e) => e.includes('$.extra')));
  assert.ok(validateRelease({ ...r, images: { ...r.images, otra: r.images.backend } }).some((e) => e.includes('images.otra')));
  const { notes, ...sinNotas } = r;
  assert.ok(validateRelease(sinNotas).some((e) => e.includes('$.notes')));
  assert.ok(validateRelease({ ...r, schemaVersion: 2 }).length > 0);
  assert.ok(validateRelease({ ...r, images: { ...r.images, backend: { repository: 'ghcr.io/otro/taller-backend', digest: D('a') } } }).some((e) => e.includes('repository')));
  assert.ok(validateRelease({ ...r, revokedKeys: ['a', 'a'] }).length > 0);
});

test('falla si la sección del CHANGELOG no existe', () => {
  assert.throws(() => buildRelease({ ...base, version: 'v9.9.9' }), /no tiene la sección/);
});

test('el ejemplo versionado es válido y canónico', () => {
  const file = new URL('../../contracts/platform/release/release.example.json', import.meta.url);
  const text = readFileSync(file, 'utf8');
  const parsed = JSON.parse(text);
  assert.deepEqual(validateRelease(parsed), []);
  assert.equal(text, serialize(parsed));
});
