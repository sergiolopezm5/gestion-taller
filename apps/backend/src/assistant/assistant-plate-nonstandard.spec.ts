import { Role } from '@prisma/client';
import { T, buildHarness, llmJson } from './testing/harness';

/** Jueves 3-dic-2026, 10:00 en Madrid. */
const NOW = new Date('2026-12-03T09:00:00Z');
const R = { userId: 'user-r', role: Role.RECEPTIONIST };
const PHRASE =
  'Nueva agenda para cambio de aceite, vehículo 7777 AA para mañana a las 9.';
const TOMORROW_9 = {
  mode: 'EXACT',
  day: { kind: 'TOMORROW' },
  time: '09:00',
  partOfDay: 'ANY',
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

const appointment = (plate: string | null = '[MATRICULA_1]') =>
  llmJson({
    plate,
    actions: [
      {
        type: 'CREATE_APPOINTMENT',
        jobs: [{ name: 'cambio de aceite', minutes: 30 }],
        when: TOMORROW_9,
        contact: null,
        mechanicHint: null,
        note: null,
      },
    ],
    notUnderstood: [],
  });

describe('matrícula sin formato español (paridad con la agenda manual)', () => {
  it('«vehículo 7777 AA»: se tokeniza, no llega al LLM y queda como matrícula temporal con aviso', async () => {
    const h = buildHarness({ appointments: true, completion: appointment() });
    const created = await h.service.create(T, R, { text: PHRASE });
    const prompt = h.completeJson.mock.calls[0][0].user as string;
    expect(prompt).toContain('vehículo [MATRICULA_1]');
    expect(prompt).not.toContain('7777');
    const a = created.actions[0];
    expect(a.status).toBe('READY');
    expect(a.doubts).toEqual([]);
    expect(a.resolved.vehiclePlateText).toBe('7777 AA');
    expect(a.warnings).toContain(
      'La matrícula 7777 AA no tiene el formato habitual: compruébala',
    );
  });

  it('si el LLM no devuelve la matrícula, se usa la detectada en local', async () => {
    const h = buildHarness({
      appointments: true,
      completion: appointment(null),
    });
    const created = await h.service.create(T, R, { text: PHRASE });
    expect(created.actions[0].resolved.vehiclePlateText).toBe('7777 AA');
  });

  it('si coincide con un vehículo del taller, es ese vehículo', async () => {
    const h = buildHarness({ appointments: true, completion: appointment() });
    h.db.vehicles.push({
      id: 'veh-7',
      tenantId: T,
      plate: '7777 AA',
      brand: null,
      model: null,
      customerId: 'cust-7',
    });
    const created = await h.service.create(T, R, { text: PHRASE });
    const a = created.actions[0];
    expect(a.resolved).toMatchObject({
      vehicleId: 'veh-7',
      customerId: 'cust-7',
    });
    expect(a.resolved.vehiclePlateText).toBeUndefined();
    expect(a.warnings.join(' ')).not.toContain('formato habitual');
  });

  it('sin matrícula ninguna: se mantiene la duda vehicleId MISSING', async () => {
    const h = buildHarness({
      appointments: true,
      completion: appointment(null),
    });
    const created = await h.service.create(T, R, {
      text: 'Nueva agenda para cambio de aceite para mañana a las 9.',
    });
    expect(created.actions[0].status).toBe('NEEDS_INPUT');
    expect(created.actions[0].doubts).toContainEqual({
      field: 'vehicleId',
      kind: 'MISSING',
    });
  });

  it('cita con matrícula temporal y sin nombre ni teléfono: READY y se aplica (el contacto solo avisa)', async () => {
    const h = buildHarness({ appointments: true, completion: appointment() });
    const created = await h.service.create(T, R, { text: PHRASE });
    expect(created.actions[0].warnings).toContain(
      'Falta un nombre o un teléfono de contacto: no se podrá avisar al cliente',
    );
    const done = await h.service.confirm(T, R, created.id);
    expect(done.status).toBe('APPLIED');
    const dto = h.appointments!.create.mock.calls[0][2];
    expect(dto.vehiclePlateText).toBe('7777 AA');
    expect(dto.customerContactName).toBeUndefined();
    expect(dto.customerContactPhone).toBeUndefined();
  });

  it('CREATE_WORK_ORDER: matrícula temporal con el mismo aviso', async () => {
    const h = buildHarness({
      appointments: true,
      completion: llmJson({
        plate: '[MATRICULA_1]',
        actions: [
          {
            type: 'CREATE_WORK_ORDER',
            jobs: [{ name: 'cambio de aceite', minutes: 30 }],
            note: null,
          },
        ],
        notUnderstood: [],
      }),
    });
    const created = await h.service.create(T, R, {
      text: 'Abre una orden para cambio de aceite, matrícula 7777 AA',
    });
    const a = created.actions[0];
    expect(a.resolved.vehiclePlateText).toBe('7777 AA');
    expect(a.warnings).toContain(
      'La matrícula 7777 AA no tiene el formato habitual: compruébala',
    );
  });

  it('sin disparador no se detecta (horas, minutos, cantidades, fechas, OT): sigue la duda de vehículo', async () => {
    for (const text of [
      'cita para cambio de aceite mañana a las 9',
      'cita para cambio de aceite, 30 minutos, el 15 a las 10:30',
      'cita para la OT 15 AB mañana a las 9',
    ]) {
      const h = buildHarness({
        appointments: true,
        completion: appointment(null),
      });
      const created = await h.service.create(T, R, { text });
      expect(created.actions[0].doubts).toContainEqual({
        field: 'vehicleId',
        kind: 'MISSING',
      });
    }
  });
});

describe('CREATE_APPOINTMENT: las notas dictadas se pueden corregir', () => {
  const withNote = () =>
    llmJson({
      plate: '[MATRICULA_1]',
      actions: [
        {
          type: 'CREATE_APPOINTMENT',
          jobs: [{ name: 'cambio de aceite', minutes: 30 }],
          when: TOMORROW_9,
          contact: null,
          mechanicHint: null,
          note: 'trae su filtro',
        },
      ],
      notUnderstood: [],
    });
  const patchNotes = (
    h: ReturnType<typeof buildHarness>,
    id: string,
    revision: number,
    resolved: Record<string, unknown>,
  ) =>
    h.service.update(T, R, id, {
      revision,
      actions: [{ key: 'a1', resolved }],
    } as any);

  it('PATCH notes sustituye, vacío las borra y se conserva en los PATCH siguientes', async () => {
    const h = buildHarness({ appointments: true, completion: withNote() });
    const created = await h.service.create(T, R, { text: PHRASE });
    expect(created.actions[0].resolved.notes).toBe('trae su filtro');
    const edited = await patchNotes(h, created.id, created.revision, {
      notes: 'llamar antes de las 9',
    });
    expect(edited.actions[0].resolved).toMatchObject({
      notes: 'llamar antes de las 9',
      notesEdited: true,
    });
    const kept = await patchNotes(h, created.id, edited.revision, {
      refreshSlots: true,
    });
    expect(kept.actions[0].resolved.notes).toBe('llamar antes de las 9');
    const cleared = await patchNotes(h, created.id, kept.revision, {
      notes: '',
    });
    expect(cleared.actions[0].resolved.notes).toBeUndefined();
    const again = await patchNotes(h, created.id, cleared.revision, {
      refreshSlots: true,
    });
    expect(again.actions[0].resolved.notes).toBeUndefined();
    await h.service.confirm(T, R, created.id);
    expect(h.appointments!.create.mock.calls[0][2].notes).toBeUndefined();
  });
});
