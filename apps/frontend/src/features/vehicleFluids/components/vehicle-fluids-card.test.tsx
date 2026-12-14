// @vitest-environment jsdom
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { VehicleFluidsCard } from '@/features/vehicleFluids/components/vehicle-fluids-card'
import type {
  IadaOption,
  SavedFluidProfile,
  VehicleFluidsList,
} from '@/features/vehicleFluids/model/types'
import {
  ac,
  auto,
  brake,
  castrolProfile,
  coolant,
  grease,
  iadaProfile,
  manual,
  oil,
  profile,
  steering,
  variants,
  component,
} from '@/features/vehicleFluids/testing/fixtures'
import { ApiError } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'
import { newTestClient, renderApp } from '@/test/render-app'

const api = vi.hoisted(() => ({
  getVehicleFluidsRequest: vi.fn(),
  lookupFluidsRequest: vi.fn(),
  selectFluidsRequest: vi.fn(),
  selectIadaTypeRequest: vi.fn(),
  getIadaMakesRequest: vi.fn(),
  getIadaModelsRequest: vi.fn(),
  getIadaTypesRequest: vi.fn(),
}))
vi.mock('@/features/vehicleFluids/api/vehicle-fluids-api', () => api)

const auth = vi.hoisted(() => ({ role: 'MECHANIC' as string }))
vi.mock('@/features/auth/model/auth-store', () => ({
  useAuth: () => ({ user: { id: 'u1', tenantId: 't1', role: auth.role } }),
}))

const PLATE = '1234BCD'
const list = (profiles: SavedFluidProfile[], enabled = true): VehicleFluidsList => ({ enabled, profiles })
const matched = (p: SavedFluidProfile = castrolProfile) => ({
  status: 'OK' as const,
  profile: p,
  iada: { status: 'MATCHED' as const, profile: iadaProfile },
})

function setup(initial: VehicleFluidsList, plate: string | null = PLATE) {
  api.getVehicleFluidsRequest.mockResolvedValue(initial)
  const client = newTestClient()
  const user = userEvent.setup()
  const view = renderApp(<VehicleFluidsCard plate={plate} />, client)
  return { ...view, user, client }
}

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset())
  auth.role = 'MECHANIC'
})

