import { describe, expect, it } from 'vitest'
import { hasEntityEditor } from './entity-editable'
import { ENTITY_KINDS, entityKindInfo } from './entity-kinds'
import { fallbackEntities } from './entity-fallback'
import type { DraftAction, EntityKind } from '@/features/assistant/model/types'

/**
 * Catálogo de `buildEntities` (backend, `assistant-entities.ts`, `itemsOf`): qué `kind` puede emitir
 * cada tipo de acción. Si el backend añade un dato, este test obliga a darle un control.
 */
const EMITTED: Record<string, EntityKind[]> = {
  CLOCK_START: ['WORK_ORDER', 'PLATE', 'JOB', 'NOTE'],
  ADD_LABOR: ['WORK_ORDER', 'PLATE', 'JOB', 'DURATION', 'RATE', 'NOTE'],
  ADD_MATERIAL: ['WORK_ORDER', 'PLATE', 'JOB', 'MATERIAL', 'QUANTITY'],
  CREATE_WORK_ORDER: ['PLATE', 'PERSON', 'PHONE', 'JOB'],
  CREATE_APPOINTMENT: ['PLATE', 'PERSON', 'PHONE', 'JOB', 'DURATION', 'DAY', 'TIME', 'MECHANIC', 'NOTE'],
  RESCHEDULE_APPOINTMENT: ['APPOINTMENT', 'DAY', 'TIME', 'MECHANIC'],
  SET_APPOINTMENT_STATUS: ['APPOINTMENT', 'STATUS'],
  ADD_APPOINTMENT_JOBS: ['APPOINTMENT', 'JOB', 'DURATION'],
  ASSIGN_APPOINTMENT_MECHANIC: ['APPOINTMENT', 'MECHANIC'],
}

describe('contrato entities del backend', () => {
  it('cada tipo de dato que emite una acción tiene mapa de color y editor', () => {
    for (const [type, kinds] of Object.entries(EMITTED)) {
      for (const kind of kinds) {
        expect(ENTITY_KINDS[kind], `${type}/${kind} sin color`).toBeDefined()
        expect(hasEntityEditor({ type }, kind), `${type}/${kind} sin editor`).toBe(true)
      }
    }
  })

  it('el fichaje que se para es de solo lectura en todos sus datos', () => {
    for (const kind of ['WORK_ORDER', 'PLATE'] as const) expect(hasEntityEditor({ type: 'CLOCK_STOP' }, kind)).toBe(false)
  })

  it('los datos de respaldo (sin entities) son siempre editables y de un tipo conocido', () => {
    const resolved = {
      workOrderLabel: 'OT-1',
      workOrderServiceName: 'Frenos',
      serviceName: 'Frenos',
      minutes: 60,
      rateSnapshot: '40.00',
      note: 'n',
      notes: 'n',
      materialLabel: 'Filtro',
      quantity: 2,
      unit: 'UNIT',
      vehicleLabel: '1234 BCD',
      customerContactName: 'Ana',
      customerContactPhone: '600000000',
      jobs: [{ name: 'Aceite', estimatedMinutes: 30 }],
      services: [{ name: 'Aceite', estimatedMinutes: 30 }],
      slot: { startAt: '2026-12-07T09:00:00.000Z', label: 'lunes 9:00' },
      mechanicLabel: 'Pepe',
      appointment: { id: 'ap1', label: 'cita' },
      newStatus: 'CANCELLED',
    }
    for (const type of Object.keys(EMITTED)) {
      const action = { key: 'a1', type, status: 'READY', resolved, doubts: [], warnings: [] } as unknown as DraftAction
      for (const entity of fallbackEntities(action)) {
        expect(entityKindInfo(entity.kind).label, `${type}/${entity.kind}`).not.toBe('Dato')
        expect(hasEntityEditor(action, entity.kind), `${type}/${entity.kind} sin editor`).toBe(true)
        expect(entity.id.startsWith('a1.')).toBe(true)
      }
    }
  })
})
