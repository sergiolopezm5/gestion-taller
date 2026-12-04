/**
 * Frases de citas (T-0023) con el LLM simulado según el esquema v1. Reloj fijo: jueves
 * 3-dic-2026, 10:00 en Madrid. Las 41 frases anteriores siguen en `assistant-phrases.spec.ts`.
 */
import { Role } from '@prisma/client';
import { buildHarness, llmJson, T } from './testing/harness';
import { APPOINTMENT_PHRASES } from './testing/phrases';

const NOW = new Date('2026-12-03T09:00:00Z');
const ACTORS = {
  RECEPTIONIST: { userId: 'u-r', role: Role.RECEPTIONIST },
  MECHANIC: { userId: 'u-m', role: Role.MECHANIC },
};

beforeAll(() => {
  jest.useFakeTimers({
    now: NOW,
    doNotFake: [
      'nextTick',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
      'queueMicrotask',
      'hrtime',
      'performance',
    ],
  });
});
afterAll(() => jest.useRealTimers());

function setup(p: (typeof APPOINTMENT_PHRASES)[number]) {
  const h = buildHarness({ appointments: true, completion: llmJson(p.llm) });
  if (p.scenario === 'WO_INVOICED')
    h.db.workOrders.find((w) => w.id === 'wo-1')!.invoicedAt = new Date();
  if (p.scenario === 'NO_ESTIMATE')
    h.estimations!.estimate.mockImplementation(
      async (_t: string, dto: any) => ({
        jobs: dto.jobs.map((j: any) => ({
          key: j.key,
          name: j.name,
          suggestion: null,
        })),
      }),
    );
  return h;
}

describe('Frases de citas (LLM simulado)', () => {
  it('hay al menos 12 frases', () => {
    expect(APPOINTMENT_PHRASES.length).toBeGreaterThanOrEqual(12);
  });

  it.each(APPOINTMENT_PHRASES.map((p) => [p.text, p] as const))(
    '%s',
    async (_t, p) => {
      const h = setup(p);
      const out = await h.service.create(T, ACTORS[p.actor ?? 'RECEPTIONIST'], {
        text: p.text,
        ...(p.contextWorkOrderId
          ? { contextWorkOrderId: p.contextWorkOrderId }
          : {}),
      });
      expect(out.usedAi).toBe(true);
      expect(out.actions).toHaveLength(1);
      const a = out.actions[0];
      expect(a.type).toBe('CREATE_APPOINTMENT');
      expect(a.status).toBe(p.expect.status);
      if (p.expect.resolved)
        expect(a.resolved).toMatchObject(p.expect.resolved);
      if (p.expect.doubt)
        expect(a.doubts.map((d) => `${d.field}:${d.kind}`)).toContain(
          p.expect.doubt,
        );
      for (const k of p.expect.absent ?? [])
        expect(a.resolved).not.toHaveProperty(k);
      if (p.expect.warning) expect(a.warnings.length).toBeGreaterThan(0);
      if (p.expect.blockedReason)
        expect(a.blockedReason).toBe(p.expect.blockedReason);
    },
  );

  it('el LLM no ve matrícula, nombre ni teléfono (cifras o palabras) en ninguna frase', async () => {
    for (const p of APPOINTMENT_PHRASES) {
      const h = setup(p);
      await h.service.create(T, ACTORS[p.actor ?? 'RECEPTIONIST'], {
        text: p.text,
        ...(p.contextWorkOrderId
          ? { contextWorkOrderId: p.contextWorkOrderId }
          : {}),
      });
      const sent = h.completeJson.mock.calls[0][0] as {
        system: string;
        user: string;
      };
      expect(`${sent.system}\n${sent.user}`).not.toMatch(
        /\b\d{4}[\s-]?[BCDFGHJKLMNPRSTVWXYZ]{3}\b|\bLuis\b|Garc[ií]a|\d{3}[\s-]?\d{2}[\s-]?\d{2}|seiscientos|cuarenta y cuatro|cincuenta y seis/i,
      );
    }
  });
});
