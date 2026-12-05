import { describe, expect, it } from 'vitest'
import { buildTodayBoard, isDayOnlyArrival } from '@/features/workflow/lib/today-board'
import type { ShopDay, ShopDayArrival, ShopDayVehicle } from '@/features/workflow/model/shop-day-types'
import { tvArrivalKey, tvArrivals } from '@/features/tv/lib/tv-arrivals'

function arrival(partial: Partial<ShopDayArrival>): ShopDayArrival {
  return {
    appointmentId: 'a1',
    status: 'SCHEDULED',
    title: 'Revisión',
    jobs: [],
    notes: null,
    startAt: null,
    plate: '1234ABC',
    vehicleLabel: null,
    customerName: null,
    customerPhone: null,
    workOrderId: null,
    isLate: false,
    slotIds: [],
    ...partial,
  }
}

function day(partial: Partial<ShopDay>): ShopDay {
  return { arrivals: [], arrivalsWithoutTime: [], vehicles: [], isWorkDay: true, ...partial } as unknown as ShopDay
}

const dayOnly = (id: string, workOrderId: string | null = null) =>
  arrival({ appointmentId: id, workOrderId, scheduledDate: '2026-12-05', timing: 'DAY_ONLY', durationMinutes: 90 })

describe('buildTodayBoard con llegadas sin hora', () => {
  it('pone las sin hora arriba, marcadas, y las con hora detrás por orden', () => {
    const board = buildTodayBoard(
      day({
        arrivals: [
          arrival({ appointmentId: 't2', startAt: '2026-12-05T11:00:00.000Z', timing: 'TIMED' }),
          arrival({ appointmentId: 't1', startAt: '2026-12-05T08:00:00.000Z', timing: 'TIMED' }),
        ],
        arrivalsWithoutTime: [dayOnly('d1')],
      }),
    )
    expect(board.arrivals.map((item) => item.key)).toEqual(['appointment:d1:sin-hora', 'appointment:t1', 'appointment:t2'])
    expect(isDayOnlyArrival(board.arrivals[0])).toBe(true)
    expect(board.arrivals[0].startAt).toBeNull()
    expect(isDayOnlyArrival(board.arrivals[1])).toBe(false)
  })

  it('una OT de una llegada sin hora no sale además como registrar entrada', () => {
    const vehicle = { workOrderId: 'wo1', status: 'OPEN', isOnSite: false, plannedSlot: null } as unknown as ShopDayVehicle
    const board = buildTodayBoard(day({ arrivalsWithoutTime: [dayOnly('d1', 'wo1')], vehicles: [vehicle] }))
    expect(board.arrivals).toHaveLength(1)
    expect(board.arrivals[0].kind).toBe('appointment')
  })

  it('sin arrivalsWithoutTime (respuesta antigua) no falla', () => {
    const board = buildTodayBoard({ arrivals: [], vehicles: [], isWorkDay: true } as unknown as ShopDay)
    expect(board.arrivals).toEqual([])
  })
})

describe('TV: llegadas', () => {
  it('las sin hora van primero (D-205) y su clave no choca con la de la misma cita con hora', () => {
    const timed = arrival({ appointmentId: 'a1', startAt: '2026-12-05T08:00:00.000Z', timing: 'TIMED' })
    const withoutTime = dayOnly('a1')
    const list = tvArrivals({ arrivals: [timed], arrivalsWithoutTime: [withoutTime] })
    expect(list).toEqual([withoutTime, timed])
    expect(tvArrivalKey(withoutTime)).not.toBe(tvArrivalKey(timed))
  })
})
