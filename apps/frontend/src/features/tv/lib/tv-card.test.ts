import { describe, expect, it } from 'vitest'
import type { ShopDayVehicle } from '@/features/workflow/model/shop-day-types'
import { cardLines, isPlaceholderJob } from './tv-card'

type Job = ShopDayVehicle['jobs'][number]

function vehicle(jobs: Array<Partial<Job> & { id: string; name: string }>, title: string | null = 'Revisión'): ShopDayVehicle {
  return {
    title,
    runningTimer: null,
    plannedSlot: null,
    inspections: [],
    jobs: jobs.map((job) => ({ done: false, ...job })),
  } as unknown as ShopDayVehicle
}

describe('isPlaceholderJob (servicio principal sin nombre, D-312)', () => {
  it('reconoce el principal por el nombre vacío', () => {
    expect(isPlaceholderJob('')).toBe(true)
    expect(isPlaceholderJob('   ')).toBe(true)
  })

  it('ya no depende del literal «Servicio»', () => {
    expect(isPlaceholderJob('Servicio')).toBe(false)
    expect(isPlaceholderJob('Cambio de aceite')).toBe(false)
  })
})

describe('cardLines con el servicio principal', () => {
  it('con solo el principal sin nombre, la línea es la OT entera con su título', () => {
    const lines = cardLines(vehicle([{ id: 's-1', name: '' }]))
    expect(lines).toEqual([expect.objectContaining({ key: 's-1', kind: 'job', name: 'Revisión' })])
  })

  it('con un principal con nombre, se lista como un trabajo', () => {
    const lines = cardLines(vehicle([{ id: 's-1', name: 'Embrague' }]))
    expect(lines).toEqual([expect.objectContaining({ key: 's-1', kind: 'job', name: 'Embrague' })])
  })

  it('con varios servicios, el principal sin nombre no sale como línea en blanco', () => {
    const lines = cardLines(vehicle([{ id: 's-1', name: '' }, { id: 's-2', name: 'Frenos' }]))
    expect(lines.map((line) => line.key)).toEqual(['s-2'])
  })
})
