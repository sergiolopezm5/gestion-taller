import { PersonalDataMap } from '../../estimations/lib/job-text';
import { parseAssistantActions } from './assistant-actions.parser';

const MAP: PersonalDataMap = { '[MATRICULA_1]': '1234 BCD' };
const WHEN = {
  mode: 'EXACT',
  day: { kind: 'WEEKDAY', weekday: 1 },
  time: '09:00',
  partOfDay: 'ANY',
};
const TARGET = { day: { kind: 'TOMORROW' }, time: '10:00' };

const parse = (action: Record<string, unknown>) =>
  parseAssistantActions(
    JSON.stringify({ plate: '[MATRICULA_1]', actions: [action] }),
    MAP,
  );

describe('parser · acciones sobre citas existentes', () => {
  it('RESCHEDULE_APPOINTMENT: target y when validados, plate en la raíz', () => {
    const out = parse({
      type: 'RESCHEDULE_APPOINTMENT',
      target: TARGET,
      when: WHEN,
      mechanicHint: 'Juan',
    });
    expect(out.plate).toBe('1234 BCD');
    expect(out.actions).toEqual([
      {
        type: 'RESCHEDULE_APPOINTMENT',
        target: { day: { kind: 'TOMORROW' }, time: '10:00' },
        when: {
          mode: 'EXACT',
          day: { kind: 'WEEKDAY', weekday: 1 },
          time: '09:00',
          partOfDay: 'ANY',
        },
        mechanicHint: 'Juan',
      },
    ]);
  });

  it('RESCHEDULE_APPOINTMENT sin when coherente se conserva con when null', () => {
    const out = parse({
      type: 'RESCHEDULE_APPOINTMENT',
      when: { mode: 'EXACT' },
    });
    expect(out.actions[0]).toMatchObject({ when: null, target: null });
  });

  it.each([['CANCELLED'], ['NO_SHOW'], ['SCHEDULED']])(
    'SET_APPOINTMENT_STATUS %s',
    (status) => {
      const out = parse({ type: 'SET_APPOINTMENT_STATUS', status });
      expect(out.actions).toEqual([
        { type: 'SET_APPOINTMENT_STATUS', target: null, status },
      ]);
    },
  );

  it.each([
    ['COMPLETED'],
    ['CONFIRMED'],
    ['DELETE'],
    ['BORRAR'],
    ['cancelled'],
    [null],
    [4],
    [undefined],
  ])('SET_APPOINTMENT_STATUS con estado hostil %p se descarta', (status) => {
    const out = parse({ type: 'SET_APPOINTMENT_STATUS', status });
    expect(out.actions).toEqual([]);
    expect(out.notUnderstood).toEqual(['SET_APPOINTMENT_STATUS']);
  });

  it.each([['DELETE_APPOINTMENT'], ['DELETE'], ['CANCEL_APPOINTMENT']])(
    'el tipo %s no existe: notUnderstood',
    (type) => {
      const out = parse({ type, appointmentId: 'abc' });
      expect(out.actions).toEqual([]);
      expect(out.notUnderstood).toHaveLength(1);
    },
  );

  it('ADD_APPOINTMENT_JOBS: jobs validados; sin trabajos se descarta', () => {
    const out = parse({
      type: 'ADD_APPOINTMENT_JOBS',
      jobs: [{ name: 'revisar frenos', minutes: 30 }, { name: '' }, 'luces'],
    });
    expect(out.actions).toEqual([
      {
        type: 'ADD_APPOINTMENT_JOBS',
        target: null,
        jobs: [
          { name: 'revisar frenos', minutes: 30 },
          { name: 'luces', minutes: null },
        ],
      },
    ]);
    expect(parse({ type: 'ADD_APPOINTMENT_JOBS', jobs: [] }).actions).toEqual(
      [],
    );
  });

  it('ASSIGN_APPOINTMENT_MECHANIC: sin mecánico se descarta', () => {
    expect(
      parse({ type: 'ASSIGN_APPOINTMENT_MECHANIC', mechanicHint: 'Juan' })
        .actions,
    ).toEqual([
      {
        type: 'ASSIGN_APPOINTMENT_MECHANIC',
        target: null,
        mechanicHint: 'Juan',
      },
    ]);
    expect(
      parse({ type: 'ASSIGN_APPOINTMENT_MECHANIC', mechanicHint: '  ' })
        .actions,
    ).toEqual([]);
  });

  it('ids y campos desconocidos nunca llegan a la acción', () => {
    const out = parse({
      type: 'SET_APPOINTMENT_STATUS',
      status: 'CANCELLED',
      appointmentId: 'apt-1',
      id: 'apt-1',
      tenantId: 'otro',
      workOrderId: 'wo-1',
      target: { ...TARGET, appointmentId: 'apt-1' },
    });
    expect(out.actions).toEqual([
      {
        type: 'SET_APPOINTMENT_STATUS',
        target: { day: { kind: 'TOMORROW' }, time: '10:00' },
        status: 'CANCELLED',
      },
    ]);
  });

  it.each([
    ['día roto', { day: { kind: 'MAÑANA' }, time: null }],
    ['hora ISO', { day: null, time: '2026-12-04T10:00:00Z' }],
    ['no objeto', 'mañana'],
  ])(
    'target roto (%s): se descarta la acción entera, no se amplía la búsqueda',
    (_n, target) => {
      const out = parse({
        type: 'SET_APPOINTMENT_STATUS',
        status: 'CANCELLED',
        target,
      });
      expect(out.actions).toEqual([]);
      expect(out.notUnderstood).toHaveLength(1);
    },
  );
});
