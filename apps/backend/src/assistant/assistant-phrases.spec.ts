/**
 * Juego de regresión del spike (T-0018b): frases reales de taller con el LLM simulado según
 * el esquema v1. Fija tipos, estados, dudas y marcadores del borrador resultante. El script
 * `scripts/assistant-spike.ts` repite estas frases (tokenizadas) contra un LLM real.
 */
import { Role } from '@prisma/client';
import { buildHarness, llmJson, seedWorkshop, T } from './testing/harness';
import { PHRASES } from './testing/phrases';

const ACTOR = { userId: 'u-a', role: 'ADMIN' as Role };

function setup(completion: string) {
  const h = buildHarness({ completion });
  h.db.services.push({
    id: 's-2',
    tenantId: T,
    workOrderId: 'wo-1',
    name: 'Frenos delanteros',
    status: 'DRAFT',
    position: 1,
    createdAt: new Date(),
    labors: [],
  });
  const mat = (id: string, name: string, unit = 'ud') => ({
    id,
    tenantId: T,
    name,
    nameNormalized: name.toLowerCase(),
    brand: null,
    unit,
    sku: null,
    ean: null,
    manufacturerRef: null,
    isActive: true,
    inventoryItem: { id: `inv-${id}` },
  });
  for (const m of [
    mat('m-2', 'Filtro de aceite'),
    mat('m-3', 'Junta de cárter'),
    mat('m-4', 'Líquido de frenos', 'L'),
    mat('m-5', 'Pastillas Bosch delanteras'),
    mat('m-6', 'Pastillas Ferodo delanteras'),
  ]) {
    h.db.materials.push(m);
    h.db.inventoryItems.push({
      id: `inv-${m.id}`,
      tenantId: T,
      material: { id: m.id },
    });
  }
  return h;
}

describe('Spike · fichajes de T-0018a (sin LLM)', () => {
  it.each(PHRASES.clock)('%s', async (text, type, plate) => {
    const h = setup('{"actions":[]}');
    const out = await h.service.create(T, ACTOR, { text });
    expect(h.completeJson).not.toHaveBeenCalled();
    expect(out.usedAi).toBe(false);
    expect(out.actions).toHaveLength(1);
    expect(out.actions[0].type).toBe(type);
    if (plate) expect(out.actions[0].input).toMatchObject({ plateHint: plate });
  });

  it.each(PHRASES.notClock)(
    'no es un fichaje: %j → sin acciones y con el aviso de que no se entendió',
    async (text) => {
      const h = setup('{"actions":[]}');
      const out = await h.service.create(T, ACTOR, { text });
      expect(out.actions).toEqual([]);
      expect(out.notice).toEqual(expect.any(String));
    },
  );
});

describe('Spike · mano de obra, material y crear OT (LLM simulado)', () => {
  it.each(PHRASES.ai.map((p) => [p.text, p] as const))('%s', async (_t, p) => {
    const h = setup(llmJson(p.llm));
    const out = await h.service.create(T, ACTOR, { text: p.text });
    expect(h.completeJson).toHaveBeenCalledTimes(1);
    expect(out.usedAi).toBe(true);
    expect(out.actions.map((a) => [a.type, a.status])).toEqual(
      p.expect.map((e) => [e.type, e.status]),
    );
    p.expect.forEach((e, i) => {
      const a = out.actions[i];
      if (e.resolved) expect(a.resolved).toMatchObject(e.resolved);
      if (e.doubt)
        expect(a.doubts.map((d) => `${d.field}:${d.kind}`)).toContain(e.doubt);
      for (const k of e.absent ?? [])
        expect(a.resolved).not.toHaveProperty(k);
      if (e.warning) expect(a.warnings.length).toBeGreaterThan(0);
      if (e.blocked) expect(a.blockedReason).toEqual(expect.any(String));
    });
    if (p.notUnderstood !== undefined)
      expect(out.notUnderstood.length).toBe(p.notUnderstood);
  });

  it('el LLM nunca ve matrículas ni datos personales en ninguna frase', async () => {
    for (const p of PHRASES.ai) {
      const h = setup(llmJson(p.llm));
      await h.service.create(T, ACTOR, { text: p.text });
      const sent = h.completeJson.mock.calls[0][0] as {
        system: string;
        user: string;
      };
      expect(`${sent.system}\n${sent.user}`).not.toMatch(
        /\b\d{4}[\s-]?[BCDFGHJKLMNPRSTVWXYZ]{3}\b/i,
      );
    }
  });

  it('seedWorkshop sigue sirviendo a otros specs (smoke del escenario)', () => {
    const h = buildHarness({ seed: false });
    seedWorkshop(h.db);
    expect(h.db.vehicles).toHaveLength(2);
  });
});
