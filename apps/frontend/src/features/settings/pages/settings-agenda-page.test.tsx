// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SettingsAgendaPage } from '@/features/settings/pages/settings-agenda-page'
import type { TenantSettings } from '@/features/settings/model/types'
import { badRequest, renderApp } from '@/test/render-app'

const getSettingsRequest = vi.fn()
const updateSettingsRequest = vi.fn()
vi.mock('@/features/settings/api/settings-api', () => ({
  getSettingsRequest: () => getSettingsRequest(),
  updateSettingsRequest: (...args: unknown[]) => updateSettingsRequest(...args),
}))
vi.mock('@/features/planning/hooks/use-planning', () => ({
  invalidatePlanning: async () => {},
  useCapacityResources: () => ({ data: { mechanics: [], bays: [] } }),
}))
vi.mock('@/features/planning/components/bays-manager', () => ({ BaysManager: () => null }))

const SETTINGS = {
  agendaMode: 'CAPACITY',
  weeklySchedule: {
    '1': [{ start: '08:00', end: '13:00' }, { start: '15:00', end: '18:00' }],
    '2': [{ start: '08:00', end: '13:00' }],
  },
  workdayStartTime: '08:00',
  workdayEndTime: '18:00',
  parallelCapacity: 2,
  slotMinutes: 15,
  autoPlanEnabled: true,
  breakPolicy: 'MOVE_TO_NEXT_SPAN',
  boardHideClosedAfterDays: 3,
  timeZone: 'Europe/Madrid',
} as unknown as TenantSettings

async function setup() {
  getSettingsRequest.mockResolvedValue(SETTINGS)
  const user = userEvent.setup()
  renderApp(<SettingsAgendaPage />)
  await screen.findByLabelText('Lunes tramo 1 inicio')
  return {
    user,
    mondayEnd: screen.getByLabelText('Lunes tramo 1 fin'),
    mondayStart2: screen.getByLabelText('Lunes tramo 2 inicio'),
    parallel: screen.getByLabelText(/Trabajos a la vez/),
    submit: () => user.click(screen.getByRole('button', { name: 'Guardar cambios' })),
  }
}

async function setTime(user: ReturnType<typeof userEvent.setup>, input: HTMLElement, value: string) {
  await user.clear(input)
  await user.type(input, value)
}

beforeEach(() => {
  getSettingsRequest.mockReset()
  updateSettingsRequest.mockReset()
})

describe('SettingsAgendaPage (T-0061)', () => {
  it('fin anterior al inicio: error al salir del tramo, en el fin y dentro del día', async () => {
    const { user, mondayEnd } = await setup()
    await setTime(user, mondayEnd, '07:00')
    await user.tab()
    expect(await screen.findByText('Tramo 1: La hora de fin debe ser posterior a la de inicio')).toBeInTheDocument()
    expect(mondayEnd).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Martes tramo 1 fin')).not.toHaveAttribute('aria-invalid')
  })

  it('solape: el error cae en el inicio del tramo que empieza dentro de otro', async () => {
    const { user, mondayStart2 } = await setup()
    await setTime(user, mondayStart2, '12:00')
    await user.tab()
    expect(await screen.findByText('Tramo 2: Se solapa con otro tramo')).toBeInTheDocument()
    expect(mondayStart2).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Lunes tramo 1 inicio')).not.toHaveAttribute('aria-invalid')
  })

  it('enviar con el horario mal: foco en el primer campo con error y no se envía', async () => {
    const { user, mondayEnd, submit } = await setup()
    await setTime(user, mondayEnd, '07:00')
    await submit()
    await waitFor(() => expect(mondayEnd).toHaveFocus())
    expect(updateSettingsRequest).not.toHaveBeenCalled()
  })

  it('trabajos a la vez fuera de rango: error en su campo', async () => {
    const { user, parallel, submit } = await setup()
    await user.clear(parallel)
    await user.type(parallel, '99')
    await user.tab()
    expect(await screen.findByText('Máximo 50')).toBeInTheDocument()
    await submit()
    expect(updateSettingsRequest).not.toHaveBeenCalled()
  })

  it('un 400 con errors[{field:"weeklySchedule.1.0.end"}] acaba en el campo de su tramo, no en el banner', async () => {
    updateSettingsRequest.mockRejectedValue(badRequest([{ field: 'weeklySchedule.1.0.end', message: 'Fin no válido' }]))
    const { mondayEnd, submit } = await setup()
    await submit()
    expect(await screen.findByText('Tramo 1: Fin no válido')).toBeInTheDocument()
    expect(mondayEnd).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('un campo desconocido del servidor va al banner', async () => {
    updateSettingsRequest.mockRejectedValue(badRequest([{ field: 'tenantId', message: 'No permitido' }]))
    const { submit } = await setup()
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('No permitido')
  })

  it('guardar bien envía el horario con los tramos y sale «Guardado»', async () => {
    updateSettingsRequest.mockResolvedValue(SETTINGS)
    const { submit } = await setup()
    await submit()
    await waitFor(() => expect(updateSettingsRequest).toHaveBeenCalledTimes(1))
    const body = updateSettingsRequest.mock.calls[0][0]
    expect(body.weeklySchedule['1']).toHaveLength(2)
    expect(body).toMatchObject({ parallelCapacity: 2, slotMinutes: 15, agendaMode: 'CAPACITY' })
    expect(await screen.findByText('Guardado')).toBeInTheDocument()
  })
})
