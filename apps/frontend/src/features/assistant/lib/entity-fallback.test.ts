import { describe, expect, it } from 'vitest'
import { actionEntities, completeEntities, fallbackEntities } from './entity-fallback'
import type { DraftAction, DraftEntity } from '@/features/assistant/model/types'

const make = (type: string, resolved: Record<string, unknown>, extra: Partial<DraftAction> = {}) =>
  ({ key: 'a1', type, status: 'READY', blockedReason: null, input: {}, resolved, doubts: [], warnings: [], result: null, error: null, ...extra }) as DraftAction

const labels = (action: DraftAction) => fallbackEntities(action).map((e) => [e.id, e.kind, e.label])

describe('fallbackEntities', () => {
  it('todos salen deducidos, sin posición y sin editar', () => {
    const entities = fallbackEntities(make('CLOCK_STOP', { workOrderLabel: 'OT-1038 · 1234 BCD' }))
    expect(entities).toEqual([
      { id: 'a1.workOrder', kind: 'WORK_ORDER', field: 'workOrderId', start: null, end: null, source: 'INFERRED', label: 'OT-1038 · 1234 BCD', status: 'OK', edited: false },
    ])
  })

  it('CLOCK_START: orden, trabajo con labor y notas', () => {
    expect(
      labels(make('CLOCK_START', { workOrderLabel: 'OT-1', workOrderServiceName: 'Frenos', workOrderServiceLaborName: 'Pastillas', notes: 'ojo' })),
    ).toEqual([
      ['a1.workOrder', 'WORK_ORDER', 'OT-1'],
      ['a1.job', 'JOB', 'Frenos · Pastillas'],
      ['a1.note', 'NOTE', 'ojo'],
    ])
  })

  it('ADD_LABOR: tiempo, tarifa («Sin tarifa» si no hay) y trabajo nuevo', () => {
    expect(labels(make('ADD_LABOR', { workOrderLabel: 'OT-1', newServiceName: 'Revisión', minutes: 180, rateSnapshot: null }))).toEqual([
      ['a1.workOrder', 'WORK_ORDER', 'OT-1'],
      ['a1.job', 'JOB', 'Revisión (nuevo)'],
      ['a1.minutes', 'DURATION', '3h 0min'],
      ['a1.rate', 'RATE', 'Sin tarifa'],
      ['a1.note', 'NOTE', 'Añadir nota'],
    ])
    const withRate = fallbackEntities(make('ADD_LABOR', { rateSnapshot: '45.5' })).find((e) => e.kind === 'RATE')
    expect(withRate?.label).toBe('45,5 €/h')
  })

  it('ADD_MATERIAL: material pendiente de pedir y cantidad con unidad', () => {
    expect(
      labels(make('ADD_MATERIAL', { workOrderLabel: 'OT-1', noService: true, isPlaceholder: true, placeholderLabel: 'Filtro', quantity: 2, unit: 'ud' })),
    ).toEqual([
      ['a1.workOrder', 'WORK_ORDER', 'OT-1'],
      ['a1.job', 'JOB', 'Sin trabajo concreto'],
      ['a1.material', 'MATERIAL', 'Filtro (pendiente de pedir)'],
      ['a1.quantity', 'QUANTITY', '2 ud'],
    ])
  })

  it('CREATE_WORK_ORDER: vehículo temporal, contacto y trabajos', () => {
    expect(
      labels(
        make('CREATE_WORK_ORDER', {
          vehiclePlateText: '1234 BCD',
          vehicleBrandText: 'Seat',
          customerContactName: 'Ana',
          customerContactPhone: '600111222',
          services: [{ name: 'Frenos', estimatedMinutes: 60 }],
        }),
      ),
    ).toEqual([
      ['a1.plate', 'PLATE', '1234 BCD · Seat (sin dar de alta)'],
      ['a1.person', 'PERSON', 'Ana'],
      ['a1.phone', 'PHONE', '600111222'],
      ['a1.jobs.0', 'JOB', 'Frenos'],
    ])
  })

  it('CREATE_APPOINTMENT: trabajos con duración, hueco, mecánico y notas', () => {
    const entities = labels(
      make('CREATE_APPOINTMENT', {
        vehicleLabel: '7958 BDD',
        jobs: [{ name: 'Cambio de aceite', minutes: 60 }],
        slot: { id: 's', startAt: '2026-12-07T08:00:00Z', dayLabel: 'lunes 7 dic', timeLabel: '09:00' },
        mechanicLabel: 'Marcos',
        notes: 'Traer llave',
      }),
    )
    expect(entities).toEqual([
      ['a1.plate', 'PLATE', '7958 BDD'],
      ['a1.jobs.0', 'JOB', 'Cambio de aceite'],
      ['a1.jobs.0.minutes', 'DURATION', '1h 0min'],
      ['a1.day', 'DAY', 'lunes 7 dic'],
      ['a1.time', 'TIME', '09:00'],
      ['a1.mechanic', 'MECHANIC', 'Marcos'],
      ['a1.note', 'NOTE', 'Traer llave'],
    ])
  })

  it('acciones sobre una cita: cita, hueco, estado y mecánico', () => {
    const appointment = { id: 'x', status: 'SCHEDULED', title: 't', plate: null, workOrderId: null, startAt: null, endAt: null, scheduledDate: null, label: 'Jueves 10:00 · 1234 BCD' }
    expect(labels(make('SET_APPOINTMENT_STATUS', { appointment, newStatus: 'CANCELLED' }))).toEqual([
      ['a1.appointment', 'APPOINTMENT', 'Jueves 10:00 · 1234 BCD'],
      ['a1.status', 'STATUS', 'Anular la cita'],
    ])
    expect(labels(make('ASSIGN_APPOINTMENT_MECHANIC', { appointment, mechanicLabel: 'Marcos' })).map((e) => e[1])).toEqual(['APPOINTMENT', 'MECHANIC'])
    expect(labels(make('RESCHEDULE_APPOINTMENT', { appointment })).map((e) => e[1])).toEqual(['APPOINTMENT', 'DAY', 'MECHANIC'])
    expect(labels(make('ADD_APPOINTMENT_JOBS', { appointment, jobs: [{ name: 'Frenos', minutes: 30 }] })).map((e) => e[1])).toEqual([
      'APPOINTMENT',
      'JOB',
      'DURATION',
    ])
  })

  it('un dato sin valor sale como duda si la hay y, si no, como fila vacía editable', () => {
    const doubtful = make('ADD_MATERIAL', {}, { doubts: [{ field: 'inventoryItemId', kind: 'MULTIPLE', options: [{ id: '1', label: 'A' }] }] })
    expect(fallbackEntities(doubtful).map((e) => [e.kind, e.status, e.label])).toEqual([
      ['JOB', 'OK', 'Falta trabajo'],
      ['MATERIAL', 'DOUBT', null],
      ['QUANTITY', 'OK', 'Falta cantidad'],
    ])
  })

  it('una acción que ya no se edita no trae filas vacías', () => {
    expect(fallbackEntities(make('ADD_MATERIAL', {}, { status: 'APPLIED' }))).toEqual([])
  })

  it('una duda CHOICE no marca duda', () => {
    const choice = make('CLOCK_STOP', { workOrderLabel: 'OT-1' }, { doubts: [{ field: 'workOrderId', kind: 'CHOICE', defaultOptionId: '1' }] })
    expect(fallbackEntities(choice)[0].status).toBe('OK')
  })

  it('un tipo desconocido no tiene datos', () => {
    expect(fallbackEntities(make('OTRA_COSA', { x: 1 }))).toEqual([])
  })
})

