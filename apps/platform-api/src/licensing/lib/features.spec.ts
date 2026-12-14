import { FEATURES as CONTRACT_FEATURES } from '../../contract/dto/enums';
import { readJson } from '../../../test/support/schemas';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  effectiveFeatures,
  FEATURES,
  toSignedFeatures,
  validateOverrides,
} from './features';

describe('catálogo único de features', () => {
  it('es la misma constante que usa el contrato', () => {
    expect(FEATURES).toBe(CONTRACT_FEATURES);
  });

  it('coincide con las claves de features del esquema JSON del estado deseado', () => {
    const schema = readJson('schemas', 'desired-state.schema.json');
    const top = schema.properties.license.properties.features;
    const perTenant =
      schema.properties.tenants.items.properties.license.properties.features;
    for (const features of [top, perTenant]) {
      expect(Object.keys(features.properties).sort()).toEqual(
        [...FEATURES].sort(),
      );
      expect([...features.required].sort()).toEqual([...FEATURES].sort());
    }
  });

  it('el plan COMPLETO sembrado es un subconjunto del catálogo y BASE no tiene ninguna', () => {
    const dir = join(__dirname, '../../../prisma/migrations');
    const folder = readdirSync(dir).find((d) =>
      d.endsWith('_t0006_plans_licenses'),
    );
    const sql = readFileSync(join(dir, folder, 'migration.sql'), 'utf8');
    const complete = /'COMPLETO',\s*'[^']*',\s*ARRAY\[([^\]]*)\]/.exec(sql);
    const seeded = complete[1]
      .split(',')
      .map((item) => item.trim().replace(/'/g, ''))
      .filter(Boolean);
    // D-073: los planes no se tocan por migración; el sembrado es un subconjunto
    expect(FEATURES).toEqual(expect.arrayContaining(seeded));
    expect(sql).toMatch(/'BASE',\s*'Base',\s*ARRAY\[\]::TEXT\[\]/);
  });
});

describe('effectiveFeatures', () => {
  const value = (planFeatures: string[], overrides: unknown) =>
    toSignedFeatures(planFeatures, overrides);

  it('devuelve siempre todas las claves del catálogo', () => {
    expect(Object.keys(effectiveFeatures([], {})).sort()).toEqual(
      [...FEATURES].sort(),
    );
  });

  it.each([
    // [plan, overrides, plateLookup, aiEstimation]
    [[], {}, false, false],
    [['plateLookup'], {}, true, false],
    [['plateLookup', 'aiEstimation'], {}, true, true],
    [['plateLookup'], { aiEstimation: true }, true, true],
    [['plateLookup'], { plateLookup: false }, false, false],
    [[], { plateLookup: true, aiEstimation: true }, true, true],
    [['plateLookup', 'aiEstimation'], { plateLookup: false }, false, true],
    [['aiEstimation'], { aiEstimation: true }, false, true],
    [['aiEstimation'], { aiEstimation: false, plateLookup: true }, true, false],
  ])(
    'plan %j + %j -> plateLookup=%s aiEstimation=%s',
    (plan, overrides, a, b) => {
      expect(value(plan, overrides)).toEqual({
        plateLookup: a,
        aiEstimation: b,
        voiceAi: false,
        fluidsLookup: false,
      });
    },
  );

  it('indica el origen: plan o sobrescritura (aunque coincida con el plan)', () => {
    expect(
      effectiveFeatures(['plateLookup'], {
        plateLookup: true,
        aiEstimation: true,
        voiceAi: true,
        fluidsLookup: true,
      }),
    ).toEqual({
      plateLookup: { value: true, source: 'override' },
      aiEstimation: { value: true, source: 'override' },
      voiceAi: { value: true, source: 'override' },
      fluidsLookup: { value: true, source: 'override' },
    });
    expect(effectiveFeatures(['plateLookup'], {})).toEqual({
      plateLookup: { value: true, source: 'plan' },
      aiEstimation: { value: false, source: 'plan' },
      voiceAi: { value: false, source: 'plan' },
      fluidsLookup: { value: false, source: 'plan' },
    });
  });

  it('ignora al calcular claves desconocidas, valores no booleanos y entradas raras', () => {
    expect(
      value(['plateLookup', 'fantasma'], {
        fantasma: true,
        aiEstimation: 'true',
        plateLookup: null,
      }),
    ).toEqual({
      plateLookup: true,
      aiEstimation: false,
      voiceAi: false,
      fluidsLookup: false,
    });
    for (const weird of [null, undefined, 3, 'x', [], [true]]) {
      expect(value(['aiEstimation'], weird)).toEqual({
        plateLookup: false,
        aiEstimation: true,
        voiceAi: false,
        fluidsLookup: false,
      });
    }
    expect(value(null, {})).toEqual({
      plateLookup: false,
      aiEstimation: false,
      voiceAi: false,
      fluidsLookup: false,
    });
  });

  it('no se deja engañar por claves heredadas del prototipo', () => {
    const inherited = Object.create({ plateLookup: true });
    expect(value([], inherited).plateLookup).toBe(false);
    expect(
      value([], JSON.parse('{"__proto__": {"plateLookup": true}}')),
    ).toEqual({
      plateLookup: false,
      aiEstimation: false,
      voiceAi: false,
      fluidsLookup: false,
    });
  });
});

describe('validateOverrides', () => {
  it('acepta un mapa vacío y claves del catálogo con booleanos', () => {
    expect(validateOverrides({})).toEqual({ ok: true, value: {} });
    expect(
      validateOverrides({ plateLookup: false, aiEstimation: true }),
    ).toEqual({ ok: true, value: { plateLookup: false, aiEstimation: true } });
  });

  it.each([
    [{ fantasma: true }, /no existe en el catálogo/],
    [JSON.parse('{"__proto__": true}'), /no existe en el catálogo/],
    [{ plateLookup: 'true' }, /true o false/],
    [{ plateLookup: null }, /true o false/],
    [{ plateLookup: 1 }, /true o false/],
    [null, /objeto/],
    [[], /objeto/],
    ['x', /objeto/],
    [undefined, /objeto/],
  ])('rechaza %j', (input, message) => {
    const result = validateOverrides(input);
    expect(result.ok).toBe(false);
    expect((result as { error: string }).error).toMatch(message);
  });

  it('recorta el nombre de una clave desconocida en el mensaje', () => {
    const result = validateOverrides({ ['x'.repeat(500)]: true });
    expect((result as { error: string }).error.length).toBeLessThan(120);
  });
});