describe('VehicleFluidsCard · estados', () => {
  it('sin matrícula válida no pinta nada ni pide nada', () => {
    const { container } = setup(list([]), 'ABC')
    expect(container.querySelector('[data-testid="vehicle-fluids-card"]')).toBeNull()
    expect(api.getVehicleFluidsRequest).not.toHaveBeenCalled()
  })

  it('enabled:false sin perfiles: oculta', async () => {
    const { container } = setup(list([], false))
    await waitFor(() => expect(api.getVehicleFluidsRequest).toHaveBeenCalledWith(PLATE))
    expect(container.querySelector('[data-testid="vehicle-fluids-card"]')).toBeNull()
    expect(screen.queryByText('Consultar fluidos')).toBeNull()
  })

  it('normaliza la matrícula antes de pedir (con espacios y minúsculas)', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue(list([]))
    renderApp(<VehicleFluidsCard plate="1234 bcd" />)
    await screen.findByTestId('fluids-empty')
    expect(api.getVehicleFluidsRequest).toHaveBeenCalledWith('1234BCD')
  })

  it('vacío: botón «Consultar fluidos» y no consulta solo (cupo)', async () => {
    setup(list([]))
    expect(await screen.findByRole('button', { name: 'Consultar fluidos' })).toBeEnabled()
    expect(api.lookupFluidsRequest).not.toHaveBeenCalled()
  })

  it('consultando: botón deshabilitado y texto de carga', async () => {
    let release!: (value: unknown) => void
    api.lookupFluidsRequest.mockReturnValue(new Promise((resolve) => (release = resolve)))
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar fluidos' }))
    expect(await screen.findByText('Consultando fluidos…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Consultar fluidos' })).toBeDisabled()
    await act(async () => release({ status: 'DISABLED' }))
  })

  it('error al cargar la lista: mensaje y «Reintentar»', async () => {
    api.getVehicleFluidsRequest.mockRejectedValueOnce(new ApiError('Servidor caído', 500))
    api.getVehicleFluidsRequest.mockResolvedValueOnce(list([]))
    const user = userEvent.setup()
    renderApp(<VehicleFluidsCard plate={PLATE} />)
    expect(await screen.findByText(/No se pudieron cargar los fluidos/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByTestId('fluids-empty')).toBeInTheDocument()
  })

  it.each(['UNAVAILABLE', 'NOT_FOUND'] as const)(
    '%s: aviso con enlaces a los buscadores de `tried` (nueva pestaña, noopener)',
    async (status) => {
      api.lookupFluidsRequest.mockResolvedValue({ status, tried: ['CASTROL', 'TOTALENERGIES'] })
      const { user } = setup(list([]))
      await user.click(await screen.findByRole('button', { name: 'Consultar fluidos' }))
      const notice = await screen.findByTestId('fluids-unavailable')
      const links = within(notice).getAllByRole('link')
      expect(links.map((l) => l.textContent)).toEqual([
        'Abrir buscador de Castrol',
        'Abrir buscador de TotalEnergies',
      ])
      expect(links[0]).toHaveAttribute('href', expect.stringContaining('castrol.com'))
      expect(links[1]).toHaveAttribute('href', expect.stringContaining('totalenergies.es'))
      for (const link of links) {
        expect(link).toHaveAttribute('target', '_blank')
        expect(link.getAttribute('rel')).toContain('noopener')
      }
      expect(api.selectFluidsRequest).not.toHaveBeenCalled()
    },
  )

  it('429: «Inténtalo en N min» y sin botón', async () => {
    api.lookupFluidsRequest.mockRejectedValue(
      new ApiError('Too many', 429, { code: 'FLUIDS_RATE_LIMITED', retryAfterSeconds: 600 }),
    )
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar fluidos' }))
    expect(await screen.findByText(/Inténtalo en 10 min/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Consultar fluidos' })).toBeNull()
  })

  it('429 con perfil guardado: desaparecen «Actualizar» y «Elegir en IADA»', async () => {
    api.lookupFluidsRequest.mockRejectedValue(new ApiError('Too many', 429, { retryAfterSeconds: 90 }))
    const { user } = setup(list([castrolProfile]))
    await user.click(await screen.findByTestId('fluids-refresh'))
    expect(await screen.findByText(/Inténtalo en 2 min/)).toBeInTheDocument()
    expect(screen.queryByTestId('fluids-refresh')).toBeNull()
    expect(screen.queryByTestId('fluids-pick-iada')).toBeNull()
  })

  it('400 caducado: repite el lookup una sola vez y, si vuelve a fallar, avisa', async () => {
    const stale = new ApiError('Caducado', 400, { code: 'FLUIDS_VARIANT_NOT_VERIFIED' })
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants: [variants[0]] })
    api.selectFluidsRequest.mockRejectedValue(stale)
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar fluidos' }))
    expect(await screen.findByTestId('fluids-stale')).toBeInTheDocument()
    expect(api.lookupFluidsRequest).toHaveBeenCalledTimes(2)
    expect(api.selectFluidsRequest).toHaveBeenCalledTimes(2)
    // El lookup repetido conserva la fuente.
    expect(api.lookupFluidsRequest).toHaveBeenLastCalledWith({ plate: PLATE, source: 'CASTROL' })
  })

  it('400 caducado que se arregla al repetir: termina con el perfil', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants: [variants[0]] })
    api.selectFluidsRequest
      .mockRejectedValueOnce(new ApiError('Caducado', 400, { code: 'FLUIDS_VARIANT_NOT_VERIFIED' }))
      .mockResolvedValueOnce(matched())
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar fluidos' }))
    await waitFor(() => expect(api.selectFluidsRequest).toHaveBeenCalledTimes(2))
    expect(screen.queryByTestId('fluids-stale')).toBeNull()
  })

  it('un error cualquiera (500) se muestra', async () => {
    api.lookupFluidsRequest.mockRejectedValue(new ApiError('Boom interno', 500))
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar fluidos' }))
    expect(await screen.findByText('Boom interno')).toBeInTheDocument()
  })

  it('DISABLED en el lookup: refresca la lista (la tarjeta se oculta si queda apagada)', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'DISABLED' })
    const { user, container } = setup(list([]))
    const consult = await screen.findByRole('button', { name: 'Consultar fluidos' })
    api.getVehicleFluidsRequest.mockResolvedValue(list([], false))
    await user.click(consult)
    await waitFor(() => expect(api.getVehicleFluidsRequest).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(container.querySelector('[data-testid="vehicle-fluids-card"]')).toBeNull())
  })
})