describe('actionEntities', () => {
  it('usa las del backend y, si faltan o vienen vacías, las deducidas', () => {
    const resolved = { workOrderLabel: 'OT-1' }
    const own = [{ id: 'a1.plate', kind: 'PLATE' as const, field: null, start: 0, end: 4, source: 'SAID' as const, label: '1234', status: 'OK' as const, edited: false }]
    expect(actionEntities(make('CLOCK_STOP', resolved, { entities: own }))).toEqual(own)
    expect(actionEntities(make('CLOCK_STOP', resolved, { entities: [] }))[0].id).toBe('a1.workOrder')
    expect(actionEntities(make('CLOCK_STOP', resolved))[0].source).toBe('INFERRED')
  })
})

const base = (id: string, kind: DraftEntity['kind'], label = 'x', over: Partial<DraftEntity> = {}): DraftEntity => ({
  id,
  kind,
  field: null,
  start: 0,
  end: 2,
  source: 'SAID',
  label,
  status: 'OK',
  edited: false,
  ...over,
})

describe('completeEntities (D-235)', () => {
  it('mano de obra sin tarifa del taller: añade «Sin tarifa» con aviso y «Añadir nota»', () => {
    const action = make('ADD_LABOR', { workOrderLabel: 'OT-1', serviceName: 'Frenos', minutes: 60 })
    const own = [base('a1.workOrder', 'WORK_ORDER'), base('a1.job', 'JOB'), base('a1.minutes', 'DURATION')]
    const merged = completeEntities(action, own)
    expect(merged.slice(0, 3)).toEqual(own)
    expect(merged.slice(3).map((e) => [e.id, e.label, e.status, e.source, e.empty])).toEqual([
      ['a1.rate', 'Sin tarifa', 'WARNING', 'INFERRED', true],
      ['a1.note', 'Añadir nota', 'OK', 'INFERRED', true],
    ])
  })

  it('no duplica lo que el backend ya trae (mismo id o misma familia)', () => {
    const action = make('ADD_LABOR', { workOrderLabel: 'OT-1', serviceName: 'Frenos', minutes: 60 })
    const own = [base('a1.plate', 'PLATE'), base('a1.job', 'JOB'), base('a1.minutes', 'DURATION'), base('a1.rate', 'RATE', 'Sin tarifa'), base('a1.note', 'NOTE')]
    expect(completeEntities(action, own)).toEqual(own)
  })

  it('notas del fichaje', () => {
    const action = make('CLOCK_START', { workOrderLabel: 'OT-1', workOrderServiceName: 'Frenos' })
    const merged = completeEntities(action, [base('a1.workOrder', 'WORK_ORDER'), base('a1.job', 'JOB')])
    expect(merged.map((e) => e.id)).toEqual(['a1.workOrder', 'a1.job', 'a1.note'])
  })

  it('cita nueva sin mecánico, sin notas y sin trabajos', () => {
    const action = make('CREATE_APPOINTMENT', { vehicleLabel: '7958 BDD' })
    const merged = completeEntities(action, [base('a1.plate', 'PLATE'), base('a1.day', 'DAY')])
    expect(merged.slice(2).map((e) => [e.id, e.label])).toEqual([
      ['a1.jobs', 'Falta trabajo'],
      ['a1.mechanic', 'Sin mecánico'],
      ['a1.note', 'Añadir nota'],
    ])
  })

  it('mover una cita identificada sin propuesta: «Sin mecánico» y «Falta día y hora»', () => {
    const appointment = { id: 'x', status: 'SCHEDULED', title: 't', plate: null, workOrderId: null, startAt: null, endAt: null, scheduledDate: null, label: 'Jueves' }
    const merged = completeEntities(make('RESCHEDULE_APPOINTMENT', { appointment }), [base('a1.appointment', 'APPOINTMENT')])
    expect(merged.map((e) => e.id)).toEqual(['a1.appointment', 'a1.day', 'a1.mechanic'])
  })

  it('la duda `jobs` (sin índice) saca la fila de trabajos en DOUBT, «Falta…»', () => {
    const action = make('CREATE_APPOINTMENT', { vehicleLabel: 'x' }, { status: 'NEEDS_INPUT', doubts: [{ field: 'jobs', kind: 'MISSING' }] })
    const jobs = completeEntities(action, [base('a1.plate', 'PLATE')]).find((e) => e.id === 'a1.jobs')
    expect(jobs).toMatchObject({ kind: 'JOB', status: 'DOUBT', label: null, source: 'INFERRED' })
  })

  it('crear OT sin trabajos: «Añadir trabajo»; añadir trabajos a una cita sin ninguno: «Falta trabajo»', () => {
    const wo = completeEntities(make('CREATE_WORK_ORDER', { vehicleLabel: 'x' }), [base('a1.plate', 'PLATE')])
    expect(wo.find((e) => e.kind === 'JOB')?.label).toBe('Añadir trabajo')
    const appointment = { id: 'x', status: 'SCHEDULED', title: 't', plate: null, workOrderId: null, startAt: null, endAt: null, scheduledDate: null, label: 'Jueves' }
    const add = completeEntities(make('ADD_APPOINTMENT_JOBS', { appointment }), [base('a1.appointment', 'APPOINTMENT')])
    expect(add.find((e) => e.kind === 'JOB')?.label).toBe('Falta trabajo')
  })

  it('material sin trabajo ni «sin trabajo concreto»: «Falta trabajo»', () => {
    const action = make('ADD_MATERIAL', { workOrderLabel: 'OT-1', materialLabel: 'Filtro', quantity: 2 })
    const merged = completeEntities(action, [base('a1.workOrder', 'WORK_ORDER'), base('a1.material', 'MATERIAL'), base('a1.quantity', 'QUANTITY')])
    expect(merged.slice(3).map((e) => [e.kind, e.label])).toEqual([['JOB', 'Falta trabajo']])
  })

  it('no añade filas a una acción que ya no se edita ni al fichaje que se para', () => {
    const own = [base('a1.workOrder', 'WORK_ORDER')]
    expect(completeEntities(make('ADD_LABOR', {}, { status: 'APPLIED' }), own)).toEqual(own)
    expect(completeEntities(make('CLOCK_STOP', {}), own)).toEqual(own)
  })

  it('sin las del backend es el catálogo entero', () => {
    expect(completeEntities(make('CLOCK_STOP', { workOrderLabel: 'OT-1' }), [])).toEqual(fallbackEntities(make('CLOCK_STOP', { workOrderLabel: 'OT-1' })))
  })
})
