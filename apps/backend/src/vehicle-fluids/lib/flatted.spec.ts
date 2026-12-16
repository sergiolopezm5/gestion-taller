import { FluidsSourceError } from './fluid-profile.types';
import {
  FLATTED_MAX_DEPTH,
  FLATTED_MAX_NODES,
  FLATTED_MAX_STRING,
  FLATTED_MAX_VISITS,
  reviveFlatted,
} from './flatted';
import { toFlatted } from '../testing/motul-html';

const bad = (nodes: unknown) => {
  try {
    reviveFlatted(nodes);
  } catch (e) {
    return e;
  }
  return undefined;
};

describe('reviveFlatted', () => {
  it('reconstruye un literal a mano con la forma real de Motul', () => {
    const real = [
      { category: '1', capacities: '2', default: true, order: 3 },
      { name: '3', code: '4' },
      ['5'],
      'Motor',
      'AFN',
      { value: '6', gap: null },
      '3,8 litro',
    ];
    expect(reviveFlatted(real)).toEqual({
      category: { name: 'Motor', code: 'AFN' },
      capacities: [{ value: '3,8 litro', gap: null }],
      default: true,
      order: 3,
    });
  });

  it('los strings de un nodo string se quedan como texto aunque parezcan índices', () => {
    expect(reviveFlatted([{ a: '1' }, '2'])).toEqual({ a: '2' });
  });

  it('un nodo compartido se reconstruye una vez (misma referencia)', () => {
    const out = reviveFlatted([{ a: '1', b: '1' }, { x: '2' }, 'v']) as any;
    expect(out.a).toBe(out.b);
  });

  it('tolera ciclos', () => {
    const out = reviveFlatted([{ self: '0', list: '1' }, ['0']]) as any;
    expect(out.self).toBe(out);
    expect(out.list[0]).toBe(out);
  });

  it('ida y vuelta con el codificador de los tests', () => {
    const value = {
      a: [1, 2.5, true, null, 'texto'],
      b: { c: 'texto', d: [] },
    };
    expect(reviveFlatted(toFlatted(value))).toEqual(value);
  });

  it.each([
    ['referencia fuera de rango', [{ a: '5' }]],
    ['referencia no numérica', [{ a: 'abc' }, 'x']],
    ['referencia negativa', [{ a: '-1' }, 'x']],
    ['referencia decimal', [{ a: '1.5' }, 'x']],
    ['referencia con ceros enormes', [{ a: '0000000000001' }, 'x']],
    ['referencia vacía', [{ a: '' }, 'x']],
    ['objeto anidado en línea', [{ a: { b: 1 } }]],
    ['array anidado en línea', [['1', [2]], 'x']],
    ['no es un array', { a: 1 }],
    ['array vacío', []],
    ['null', null],
  ])('%s -> BAD_RESPONSE', (_n, nodes) => {
    const error = bad(nodes);
    expect(error).toBeInstanceOf(FluidsSourceError);
    expect(error).toMatchObject({ kind: 'BAD_RESPONSE' });
  });

  it('más nodos que el tope -> BAD_RESPONSE', () => {
    const nodes = new Array(FLATTED_MAX_NODES + 1).fill('x');
    nodes[0] = { a: '1' };
    expect(bad(nodes)).toMatchObject({ kind: 'BAD_RESPONSE' });
    nodes.length = FLATTED_MAX_NODES;
    expect(reviveFlatted(nodes)).toEqual({ a: 'x' });
  });

  it('una cadena más profunda que el tope -> BAD_RESPONSE sin desbordar la pila', () => {
    const depth = FLATTED_MAX_DEPTH + 10;
    const nodes: unknown[] = [];
    for (let i = 0; i < depth; i++) nodes.push({ next: String(i + 1) });
    nodes.push('fin');
    expect(bad(nodes)).toMatchObject({ kind: 'BAD_RESPONSE' });
    const ok: unknown[] = [];
    for (let i = 0; i < 10; i++) ok.push({ next: String(i + 1) });
    ok.push('fin');
    expect(reviveFlatted(ok)).toBeDefined();
  });

  it('una cadena enorme (sin ciclo) no desborda la pila', () => {
    const nodes: unknown[] = [];
    for (let i = 0; i < 40_000; i++) nodes.push([String(i + 1)]);
    nodes.push('fin');
    expect(bad(nodes)).toMatchObject({ kind: 'BAD_RESPONSE' });
  });

  it('la clave __proto__ se ignora y no contamina el prototipo', () => {
    const nodes = JSON.parse(
      '[{"__proto__":"1","ok":"2"},{"polluted":"3"},"si","yes"]',
    ) as unknown[];
    const out = reviveFlatted(nodes) as Record<string, unknown>;
    expect(out.ok).toBe('si');
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(({} as any).polluted).toBeUndefined();
    expect(Object.keys(out)).toEqual(['ok']);
  });

  it('el presupuesto de visitas cuenta también las referencias a nodos ya reconstruidos', () => {
    const over = [new Array(FLATTED_MAX_VISITS + 10).fill('1'), 'x'];
    expect(bad(over)).toMatchObject({ kind: 'BAD_RESPONSE' });
    const fine = [new Array(1000).fill('1'), 'x'];
    expect((reviveFlatted(fine) as unknown[]).length).toBe(1000);
  });

  it('referencias compartidas en varios niveles no multiplican el coste sin tope', () => {
    // 3 niveles de 100 000 punteros: pocos nodos, 300 000 visitas.
    const level = (ref: string) => new Array(100_000).fill(ref);
    const nodes = [level('1'), level('2'), level('3'), 'x'];
    expect(bad(nodes)).toMatchObject({ kind: 'BAD_RESPONSE' });
  });

  it('un nodo de texto más largo que el tope se trunca sin fallar', () => {
    const out = reviveFlatted([
      { long: '1', ok: '2' },
      'a'.repeat(FLATTED_MAX_STRING + 1000),
      'corto',
    ]) as { long: string; ok: string };
    expect(out.long).toHaveLength(FLATTED_MAX_STRING);
    expect(out.ok).toBe('corto');
  });

  it('un nodo de texto justo en el tope se conserva entero', () => {
    const text = 'b'.repeat(FLATTED_MAX_STRING);
    expect(reviveFlatted([{ t: '1' }, text])).toEqual({ t: text });
  });
});
