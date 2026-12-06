import { WorkOrderStatus } from '@prisma/client';
import { openWorkOrderWarning } from '../../work-orders/lib/work-order-status';
import { jobWarning } from '../assistant-resolver.service';
import { formatPlate } from './spoken-plate';
import {
  buildEntities,
  classifyWarning,
  locateSpans,
} from './assistant-entities';
import { DEFAULT_JOB_WARNING } from './assistant-limits';
import { AssistantActionV1 } from './assistant.types';

const said = (text: string, spans: Record<string, [number, number]>) =>
  Object.fromEntries(
    Object.entries(spans).map(([slot, [a, b]]) => [slot, text.slice(a, b)]),
  );

const action = (over: Partial<AssistantActionV1>): AssistantActionV1 => ({
  key: 'a1',
  type: 'ADD_LABOR',
  status: 'READY',
  blockedReason: null,
  input: {},
  resolved: {},
  doubts: [],
  warnings: [],
  result: null,
  error: null,
  spans: {},
  ...over,
});

describe('locateSpans', () => {
  it('mano de obra: matrícula, trabajo y duración', () => {
    const text =
      'hora y media de mano de obra a la 1234 BCD por el embrague y una nota';
    const spans = locateSpans(text, {
      type: 'ADD_LABOR',
      input: {
        plateHint: '1234BCD',
        digitsHint: null,
        jobHint: 'embrague',
        minutes: 90,
        note: null,
      },
    });
    expect(said(text, spans)).toEqual({
      plate: '1234 BCD',
      minutes: 'hora y media',
      job: 'embrague',
    });
  });

  it('material: «dos filtros de aceite» da la cantidad y el material por separado', () => {
    const text = 'apunta dos filtros de aceite a la 1234 BCD';
    const spans = locateSpans(
      text,
      {
        type: 'ADD_MATERIAL',
        input: {
          plateHint: '1234BCD',
          query: 'filtro de aceite',
          quantity: 2,
          unit: null,
          jobHint: null,
        },
      },
      { query: 'filtros de aceite' },
    );
    expect(said(text, spans)).toEqual({
      plate: '1234 BCD',
      quantity: 'dos',
      material: 'filtros de aceite',
    });
  });

  it('material con unidad: «500 mililitros» y 0,5 L son la misma cantidad', () => {
    const text = 'echa 500 mililitros de aceite 5W30';
    const spans = locateSpans(text, {
      type: 'ADD_MATERIAL',
      input: {
        plateHint: null,
        query: 'aceite 5W30',
        quantity: 0.5,
        unit: 'L',
      },
    });
    expect(said(text, spans)).toEqual({
      quantity: '500 mililitros',
      material: 'aceite 5W30',
    });
  });

  it('cita: día, hora, duración por trabajo, mecánico, contacto y matrícula', () => {
    const text =
      'dame cita el lunes a las 9 de la mañana para la 1234 BCD, cambio de aceite media hora, con Juan, a nombre de Luis García, teléfono 600 123 456';
    const spans = locateSpans(text, {
      type: 'CREATE_APPOINTMENT',
      input: {
        plateHint: '1234BCD',
        digitsHint: null,
        jobs: [{ name: 'Cambio de aceite', minutes: 30 }],
        when: {
          mode: 'EXACT',
          day: { kind: 'WEEKDAY', weekday: 1 },
          time: '09:00',
          partOfDay: 'AM',
        },
        contact: { name: 'Luis García', phone: '600123456' },
        mechanicHint: 'Juan',
        note: null,
      },
    });
    expect(said(text, spans)).toEqual({
      plate: '1234 BCD',
      phone: '600 123 456',
      person: 'Luis García',
      day: 'lunes',
      time: 'a las 9 de la mañana',
      'jobs.0.minutes': 'media hora',
      mechanic: 'Juan',
      'jobs.0': 'cambio de aceite',
    });
  });

  it('cada día y hora se elige por coherencia con el valor, no por orden', () => {
    const text = 'pasa la cita del martes a las 10 al jueves a las 16';
    const spans = locateSpans(text, {
      type: 'RESCHEDULE_APPOINTMENT',
      input: {
        plateHint: null,
        target: { day: { kind: 'WEEKDAY', weekday: 2 }, time: '10:00' },
        when: {
          mode: 'EXACT',
          day: { kind: 'WEEKDAY', weekday: 4 },
          time: '16:00',
          partOfDay: 'ANY',
        },
        mechanicHint: null,
      },
    });
    // La cita de origen señala una sola cosa (el día de origen); lo nuevo, su día y su hora.
    expect(said(text, spans)).toEqual({
      appointment: 'martes',
      day: 'jueves',
      time: 'a las 16',
    });
  });

  it('en una cita existente la matrícula señala la cita', () => {
    const text = 'anula la cita de la 1234 BCD';
    const spans = locateSpans(text, {
      type: 'SET_APPOINTMENT_STATUS',
      input: { plateHint: '1234BCD', target: null, status: 'CANCELLED' },
    });
    expect(said(text, spans)).toEqual({
      appointment: '1234 BCD',
      status: 'anula',
    });
  });

  it('el quote se usa si el valor propio no aparece, y la primera aparición no usada gana', () => {
    const text = 'cambio de aceite y otro cambio de aceite';
    const spans = locateSpans(
      text,
      {
        type: 'CREATE_WORK_ORDER',
        input: {
          plateHint: null,
          jobs: [
            { name: 'Cambio de aceite del motor', minutes: null },
            { name: 'Cambio de aceite', minutes: null },
          ],
        },
      },
      { jobs: ['cambio de aceite', null] },
    );
    expect(spans['jobs.0']).toEqual([0, 16]);
    expect(spans['jobs.1']).toEqual([24, 40]);
  });

  it('un quote que no está en la frase no da posición (nunca se confía en el LLM)', () => {
    const spans = locateSpans(
      'cambio de aceite',
      {
        type: 'ADD_LABOR',
        input: { plateHint: null, jobHint: 'revisión', minutes: null },
      },
      { jobHint: 'revisión completa del coche' },
    );
    expect(spans).toEqual({});
  });

  it('un texto libre no puede señalar un dato personal', () => {
    const text = 'a la 1234 BCD';
    const spans = locateSpans(
      text,
      {
        type: 'ADD_LABOR',
        input: { plateHint: '1234BCD', jobHint: '1234 BCD', minutes: null },
      },
      { jobHint: '1234 BCD' },
    );
    expect(spans).toEqual({ plate: [5, 13] });
  });

  it('una matrícula no estándar se busca por el texto escrito', () => {
    const text = 'cita para el coche 7777 AA mañana';
    const spans = locateSpans(text, {
      type: 'CREATE_WORK_ORDER',
      input: { plateHint: '7777AA', plateText: '7777 AA', jobs: [] },
    });
    expect(said(text, spans)).toEqual({ plate: '7777 AA' });
  });

  it('sin texto no hay posiciones', () => {
    expect(
      locateSpans('', { type: 'CLOCK_STOP', input: { plateHint: null } }),
    ).toEqual({});
  });
});