describe('VehicleFluidsCard · flujos', () => {
  it('1 variante: select automático sin diálogo; luego refresca la lista', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants: [variants[0]] })
    api.selectFluidsRequest.mockResolvedValue(matched())
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar fluidos' }))
    await waitFor(() =>
      expect(api.selectFluidsRequest).toHaveBeenCalledWith({ plate: PLATE, source: 'CASTROL', sourceVehicleId: 'v1' }),
    )
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(api.getVehicleFluidsRequest).toHaveBeenCalledTimes(2))
  })

  it('varias variantes → diálogo → select con MATCHED (sin más diálogos)', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants })
    api.selectFluidsRequest.mockResolvedValue(matched())
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar fluidos' }))
    const dialog = await screen.findByRole('dialog')
    expect(api.selectFluidsRequest).not.toHaveBeenCalled()
    const submit = within(dialog).getByRole('button', { name: 'Ver fluidos' })
    expect(submit).toBeDisabled()
    await user.click(within(dialog).getByRole('radio', { name: variants[1].label }))
    await user.click(submit)
    await waitFor(() =>
      expect(api.selectFluidsRequest).toHaveBeenCalledWith({ plate: PLATE, source: 'CASTROL', sourceVehicleId: 'v2' }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.selectIadaTypeRequest).not.toHaveBeenCalled()
  })

  it('cancelar el diálogo de variantes no llama a select', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants })
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar fluidos' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.selectFluidsRequest).not.toHaveBeenCalled()
  })

  it('AMBIGUOUS: elegir candidato → iada/select con su typeId', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants: [variants[0]] })
    api.selectFluidsRequest.mockResolvedValue({
      status: 'OK',
      profile: castrolProfile,
      iada: {
        status: 'AMBIGUOUS',
        candidates: [
          { typeId: 't1', label: 'Seat León 1.6 TDI 90', make: 'SEAT', model: 'León', type: '1.6 TDI' },
          { typeId: 't2', label: 'Seat León 1.6 TDI 105', make: 'SEAT', model: 'León', type: '1.6 TDI' },
        ],
      },
    })
    api.selectIadaTypeRequest.mockResolvedValue({ status: 'OK', profile: iadaProfile })
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar fluidos' }))
    const dialog = await screen.findByRole('dialog')
    const submit = within(dialog).getByRole('button', { name: 'Ver capacidades' })
    expect(submit).toBeDisabled()
    await user.click(within(dialog).getByRole('radio', { name: 'Seat León 1.6 TDI 105' }))
    await user.click(submit)
    await waitFor(() => expect(api.selectIadaTypeRequest).toHaveBeenCalledWith({ plate: PLATE, typeId: 't2' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('NONE: cascada marca → modelo → tipo con la marca preseleccionada → iada/select', async () => {
    const make: IadaOption = { id: 'm1', label: 'SEAT', name: 'SEAT' }
    const other: IadaOption = { id: 'm2', label: 'AUDI', name: 'AUDI' }
    api.getIadaMakesRequest.mockResolvedValue({ status: 'OK', items: [other, make] })
    api.getIadaModelsRequest.mockResolvedValue({
      status: 'OK',
      items: [
        { id: 'mo1', label: 'Ibiza', name: 'Ibiza' },
        { id: 'mo2', label: 'León', name: 'León' },
      ],
    })
    api.getIadaTypesRequest.mockResolvedValue({ status: 'OK', items: [{ id: 'ty9', label: '1.6 TDI 105 CV', name: '1.6' }] })
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants: [variants[0]] })
    api.selectFluidsRequest.mockResolvedValue({
      status: 'OK',
      profile: castrolProfile,
      iada: {
        status: 'NONE',
        preselect: { makeId: 'm1', make: 'SEAT', models: [{ modelId: 'mo2', label: 'León' }] },
      },
    })
    api.selectIadaTypeRequest.mockResolvedValue({ status: 'OK', profile: iadaProfile })
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar fluidos' }))
    const dialog = await screen.findByRole('dialog')
    // Marca preseleccionada: el selector ya muestra SEAT y aparece el de modelo.
    await within(dialog).findByRole('button', { name: /SEAT/ })
    expect(api.getIadaModelsRequest).toHaveBeenCalledWith('m1')
    const submit = within(dialog).getByRole('button', { name: 'Ver capacidades' })
    expect(submit).toBeDisabled()

    await waitFor(() => expect(within(dialog).getByRole('button', { name: /Elige el modelo/ })).toBeEnabled())
    await user.click(within(dialog).getByRole('button', { name: /Elige el modelo/ }))
    await user.click(await screen.findByRole('button', { name: 'León' }))
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /Elige el tipo/ })).toBeEnabled())
    await user.click(within(dialog).getByRole('button', { name: /Elige el tipo/ }))
    await user.click(await screen.findByRole('button', { name: '1.6 TDI 105 CV' }))
    await waitFor(() => expect(submit).toBeEnabled())
    await user.click(submit)
    await waitFor(() => expect(api.selectIadaTypeRequest).toHaveBeenCalledWith({ plate: PLATE, typeId: 'ty9' }))
  })

  it('iada UNAVAILABLE tras el select: aviso con enlace a IADA', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants: [variants[0]] })
    api.selectFluidsRequest.mockResolvedValue({
      status: 'OK',
      profile: castrolProfile,
      iada: { status: 'UNAVAILABLE' },
    })
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar fluidos' }))
    const notice = await screen.findByTestId('fluids-iada-unavailable')
    expect(within(notice).getByRole('link')).toHaveAttribute('href', expect.stringContaining('iada.es'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('select UNAVAILABLE (fuente caída tras elegir): aviso de no disponible con la fuente', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'TOTALENERGIES', variants: [variants[0]] })
    api.selectFluidsRequest.mockResolvedValue({ status: 'UNAVAILABLE' })
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar fluidos' }))
    const notice = await screen.findByTestId('fluids-unavailable')
    expect(within(notice).getByRole('link')).toHaveTextContent('TotalEnergies')
  })

  it('lookup OK sin variantes: aviso de no disponible, nunca select', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants: [] })
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar fluidos' }))
    expect(await screen.findByTestId('fluids-unavailable')).toBeInTheDocument()
    expect(api.selectFluidsRequest).not.toHaveBeenCalled()
  })

  it('«Elegir en IADA» abre la cascada vacía; IADA caída en la lista avisa y bloquea', async () => {
    api.getIadaMakesRequest.mockResolvedValue({ status: 'UNAVAILABLE' })
    const { user } = setup(list([castrolProfile]))
    await user.click(await screen.findByTestId('fluids-pick-iada'))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByTestId('fluids-iada-list-unavailable')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Ver capacidades' })).toBeDisabled()
    expect(api.lookupFluidsRequest).not.toHaveBeenCalled()
  })

  it('FLUIDS_IADA_NOT_VERIFIED: purga las listas de IADA (D-423) y repite el lookup', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants })
    api.selectIadaTypeRequest.mockRejectedValue(new ApiError('No verificado', 400, { code: 'FLUIDS_IADA_NOT_VERIFIED' }))
    api.selectFluidsRequest.mockResolvedValue({
      status: 'OK',
      profile: castrolProfile,
      iada: {
        status: 'AMBIGUOUS',
        candidates: [{ typeId: 't1', label: 'Candidato A', make: 'S', model: 'L', type: 'T' }],
      },
    })
    const { user, client } = setup(list([]))
    // Listas cacheadas con ids que van a caducar.
    client.setQueryData(queryKeys.fluidsIadaMakes, { status: 'OK', items: [] })
    client.setQueryData(queryKeys.fluidsIadaModels('m1'), { status: 'OK', items: [] })
    client.setQueryData(queryKeys.fluidsIadaTypes('mo1'), { status: 'OK', items: [] })
    client.setQueryData(queryKeys.vehicleFluids('OTRA'), list([]))

    await user.click(await screen.findByRole('button', { name: 'Consultar fluidos' }))
    let dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('radio', { name: variants[0].label }))
    await user.click(within(dialog).getByRole('button', { name: 'Ver fluidos' }))
    dialog = await screen.findByRole('dialog', { name: /IADA/ })
    await user.click(within(dialog).getByRole('radio', { name: 'Candidato A' }))
    await user.click(within(dialog).getByRole('button', { name: 'Ver capacidades' }))

    await waitFor(() => expect(api.lookupFluidsRequest).toHaveBeenCalledTimes(2))
    expect(api.lookupFluidsRequest).toHaveBeenLastCalledWith({ plate: PLATE, source: undefined })
    expect(client.getQueryData(queryKeys.fluidsIadaMakes)).toBeUndefined()
    expect(client.getQueryData(queryKeys.fluidsIadaModels('m1'))).toBeUndefined()
    expect(client.getQueryData(queryKeys.fluidsIadaTypes('mo1'))).toBeUndefined()
    // Solo se purga IADA: lo demás sigue en caché.
    expect(client.getQueryData(queryKeys.vehicleFluids('OTRA'))).toBeDefined()
  })
})

