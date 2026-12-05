import { describe, expect, it } from 'vitest'
import { doubtOfEntity, doubtPrompt, entitySlot } from './entity-doubt'
import type { ActionDoubt } from '@/features/assistant/model/types'

const action = (doubts: ActionDoubt[]) => ({ key: 'a1', doubts })

describe('entitySlot', () => {
  it('quita el prefijo de la acción', () => {
    expect(entitySlot({ key: 'a1' }, { id: 'a1.jobs.0.minutes' })).toBe('jobs.0.minutes')
  })
})

describe('doubtOfEntity', () => {
  it('une cada dato con su duda', () => {
    const slot: ActionDoubt = { field: 'slot', kind: 'MULTIPLE', options: [{ id: '1', label: 'a' }] }
    const minutes: ActionDoubt = { field: 'jobs[1].estimatedMinutes', kind: 'MISSING' }
    const a = action([slot, minutes])
    expect(doubtOfEntity(a, { id: 'a1.day' })).toBe(slot)
    expect(doubtOfEntity(a, { id: 'a1.time' })).toBe(slot)
    expect(doubtOfEntity(a, { id: 'a1.jobs.1.minutes' })).toBe(minutes)
    expect(doubtOfEntity(a, { id: 'a1.jobs.0.minutes' })).toBeNull()
    expect(doubtOfEntity(a, { id: 'a1.note' })).toBeNull()
    const jobs: ActionDoubt = { field: 'jobs', kind: 'MISSING' }
    expect(doubtOfEntity(action([jobs]), { id: 'a1.jobs' })).toBe(jobs)
  })

  it('una CHOICE no cuenta como duda', () => {
    expect(doubtOfEntity(action([{ field: 'workOrderId', kind: 'CHOICE' }]), { id: 'a1.workOrder' })).toBeNull()
  })
})

describe('doubtPrompt', () => {
  it('«Elige…» con opciones y «Falta…» sin ellas', () => {
    expect(doubtPrompt({ field: 'x', kind: 'MULTIPLE', options: [{ id: '1', label: 'a' }] })).toBe('Elige…')
    expect(doubtPrompt({ field: 'x', kind: 'MISSING' })).toBe('Falta…')
    expect(doubtPrompt(null)).toBe('Falta…')
  })
})