describe('buildEntities', () => {
  const text = 'hora y media de embrague a la 1234 BCD';

  it('sin spans guardados (borrador antiguo) no hay datos (D-227)', () => {
    expect(
      buildEntities(
        action({ spans: undefined, resolved: { workOrderLabel: 'OT-1' } }),
        text,
      ),
    ).toEqual([]);
  });

  it('con spans vacíos (texto cambiado, D-230) todo es INFERRED y sin posición', () => {
    const out = buildEntities(
      action({
        resolved: {
          workOrderLabel: 'OT-1',
          serviceName: 'Embrague',
          minutes: 90,
        },
        spans: {},
      }),
      text,
    );
    expect(out.map((e) => [e.kind, e.source, e.start, e.end])).toEqual([
      ['WORK_ORDER', 'INFERRED', null, null],
      ['JOB', 'INFERRED', null, null],
      ['DURATION', 'INFERRED', null, null],
    ]);
  });

  it('mano de obra: catálogo, orden por posición, label desde resolved y tarifa INFERRED', () => {
    const out = buildEntities(
      action({
        key: 'a2',
        resolved: {
          workOrderId: 'x',
          workOrderLabel: 'OT-7 · 1234 BCD',
          serviceName: 'Embrague',
          minutes: 90,
          rateSnapshot: '45.00',
          rateSource: 'TENANT',
          note: 'con prisa',
        },
        spans: { plate: [29, 37], minutes: [0, 12], job: [16, 24] },
      }),
      text,
    );
    expect(out.map((e) => [e.id, e.kind, e.field, e.source, e.label])).toEqual([
      ['a2.minutes', 'DURATION', 'minutes', 'SAID', '1 h 30 min'],
      ['a2.job', 'JOB', 'serviceId', 'SAID', 'Embrague'],
      ['a2.plate', 'PLATE', 'workOrderId', 'SAID', 'OT-7 · 1234 BCD'],
      ['a2.rate', 'RATE', 'rateSnapshot', 'INFERRED', '45,00 €/h'],
      ['a2.note', 'NOTE', 'note', 'INFERRED', 'con prisa'],
    ]);
    expect(out.every((e) => e.status === 'OK' && !e.edited)).toBe(true);
  });

  it('la OT del contexto (sin matrícula dictada) sale como WORK_ORDER', () => {
    const [ot] = buildEntities(
      action({ resolved: { workOrderLabel: 'OT-7' } }),
      text,
    );
    expect(ot).toMatchObject({
      kind: 'WORK_ORDER',
      id: 'a1.workOrder',
      source: 'INFERRED',
    });
  });

  it('una duda abierta marca DOUBT; sin valor, label null («Falta…»); CHOICE es OK', () => {
    const out = buildEntities(
      action({
        resolved: { workOrderLabel: 'OT-7', serviceName: 'Embrague' },
        doubts: [
          { field: 'minutes', kind: 'MISSING' },
          { field: 'serviceId', kind: 'CHOICE', defaultOptionId: 'x' },
        ],
        spans: { minutes: [0, 12] },
      }),
      text,
    );
    const minutes = out.find((e) => e.kind === 'DURATION')!;
    expect(minutes).toMatchObject({
      label: null,
      status: 'DOUBT',
      source: 'SAID',
    });
    expect(out.find((e) => e.kind === 'JOB')!.status).toBe('OK');
  });

  it('tras BLOCKED o «elige OT» resolved puede estar vacío: no falla', () => {
    expect(
      buildEntities(action({ resolved: {}, status: 'BLOCKED' }), text),
    ).toEqual([]);
    const [doubtful] = buildEntities(
      action({
        resolved: {},
        doubts: [{ field: 'workOrderId', kind: 'MULTIPLE', options: [] }],
        spans: { plate: [29, 37] },
      }),
      text,
    );
    expect(doubtful).toMatchObject({
      kind: 'PLATE',
      label: null,
      status: 'DOUBT',
      start: 29,
    });
  });

  it('edited sale de los campos corregidos con PATCH; el label es el nuevo', () => {
    const out = buildEntities(
      action({
        resolved: {
          workOrderLabel: 'OT-9',
          serviceName: 'Frenos',
          minutes: 45,
        },
        patched: ['minutes'],
        spans: { minutes: [0, 12] },
      }),
      text,
    );
    expect(out.find((e) => e.kind === 'DURATION')).toMatchObject({
      label: '45 min',
      edited: true,
    });
    expect(out.find((e) => e.kind === 'JOB')!.edited).toBe(false);
  });

  it('los avisos conocidos marcan WARNING solo en su dato', () => {
    const out = buildEntities(
      action({
        resolved: {
          workOrderLabel: 'OT-7',
          serviceName: 'Embrague',
          minutes: 30,
        },
        warnings: ['La OT OT-7 está entregada', 'Aviso que no conozco'],
      }),
      text,
    );
    expect(out.find((e) => e.kind === 'WORK_ORDER')!.status).toBe('WARNING');
    expect(out.find((e) => e.kind === 'JOB')!.status).toBe('OK');
  });

  it('posiciones fuera de la frase o que se pisan no salen', () => {
    const out = buildEntities(
      action({
        resolved: {
          workOrderLabel: 'OT-7',
          serviceName: 'Embrague',
          minutes: 30,
        },
        spans: { minutes: [0, 12], job: [5, 20], plate: [0, 999] },
      }),
      text,
    );
    expect(out.find((e) => e.kind === 'DURATION')!.source).toBe('SAID');
    expect(out.find((e) => e.kind === 'JOB')).toMatchObject({
      source: 'INFERRED',
      start: null,
    });
    expect(out.find((e) => e.kind === 'WORK_ORDER')).toMatchObject({
      source: 'INFERRED',
      start: null,
    });
  });

  it('crear cita: día y hora con sus etiquetas, un trabajo y una duración por trabajo', () => {
    const out = buildEntities(
      action({
        type: 'CREATE_APPOINTMENT',
        input: {
          when: { mode: 'EXACT', day: null, time: '09:00', partOfDay: 'AM' },
        },
        resolved: {
          vehicleId: 'v',
          vehicleLabel: '1234 BCD · Seat Ibiza',
          mechanicLabel: 'Juan',
          jobs: [
            { name: 'Cambio de aceite', minutes: 30, source: 'DICTATED' },
            { name: 'Frenos', minutes: 60, source: 'DEFAULT' },
          ],
          slot: {
            id: 's',
            startAt: '2026-12-07T08:00:00.000Z',
            label: 'lunes 7 de diciembre, 09:00–09:30 · Juan',
            dayLabel: 'lunes 7 de diciembre',
            timeLabel: '09:00–09:30',
          },
        },
        warnings: [DEFAULT_JOB_WARNING, 'Juan ya tiene otra cita'],
        spans: { day: [0, 5], 'jobs.0.minutes': [6, 12] },
      }),
      'lunes media hora',
    );
    expect(out.map((e) => [e.id, e.kind, e.label, e.source, e.status])).toEqual(
      [
        ['a1.day', 'DAY', 'lunes 7 de diciembre', 'SAID', 'OK'],
        ['a1.jobs.0.minutes', 'DURATION', '30 min', 'SAID', 'OK'],
        ['a1.plate', 'PLATE', '1234 BCD · Seat Ibiza', 'INFERRED', 'OK'],
        ['a1.jobs.0', 'JOB', 'Cambio de aceite', 'INFERRED', 'OK'],
        ['a1.jobs.1', 'JOB', 'Frenos', 'INFERRED', 'OK'],
        ['a1.jobs.1.minutes', 'DURATION', '1 h', 'INFERRED', 'WARNING'],
        ['a1.time', 'TIME', '09:00–09:30', 'INFERRED', 'WARNING'],
        ['a1.mechanic', 'MECHANIC', 'Juan', 'INFERRED', 'OK'],
      ],
    );
  });

  it('un borrador sin dayLabel/timeLabel usa slot.label en los dos', () => {
    const out = buildEntities(
      action({
        type: 'CREATE_APPOINTMENT',
        resolved: {
          slot: {
            id: 's',
            startAt: '2026-12-07T08:00:00.000Z',
            label: 'lunes, 09:00',
          },
        },
      }),
      'x',
    );
    expect(out.map((e) => [e.kind, e.label])).toEqual([
      ['DAY', 'lunes, 09:00'],
      ['TIME', 'lunes, 09:00'],
    ]);
  });

  it('cita de día sin hora: solo DAY, y el aviso del hueco va al día', () => {
    const out = buildEntities(
      action({
        type: 'CREATE_APPOINTMENT',
        resolved: {
          slot: {
            id: 's',
            startAt: null,
            scheduledDate: '2026-12-04',
            label: 'viernes 4 de diciembre · sin hora',
            dayLabel: 'viernes 4 de diciembre',
          },
        },
        warnings: [
          'Ese día ya está completo: hay 8 h de trabajo y se pueden hacer 7 h.',
        ],
      }),
      'x',
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ kind: 'DAY', status: 'WARNING' });
  });

  it('sin hueco y con duda de hueco: DAY «Falta» en DOUBT', () => {
    const [day] = buildEntities(
      action({
        type: 'CREATE_APPOINTMENT',
        resolved: { slot: null },
        doubts: [{ field: 'slot', kind: 'MISSING' }],
      }),
      'x',
    );
    expect(day).toMatchObject({ kind: 'DAY', label: null, status: 'DOUBT' });
  });

  it('estado de cita, cita y mecánico de las acciones sobre citas existentes', () => {
    const resolved = {
      appointment: { label: 'Lunes · 1234 BCD' },
      newStatus: 'NO_SHOW',
    };
    const out = buildEntities(
      action({
        type: 'SET_APPOINTMENT_STATUS',
        resolved,
        spans: { status: [0, 5] },
      }),
      'anula',
    );
    expect(out.map((e) => [e.kind, e.field, e.label])).toEqual([
      ['STATUS', 'newStatus', 'No se presentó'],
      ['APPOINTMENT', 'appointmentId', 'Lunes · 1234 BCD'],
    ]);
    const assign = buildEntities(
      action({
        type: 'ASSIGN_APPOINTMENT_MECHANIC',
        resolved: {
          appointment: { label: 'Lunes' },
          mechanicId: null,
          mechanicLabel: null,
        },
        doubts: [{ field: 'mechanicId', kind: 'MULTIPLE', options: [] }],
      }),
      'x',
    );
    expect(assign.find((e) => e.kind === 'MECHANIC')).toMatchObject({
      label: null,
      status: 'DOUBT',
    });
  });

  it('OT nueva: matrícula temporal, contacto y un trabajo por cada uno, con su duda de minutos', () => {
    const out = buildEntities(
      action({
        type: 'CREATE_WORK_ORDER',
        resolved: {
          vehiclePlateText: '7777 AA',
          customerContactName: 'Luis',
          customerContactPhone: '600123456',
          services: [{ name: 'Frenos', estimatedMinutes: null }],
        },
        doubts: [{ field: 'jobs[0].estimatedMinutes', kind: 'MISSING' }],
        warnings: [
          'La matrícula 7777 AA no está dada de alta: la OT se creará con matrícula temporal',
        ],
      }),
      'x',
    );
    expect(out.map((e) => [e.kind, e.field, e.status])).toEqual([
      ['PLATE', 'vehiclePlateText', 'WARNING'],
      ['PERSON', 'customerContactName', 'OK'],
      ['PHONE', 'customerContactPhone', 'OK'],
      ['JOB', 'jobs', 'DOUBT'],
    ]);
  });

  it('máximo 20 datos', () => {
    const jobs = Array.from({ length: 10 }, (_, i) => ({
      name: `Trabajo ${i}`,
      minutes: 30,
      source: 'DICTATED',
    }));
    const out = buildEntities(
      action({
        type: 'CREATE_APPOINTMENT',
        resolved: {
          vehiclePlateText: '1',
          mechanicLabel: 'Juan',
          jobs,
          notes: 'n',
        },
      }),
      'x',
    );
    expect(out).toHaveLength(20);
  });
});