describe('VehicleFluidsCard · permisos y función apagada', () => {
  it('enabled:false con perfil guardado: se ve el perfil sin «Actualizar» ni «Elegir en IADA»', async () => {
    setup(list([castrolProfile], false))
    expect(await screen.findByTestId('fluids-result')).toBeInTheDocument()
    expect(screen.queryByTestId('fluids-refresh')).toBeNull()
    expect(screen.queryByTestId('fluids-pick-iada')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Consultar fluidos' })).toBeNull()
  })

  it('ADMINISTRATION con enabled:true y perfil: solo ve, sin botones', async () => {
    auth.role = 'ADMINISTRATION'
    setup(list([castrolProfile], true))
    expect(await screen.findByTestId('fluids-result')).toBeInTheDocument()
    expect(screen.queryByTestId('fluids-refresh')).toBeNull()
    expect(screen.queryByTestId('fluids-pick-iada')).toBeNull()
  })

  it('ADMINISTRATION con enabled:true y sin perfil: no hay tarjeta', async () => {
    auth.role = 'ADMINISTRATION'
    const { container } = setup(list([], true))
    await waitFor(() => expect(api.getVehicleFluidsRequest).toHaveBeenCalled())
    expect(container.querySelector('[data-testid="vehicle-fluids-card"]')).toBeNull()
  })

  it.each(['SUPERADMIN', 'ADMIN', 'RECEPTIONIST', 'MECHANIC'])('%s con enabled:true ve los botones', async (role) => {
    auth.role = role
    setup(list([castrolProfile], true))
    expect(await screen.findByTestId('fluids-refresh')).toBeEnabled()
    expect(screen.getByTestId('fluids-pick-iada')).toHaveTextContent('Elegir en IADA')
  })

  it('con perfil de IADA el botón dice «Cambiar en IADA»', async () => {
    setup(list([castrolProfile, iadaProfile], true))
    expect(await screen.findByTestId('fluids-pick-iada')).toHaveTextContent('Cambiar en IADA')
  })

  it('«Actualizar» repite el lookup (acción del usuario)', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'UNAVAILABLE', tried: ['CASTROL'] })
    const { user } = setup(list([castrolProfile]))
    await user.click(await screen.findByTestId('fluids-refresh'))
    await waitFor(() => expect(api.lookupFluidsRequest).toHaveBeenCalledWith({ plate: PLATE, source: undefined }))
  })
})

