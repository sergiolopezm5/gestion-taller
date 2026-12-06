/**
 * Frases sobre citas que ya existen (T-0024) con el LLM simulado según el esquema v1. Reloj fijo:
 * jueves 3-dic-2026, 10:00 en Madrid. Las frases anteriores siguen en sus specs.
 */
import { Role } from '@prisma/client';
import { MECH_JUAN, T, buildHarness, llmJson } from './testing/harness';
import {
  EXISTING_APPOINTMENT_PHRASES,
  ExistingAppointmentPhrase,
  ExistingScenario,
} from './testing/phrases';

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

const slot = (id: string, startAt: Date, status = 'PLANNED') => ({
  id,
  label: 'Cambio de aceite',
  startAt,
  endAt: new Date(startAt.getTime() + 30 * 60_000),
  durationMinutes: 30,
  mechanicId: MECH_JUAN,
  bayId: null,
  requiresBay: false,
  status,
});
const FRI9 = new Date('2026-12-04T08:00:00Z');
const MON9 = new Date('2026-12-07T08:00:00Z');
const TODAY9 = new Date('2026-12-03T08:00:00Z');
/** Cita de día sin hora del viernes 4-dic: su `startAt` son las 00:00 locales del taller. */
const DAY_ONLY_START = new Date('2026-12-03T23:00:00Z');

function appt(
  id: string,
  startAt: Date,
  extra: Record<string, unknown> = {},
  slotStatus = 'PLANNED',
  dayOnly = false,
) {
  return {
    id,
    tenantId: T,
    startAt,
    endAt: new Date(startAt.getTime() + 30 * 60_000),
    status: 'SCHEDULED',
    title: 'Cambio de aceite',
    vehiclePlateText: null,
    vehicleId: 'veh-1',
    workOrderId: null,
    vehicle: { plate: '1234 BCD' },
    jobs: [
      {
        id: `${id}-job`,
        name: 'Cambio de aceite',
        description: null,
        durationMinutes: 30,
        position: 0,
        requiresBay: false,
        estimateSource: 'HISTORY',
        estimateConfidence: 'high',
      },
    ],
    slots: [
      dayOnly
        ? {
            ...slot(`${id}-slot`, startAt, slotStatus),
            startAt: null,
            endAt: null,
            scheduledDate: new Date('2026-12-04T00:00:00Z'),
          }
        : slot(`${id}-slot`, startAt, slotStatus),
    ],
    ...extra,
  };
}

const SCENARIOS: Record<ExistingScenario, () => Record<string, unknown>[]> = {
  ONE_FRI9: () => [appt('apt-1', FRI9)],
  TWO_SAME_PLATE: () => [appt('apt-1', FRI9), appt('apt-2', MON9)],
  CANCELLED: () => [appt('apt-1', FRI9, { status: 'CANCELLED' }, 'CANCELLED')],
  CANCELLED_TODAY_PAST: () => [
    appt('apt-1', TODAY9, { status: 'CANCELLED' }, 'CANCELLED'),
  ],
  FROM_WORK_ORDER: () => [
    appt('apt-1', FRI9),
    appt('apt-2', MON9, { workOrderId: 'wo-1' }),
  ],
  NONE: () => [],
  DAY_ONLY_FRI: () => [
    appt(
      'apt-1',
      DAY_ONLY_START,
      { scheduledDate: new Date('2026-12-04T00:00:00Z') },
      'PLANNED',
      true,
    ),
  ],
  RECEIVED: () => [appt('apt-1', FRI9, { status: 'COMPLETED' })],
};

function setup(p: ExistingAppointmentPhrase) {
  const h = buildHarness({ appointments: true, completion: llmJson(p.llm) });
  h.db.appointments.push(...SCENARIOS[p.scenario]());
  if (p.noEstimate)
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

const run = (h: ReturnType<typeof setup>, p: ExistingAppointmentPhrase) =>
  h.service.create(T, ACTORS[p.actor ?? 'RECEPTIONIST'], {
    text: p.text,
    ...(p.contextWorkOrderId
      ? { contextWorkOrderId: p.contextWorkOrderId }
      : {}),
  });

describe('Frases sobre citas existentes (LLM simulado)', () => {
  it('hay al menos 12 frases y cubren los cuatro tipos', () => {
    expect(EXISTING_APPOINTMENT_PHRASES.length).toBeGreaterThanOrEqual(12);
    expect(new Set(EXISTING_APPOINTMENT_PHRASES.map((p) => p.type)).size).toBe(
      4,
    );
  });

  it.each(
    EXISTING_APPOINTMENT_PHRASES.map(
      (p) => [`${p.text} [${p.scenario}]`, p] as const,
    ),
  )('%s', async (_t, p) => {
    const h = setup(p);
    const out = await run(h, p);
    expect(out.usedAi).toBe(true);
    expect(out.actions).toHaveLength(1);
    const a = out.actions[0];
    expect(a.type).toBe(p.type);
    expect(a.status).toBe(p.expect.status);
    if (p.expect.resolved) expect(a.resolved).toMatchObject(p.expect.resolved);
    if (p.expect.doubt)
      expect(a.doubts.map((d) => `${d.field}:${d.kind}`)).toContain(
        p.expect.doubt,
      );
    if (p.expect.warning) expect(a.warnings.length).toBeGreaterThan(0);
    if (p.expect.blockedReason)
      expect(a.blockedReason).toBe(p.expect.blockedReason);
    // Una frase dudosa o bloqueada nunca escribe en la agenda.
    if (p.expect.status !== 'READY') {
      expect(h.appointments!.update).not.toHaveBeenCalled();
      expect(h.appointments!.setStatus).not.toHaveBeenCalled();
      expect(h.workSlots!.update).not.toHaveBeenCalled();
    }
  });

  it('el LLM no ve matrícula ni datos de la cita en ninguna frase', async () => {
    for (const p of EXISTING_APPOINTMENT_PHRASES) {
      const h = setup(p);
      await run(h, p);
      const sent = h.completeJson.mock.calls[0][0] as {
        system: string;
        user: string;
      };
      expect(sent.user).not.toMatch(
        /\b\d{4}[\s-]?[BCDFGHJKLMNPRSTVWXYZ]{3}\b|apt-|veh-|wo-1/i,
      );
    }
  });
});