describe('classifyWarning (con los mensajes reales de los resolutores)', () => {
  it.each([
    [
      openWorkOrderWarning({
        internalNumber: 'OT-7',
        status: WorkOrderStatus.DELIVERED,
      }),
      'WORK_ORDER',
    ],
    [
      openWorkOrderWarning({
        internalNumber: 'OT-7',
        status: WorkOrderStatus.DONE,
      }),
      'WORK_ORDER',
    ],
    [jobWarning({ id: 'j', name: 'Frenos', status: 'DONE' } as never), 'JOB'],
    [
      jobWarning({ id: 'j', name: 'Frenos', status: 'CANCELLED' } as never),
      'JOB',
    ],
    [
      `La ${formatPlate('1234BCD')} ya tiene una OT abierta (OT OT-3)`,
      'VEHICLE',
    ],
    ['La 7777 AA ya tiene una OT abierta (OT OT-3)', 'VEHICLE'],
    [
      'La matrícula 7777 AA no está dada de alta: la cita se creará con matrícula temporal',
      'VEHICLE',
    ],
    [
      'La matrícula 7777 AA no tiene el formato habitual: compruébala',
      'VEHICLE',
    ],
    [
      'No encuentro a ningún mecánico llamado «Pepe»: la cita queda sin mecánico',
      'MECHANIC',
    ],
    [
      'No encuentro a ningún mecánico llamado «Pepe»: se mantiene el actual',
      'MECHANIC',
    ],
    ['La cita ya la tiene asignada Juan', 'MECHANIC'],
    [DEFAULT_JOB_WARNING, 'DEFAULT_DURATION'],
    ['El taller está cerrado ese día.', 'SLOT'],
    ['Fuera del horario de trabajo (08:00–14:00).', 'SLOT'],
    ['Continúa después del descanso (14:00–15:00).', 'SLOT'],
    ['Termina al día siguiente: divídelo en varias visitas.', 'SLOT'],
    ['Juan no está: vacaciones.', 'SLOT'],
    ['Juan ya tiene OT-4 a esa hora.', 'SLOT'],
    ['Elevador 1 está ocupado con OT-4.', 'SLOT'],
    ['No queda ningún elevador libre a esa hora.', 'SLOT'],
    [
      'Ese día ya está completo: hay 8 h de trabajo y se pueden hacer 7 h.',
      'SLOT',
    ],
    [
      'Esa hora no existe por el cambio de hora: se ha adelantado una hora',
      'SLOT',
    ],
    ['La fecha de la cita ya ha pasado', 'SLOT'],
    ['La cita ya está a esa hora', 'SLOT'],
    ['La cita ya está ese día sin hora', 'SLOT'],
    ['El jueves no cabe', 'SLOT'],
  ])('«%s» → %s', (message, target) => {
    expect(classifyWarning(message as string)).toBe(target);
  });

  it.each([
    'Se parará el fichaje de la 1234 BCD',
    'Falta un nombre o un teléfono de contacto: no se podrá avisar al cliente',
    'Cualquier otra cosa',
  ])('un aviso sin clasificar no marca ningún dato: «%s»', (message) => {
    expect(classifyWarning(message)).toBeNull();
  });
});
