import { canonicalJson, desiredStateHash } from './canonical';

describe('canonicalJson', () => {
  it('ordena las claves a cualquier profundidad y omite undefined', () => {
    expect(
      canonicalJson({ b: 1, a: { d: [3, { y: 1, x: 2 }], c: undefined } }),
    ).toBe('{"a":{"d":[3,{"x":2,"y":1}]},"b":1}');
  });
  it('no depende del orden de inserción', () => {
    expect(canonicalJson({ a: 1, b: 2 })).toBe(canonicalJson({ b: 2, a: 1 }));
  });
  it('conserva null y respeta el orden de los arrays', () => {
    expect(canonicalJson({ a: null, l: [2, 1] })).toBe('{"a":null,"l":[2,1]}');
  });
});

describe('desiredStateHash', () => {
  const base = {
    iss: 'platform',
    mode: 'saas',
    tenants: [{ ref: 'a', status: 'ACTIVE' }],
  };

  it('ignora nonce, seq, iat y exp', () => {
    const a = desiredStateHash({ ...base, nonce: 'x', seq: 1, iat: 1, exp: 2 });
    const b = desiredStateHash({ ...base, nonce: 'y', seq: 9, iat: 5, exp: 6 });
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it('cambia con cualquier cambio de contenido', () => {
    const a = desiredStateHash(base);
    expect(desiredStateHash({ ...base, mode: 'dedicated' })).not.toBe(a);
    expect(
      desiredStateHash({
        ...base,
        tenants: [{ ref: 'a', status: 'SUSPENDED' }],
      }),
    ).not.toBe(a);
    expect(desiredStateHash({ ...base, suspended: true })).not.toBe(a);
  });
});
