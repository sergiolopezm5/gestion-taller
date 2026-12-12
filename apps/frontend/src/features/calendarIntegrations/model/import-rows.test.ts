import { describe, expect, it } from 'vitest'
import {
  IMPORT_CHOICE_OPTIONS,
  initialRowState,
  isSelectable,
  toApplyRow,
  withChecked,
  withChoice,
} from '@/features/calendarIntegrations/model/import-rows'
import type { CalendarImportPreviewRow } from '@/features/calendarIntegrations/model/types'

function row(overrides: Partial<CalendarImportPreviewRow> = {}): CalendarImportPreviewRow {
  return {
    key: 'uid-1@2026-11-20T09:00:00.000Z',
    uid: 'uid-1',
    calendarName: 'Archivo .ics',
    title: 'Seat León 1234 BCD aceite',
    description: null,
    location: null,
    startAt: '2026-11-20T09:00:00.000Z',
    endAt: '2026-11-20T10:00:00.000Z',
    allDay: false,
    isRecurring: false,
    isPast: false,
    alreadyImported: false,
    importedReason: null,
    movedFrom: null,
    possibleDuplicateOf: null,
    suggestion: { kind: 'APPOINTMENT', eventType: 'WORK', blocksCapacity: false, confidence: 'high' },
    plate: '1234BCD',
    phone: null,
    vehicle: null,
    customer: null,
    ...overrides,
  }
}

const duplicate = {
  id: 'apt-1',
  kind: 'APPOINTMENT' as const,
  title: 'Revisión Seat',
  startAt: '2026-11-20T09:10:00.000Z',
  plate: '1234-BCD',
}

describe('initialRowState', () => {
  it('marks new rows and keeps the suggested type', () => {
    expect(initialRowState(row())).toMatchObject({ checked: true, choice: 'APPOINTMENT', plateText: '1234BCD' })
    const medical = row({ suggestion: { kind: 'EVENT', eventType: 'MEDICAL', blocksCapacity: false, confidence: 'high' } })
    expect(initialRowState(medical)).toMatchObject({ checked: true, choice: 'EVENT:MEDICAL' })
  })

  it('leaves already imported rows (same key, moved or legacy) unchecked and unselectable', () => {
    for (const importedReason of ['SAME', 'MOVED', 'LEGACY'] as const) {
      const imported = row({ alreadyImported: true, importedReason })
      expect(isSelectable(imported)).toBe(false)
      expect(initialRowState(imported).checked).toBe(false)
      expect(withChecked(imported, initialRowState(imported), true).checked).toBe(false)
    }
  })

  it('leaves possible duplicates unchecked but lets the user check them', () => {
    const possible = row({ possibleDuplicateOf: duplicate })
    const state = initialRowState(possible)
    expect(state.checked).toBe(false)
    expect(isSelectable(possible)).toBe(true)
    expect(withChecked(possible, state, true).checked).toBe(true)
  })

  it('no longer offers «No importar» as a type', () => {
    expect(IMPORT_CHOICE_OPTIONS.map((option) => option.label)).not.toContain('No importar')
  })
})

describe('toApplyRow', () => {
  it('only sends checked rows', () => {
    const base = row()
    const state = initialRowState(base)
    expect(toApplyRow(base, state)).not.toBeNull()
    expect(toApplyRow(base, withChecked(base, state, false))).toBeNull()
    expect(toApplyRow(row({ possibleDuplicateOf: duplicate }), initialRowState(row({ possibleDuplicateOf: duplicate })))).toBeNull()
  })

  it('never sends already imported rows, even if the state says checked', () => {
    const imported = row({ alreadyImported: true, importedReason: 'MOVED', movedFrom: '2026-11-20T08:00:00.000Z' })
    expect(toApplyRow(imported, { ...initialRowState(imported), checked: true })).toBeNull()
  })

  it('sends the type chosen and whether the occurrence is recurring', () => {
    const recurring = row({ isRecurring: true })
    const asEvent = withChoice(initialRowState(recurring), 'EVENT:CLOSURE')
    expect(toApplyRow(recurring, asEvent)).toMatchObject({
      key: recurring.key,
      uid: 'uid-1',
      kind: 'EVENT',
      eventType: 'CLOSURE',
      blocksCapacity: true,
      isRecurring: true,
    })
    expect(toApplyRow(row(), initialRowState(row()))).toMatchObject({ kind: 'APPOINTMENT', plateText: '1234BCD', isRecurring: false })
  })

  it('keeps the vehicle when the plate still matches it', () => {
    const withVehicle = row({ vehicle: { id: 'veh-1', plate: '1234-BCD', label: 'Seat León', customerId: 'cus-1' } })
    expect(toApplyRow(withVehicle, initialRowState(withVehicle))).toMatchObject({
      vehicleId: 'veh-1',
      customerId: 'cus-1',
      plateText: null,
    })
  })
})