describe('VehicleFluidsCard · resultado', () => {
  it('agrupa por kind en el orden del taller y deja «Otros» al final', async () => {
    setup(
      list([profile('CASTROL', [grease, steering, brake, auto, manual, ac, coolant, oil])]),
    )
    await screen.findByTestId('fluids-result')
    const order = screen
      .getAllByTestId(/^fluid-group-/)
      .map((el) => el.getAttribute('data-testid')?.replace('fluid-group-', ''))
    expect(order).toEqual([
      'ENGINE_OIL',
      'COOLANT',
      'MANUAL_GEARBOX',
      'AUTO_GEARBOX',
      'BRAKE',
      'POWER_STEERING',
      'OTHERS',
    ])
    // En «Otros» cada fila se titula con su etiqueta.
    const others = screen.getByTestId('fluid-group-OTHERS')
    expect(within(others).getByText('Grasa de rótulas')).toBeInTheDocument()
    expect(within(others).getByText('Aire acondicionado')).toBeInTheDocument()
  })

  it('Castrol e IADA con el mismo kind: salen las dos filas con su insignia', async () => {
    setup(list([castrolProfile, iadaProfile]))
    const group = await screen.findByTestId('fluid-group-ENGINE_OIL')
    const rows = within(group).getAllByTestId('fluid-entry-ENGINE_OIL')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByText('Castrol')).toBeInTheDocument()
    expect(within(rows[1]).getByText('IADA')).toBeInTheDocument()
    expect(within(rows[0]).getByText('4,3 L')).toBeInTheDocument()
    expect(within(rows[1]).getByText('4,5 L')).toBeInTheDocument()
  })

  it('con una sola fuente no hay insignia; pinta capacidad, productos con nota, intervalo y notas', async () => {
    setup(list([castrolProfile]))
    const row = await screen.findByTestId('fluid-entry-ENGINE_OIL')
    expect(within(row).queryByText('Castrol')).toBeNull()
    expect(within(row).getByText('4,3 L')).toBeInTheDocument()
    expect(within(row).getByText(/Castrol EDGE 5W-30 LL/)).toBeInTheDocument()
    expect(within(row).getByText(/Recomendado/)).toBeInTheDocument()
    expect(within(row).getByText('Castrol MAGNATEC 5W-30')).toBeInTheDocument()
    expect(within(row).getByText('Cambio: 15.000 km o 1 año')).toBeInTheDocument()
    expect(within(row).getByText('Con filtro incluido')).toBeInTheDocument()
  })

  it('«consultado el …» por fuente y etiqueta del vehículo', async () => {
    setup(list([castrolProfile, iadaProfile]))
    const consulted = await screen.findByTestId('fluids-consulted')
    expect(consulted).toHaveTextContent('Castrol: consultado el 10/12/2026')
    expect(consulted).toHaveTextContent('IADA: consultado el 10/12/2026')
    expect(screen.getByTestId('fluids-vehicle-label')).toHaveTextContent('Seat León 1.6 (CASTROL)')
  })

  it('componente sin capacidad: «Sin dato»', async () => {
    setup(list([profile('CASTROL', [component({ kind: 'COOLANT', capacityText: '' })])]))
    expect(await screen.findByText('Sin dato')).toBeInTheDocument()
  })

  it('el filtro solo sale con 5 o más filas y filtra por texto, con aviso si no hay coincidencias', async () => {
    const { unmount } = setup(list([profile('CASTROL', [oil, coolant])]))
    await screen.findByTestId('fluids-result')
    expect(screen.queryByLabelText('Filtrar fluidos')).toBeNull()
    unmount()

    api.getVehicleFluidsRequest.mockResolvedValue(list([profile('CASTROL', [oil, coolant, manual, brake, steering])]))
    const user2 = userEvent.setup()
    renderApp(<VehicleFluidsCard plate={PLATE} />)
    const filter = await screen.findByLabelText('Filtrar fluidos')
    await user2.type(filter, 'magnatec')
    expect(screen.getAllByTestId(/^fluid-entry-/)).toHaveLength(1)
    await user2.clear(filter)
    await user2.type(filter, 'zzzz')
    expect(await screen.findByTestId('fluids-no-match')).toBeInTheDocument()
  })

  it('texto malicioso de terceros se pinta como texto: no hay img ni script en el DOM', async () => {
    const evil = '<img src=x onerror=alert(1)>'
    const bad = profile(
      'IADA',
      [
        component({
          kind: 'ENGINE_OIL',
          label: evil,
          capacityText: evil,
          interval: evil,
          notes: [evil],
          products: [{ name: evil, note: evil }],
        }),
        component({ kind: 'OTHER', label: '<script>alert(2)</script>', capacityText: '1 L' }),
      ],
      { vehicleLabel: evil },
    )
    const { container } = setup(list([bad]))
    await screen.findByTestId('fluids-result')
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('script')).toBeNull()
    expect(screen.getAllByText(evil, { exact: false }).length).toBeGreaterThan(0)
    expect(screen.getByText('<script>alert(2)</script>')).toBeInTheDocument()
  })
})
