import { WorkSlotStatus, WorkSlotWaitingReason } from '@prisma/client';
import {
  buildJobsLabel,
  CoverageJob,
  CoverageVisit,
  coverJobs,
  planAction,
} from './job-coverage';

// Hoy: lunes 23-nov-2026 (inicio del día en Madrid = 22-nov 23:00Z).
const DAY_START = new Date('2026-11-22T23:00:00Z');
const T0 = new Date('2026-11-01T08:00:00Z');

function job(
  id: string | null,
  overrides: Partial<CoverageJob> = {},
): CoverageJob {
  return {
    id,
    name: id ?? 'Reparación',
    done: false,
    workSlotId: null,
    remainingMinutes: 60,
    createdAt: T0,
    ...overrides,
  };
}

function visit(
  id: string,
  overrides: Partial<CoverageVisit> = {},
): CoverageVisit {
  return {
    id,
    status: WorkSlotStatus.PLANNED,
    startAt: new Date('2026-11-23T09:00:00Z'),
    endAt: new Date('2026-11-23T11:00:00Z'),
    durationMinutes: 120,
    waitingReason: null,
    completedAt: null,
    ...overrides,
  };
}

const states = (jobs: ReturnType<typeof coverJobs>) =>
  Object.fromEntries(jobs.map((j) => [j.id ?? 'whole', j.state]));

describe('coverJobs', () => {
  it('uses the linked visit of each job and the general visit for the rest', () => {
    const result = coverJobs(
      [
        job('aceite', { workSlotId: 'v-aceite' }),
        job('frenos'),
        job('pastillas', { done: true }),
      ],
      [
        visit('v-aceite'),
        visit('v-general', {
          status: WorkSlotStatus.UNSCHEDULED,
          startAt: null,
          endAt: null,
        }),
      ],
      DAY_START,
    );
    expect(states(result)).toEqual({
      aceite: 'PLANNED',
      frenos: 'UNSCHEDULED',
      pastillas: 'DONE',
    });
    expect(result[1]).toMatchObject({
      viaGeneral: true,
      visit: { id: 'v-general' },
    });
  });

  it('marks visits from previous days as missed and finished visits as "is it done?"', () => {
    const result = coverJobs(
      [
        job('a', { workSlotId: 'ayer' }),
        job('b', { workSlotId: 'hecha' }),
        job('c', { workSlotId: 'espera' }),
      ],
      [
        visit('ayer', {
          startAt: new Date('2026-11-20T09:00:00Z'),
          endAt: new Date('2026-11-20T10:00:00Z'),
        }),
        visit('hecha', {
          status: WorkSlotStatus.DONE,
          completedAt: new Date('2026-11-20T12:00:00Z'),
        }),
        visit('espera', {
          status: WorkSlotStatus.UNSCHEDULED,
          startAt: null,
          endAt: null,
          waitingReason: WorkSlotWaitingReason.PARTS,
        }),
      ],
      DAY_START,
    );
    expect(states(result)).toEqual({
      a: 'MISSED',
      b: 'VISIT_DONE',
      c: 'WAITING',
    });
  });

  it('a finished general visit does not cover jobs added after it', () => {
    const doneAt = new Date('2026-11-20T12:00:00Z');
    const result = coverJobs(
      [
        job('antes'),
        job('despues', { createdAt: new Date('2026-11-21T09:00:00Z') }),
      ],
      [visit('general', { status: WorkSlotStatus.DONE, completedAt: doneAt })],
      DAY_START,
    );
    expect(states(result)).toEqual({
      antes: 'VISIT_DONE',
      despues: 'UNPLANNED',
    });
    // En una cita, sí (sus trabajos se rehacían al editarla).
    const appointment = coverJobs(
      [job('despues', { createdAt: new Date('2026-11-21T09:00:00Z') })],
      [visit('general', { status: WorkSlotStatus.DONE, completedAt: doneAt })],
      DAY_START,
      { doneVisitCoversLaterJobs: true },
    );
    expect(states(appointment)).toEqual({ despues: 'VISIT_DONE' });
  });

  it('a linked visit that was cancelled leaves the job unplanned', () => {
    const result = coverJobs(
      [job('a', { workSlotId: 'anulada' })],
      [visit('anulada', { status: WorkSlotStatus.CANCELLED })],
      DAY_START,
    );
    expect(states(result)).toEqual({ a: 'UNPLANNED' });
  });
});

describe('planAction', () => {
  it('moves the pending visit when it covers exactly what is dragged', () => {
    const all = coverJobs(
      [job(null, { remainingMinutes: null })],
      [
        visit('sin-fecha', {
          status: WorkSlotStatus.UNSCHEDULED,
          startAt: null,
          endAt: null,
        }),
      ],
      DAY_START,
    );
    expect(planAction(all, all, 'Ruido')).toEqual({
      kind: 'MOVE',
      slotId: 'sin-fecha',
      durationMinutes: 120,
    });
  });

  it('creates a visit for one job taken out of a shared one', () => {
    const all = coverJobs(
      [job('aceite'), job('frenos', { remainingMinutes: 90 })],
      [
        visit('general', {
          status: WorkSlotStatus.UNSCHEDULED,
          startAt: null,
          endAt: null,
        }),
      ],
      DAY_START,
    );
    expect(planAction([all[1]], all, 'x')).toEqual({
      kind: 'CREATE',
      jobIds: ['frenos'],
      label: 'frenos',
      durationMinutes: 90,
      knownMinutes: 90,
      missingTime: [],
    });
  });

  it('asks for the time when a job has none, and never plans what is already planned', () => {
    const all = coverJobs(
      [
        job('a', { remainingMinutes: null }),
        job('b'),
        job('c', { workSlotId: 'hoy' }),
      ],
      [visit('hoy')],
      DAY_START,
    );
    expect(planAction(all, all, 'x')).toEqual({
      kind: 'CREATE',
      jobIds: ['a', 'b'],
      label: 'a + b',
      durationMinutes: null,
      knownMinutes: 60,
      missingTime: ['a'],
    });
    expect(planAction([all[2]], all, 'x')).toBeNull();
  });

  it('a whole work order without services is a general visit (no job ids)', () => {
    const all = coverJobs(
      [job(null, { name: 'Ruido delantero', remainingMinutes: null })],
      [],
      DAY_START,
    );
    expect(planAction(all, all, 'Ruido delantero')).toMatchObject({
      kind: 'CREATE',
      jobIds: [],
      label: 'Ruido delantero',
      durationMinutes: null,
    });
  });
});

describe('buildJobsLabel', () => {
  it('names one, two or many jobs', () => {
    expect(buildJobsLabel(['Aceite'])).toBe('Aceite');
    expect(buildJobsLabel(['Aceite', 'Frenos'])).toBe('Aceite + Frenos');
    expect(buildJobsLabel(['Aceite', 'Frenos', 'Filtros'])).toBe(
      '3 trabajos: Aceite, Frenos…',
    );
  });
});
