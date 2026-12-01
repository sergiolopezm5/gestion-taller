import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectTags } from './select-tags.mjs';

const TAGS = ['v0.1.0', 'v0.2.0', 'v0.3.0', 'v0.3.1', 'v0.3.2', 'v0.10.0', 'basura', 'v1.0'];

test('v0.4.0 -> N-2 = v0.2.0 y anterior = v0.3.2', () => {
  assert.deepEqual(selectTags('v0.4.0', TAGS.slice(0, 5)), { n2: 'v0.2.0', previous: 'v0.3.2' });
});

test('N-2 es el último patch de la minor y el orden es semver (no alfabético)', () => {
  const tags = ['v0.2.0', 'v0.2.1', 'v0.2.10', 'v0.2.9', 'v0.3.0', 'v0.10.0'];
  assert.deepEqual(selectTags('v0.4.0', tags), { n2: 'v0.2.10', previous: 'v0.3.0' });
});

test('si no existe la minor N-2, usa el tag más antiguo', () => {
  assert.deepEqual(selectTags('v0.3.0', ['v0.2.0', 'v0.2.1']), { n2: 'v0.2.0', previous: 'v0.2.1' });
  assert.deepEqual(selectTags('v0.1.1', ['v0.1.0']), { n2: 'v0.1.0', previous: 'v0.1.0' });
});

test('ignora la propia versión, las posteriores y lo que no es vX.Y.Z', () => {
  assert.deepEqual(selectTags('v0.3.2', TAGS), { n2: 'v0.1.0', previous: 'v0.3.1' });
});

test('sin tags anteriores devuelve null y una versión no válida lanza', () => {
  assert.deepEqual(selectTags('v0.1.0', ['v0.1.0']), { n2: null, previous: null });
  assert.throws(() => selectTags('0.4', []), /Versión no válida/);
});
