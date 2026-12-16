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
  getFluidProductImageRequest: vi.fn(),
}))
vi.mock('@/features/vehicleFluids/api/vehicle-fluids-api', () => api)

const auth = vi.hoisted(() => ({ role: 'MECHANIC' as string }))
vi.mock('@/features/auth/model/auth-store', () => ({
  useAuth: () => ({ user: { id: 'u1', tenantId: 't1', role: auth.role } }),
}))

const PLATE = '1234BCD'
/** Por defecto solo Castrol e IADA configurados (Motul se prueba con `providers` explícitos). */
const list = (profiles: SavedFluidProfile[], enabled = true): VehicleFluidsList => ({
  enabled,
  profiles,
  providers: [
    { source: 'CASTROL', configured: true },
    { source: 'IADA', configured: true },
  ],
})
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

describe('VehicleFluidsCard · imagen del bote (T-0085)', () => {
  it('pasa la matrícula de la tarjeta y la fuente del perfil a la imagen del aceite de motor', async () => {
    const createObjectURL = vi.fn(() => 'blob:http://localhost/bote')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }))
    api.getFluidProductImageRequest.mockResolvedValue(new Blob(['webp'], { type: 'image/webp' }))
    const withImage = profile('CASTROL', [
      component({
        kind: 'ENGINE_OIL',
        label: 'Aceite de motor',
        capacityText: '4,3 L',
        products: [{ name: 'Castrol EDGE 0W-30', productId: 'edge-0w30', role: 'RECOMMENDED', imageAvailable: true }],
      }),
    ])
    setup(list([withImage]))
    expect(await screen.findByRole('button', { name: 'Ampliar imagen de Castrol EDGE 0W-30' })).toBeInTheDocument()
    expect(api.getFluidProductImageRequest).toHaveBeenCalledWith({
      plate: PLATE,
      source: 'CASTROL',
      productId: 'edge-0w30',
    })
    vi.unstubAllGlobals()
  })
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
    expect(screen.queryByTestId('fluids-providers')).toBeNull()
  })

  it('normaliza la matrícula antes de pedir (con espacios y minúsculas)', async () => {
    api.getVehicleFluidsRequest.mockResolvedValue(list([]))
    renderApp(<VehicleFluidsCard plate="1234 bcd" />)
    await screen.findByTestId('fluids-empty')
    expect(api.getVehicleFluidsRequest).toHaveBeenCalledWith('1234BCD')
  })

  it('vacío: Castrol e IADA como «Consultar en X», sin botón único y sin consultar solo (cupo)', async () => {
    setup(list([]))
    const pending = await screen.findByRole('group', { name: 'Proveedores de fluidos' })
    expect(within(pending).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Consultar en Castrol',
      'Elegir en IADA',
    ])
    within(pending)
      .getAllByRole('button')
      .forEach((button) => expect(button.querySelector('img')).not.toBeNull())
    expect(screen.queryByRole('button', { name: /^Actualizar con/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Consultar fluidos' })).toBeNull()
    // Qué recibe cada uno: la matrícula solo Castrol; IADA no.
    expect(screen.getByTestId('fluids-empty')).toHaveTextContent(
      'Castrol recibe solo la matrícula. En IADA eliges tú el vehículo; no recibe la matrícula.',
    )
    expect(api.lookupFluidsRequest).not.toHaveBeenCalled()
  })

  it('vacío: solo los proveedores configurados, y el texto nombra solo esos', async () => {
    setup({
      enabled: true,
      profiles: [],
      providers: [
        { source: 'CASTROL', configured: true },
        { source: 'TOTALENERGIES', configured: false },
        { source: 'IADA', configured: true },
      ],
    })
    const pending = await screen.findByRole('group', { name: 'Proveedores de fluidos' })
    expect(within(pending).getAllByRole('button').map((b) => b.getAttribute('data-testid'))).toEqual([
      'fluids-provider-CASTROL',
      'fluids-provider-IADA',
    ])
    expect(screen.getByTestId('fluids-empty')).toHaveTextContent('Castrol recibe solo la matrícula.')
    expect(screen.getByTestId('fluids-empty')).not.toHaveTextContent('TotalEnergies')
  })

  it('vacío: «Consultar en Castrol» consulta con su `source`', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants })
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
    await waitFor(() => expect(api.lookupFluidsRequest).toHaveBeenCalledWith({ plate: PLATE, source: 'CASTROL' }))
  })

  it('vacío: «Elegir en IADA» abre la cascada sin consultar la matrícula', async () => {
    api.getIadaMakesRequest.mockResolvedValue({ status: 'OK', items: [] })
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Elegir en IADA' }))
    expect(await screen.findByRole('dialog', { name: /IADA/ })).toBeInTheDocument()
    expect(api.lookupFluidsRequest).not.toHaveBeenCalled()
  })

  it('consultando: botón deshabilitado y texto de carga', async () => {
    let release!: (value: unknown) => void
    api.lookupFluidsRequest.mockReturnValue(new Promise((resolve) => (release = resolve)))
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
    expect(await screen.findByText('Consultando fluidos…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Consultar en Castrol' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Elegir en IADA' })).toBeDisabled()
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
      await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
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
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
    expect(await screen.findByText(/Inténtalo en 10 min/)).toBeInTheDocument()
    expect(screen.queryByTestId('fluids-provider-CASTROL')).toBeNull()
    expect(screen.queryByTestId('fluids-provider-IADA')).toBeNull()
  })

  it('429 con perfil guardado: desaparecen los botones de proveedor', async () => {
    api.lookupFluidsRequest.mockRejectedValue(new ApiError('Too many', 429, { retryAfterSeconds: 90 }))
    const { user } = setup(list([castrolProfile]))
    await user.click(await screen.findByTestId('fluids-provider-CASTROL'))
    expect(await screen.findByText(/Inténtalo en 2 min/)).toBeInTheDocument()
    expect(screen.queryByTestId('fluids-provider-CASTROL')).toBeNull()
    expect(screen.queryByTestId('fluids-provider-IADA')).toBeNull()
  })

  it('400 caducado: repite el lookup una sola vez y, si vuelve a fallar, avisa', async () => {
    const stale = new ApiError('Caducado', 400, { code: 'FLUIDS_VARIANT_NOT_VERIFIED' })
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants: [variants[0]] })
    api.selectFluidsRequest.mockRejectedValue(stale)
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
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
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
    await waitFor(() => expect(api.selectFluidsRequest).toHaveBeenCalledTimes(2))
    expect(screen.queryByTestId('fluids-stale')).toBeNull()
  })

  it('un error cualquiera (500) se muestra', async () => {
    api.lookupFluidsRequest.mockRejectedValue(new ApiError('Boom interno', 500))
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
    expect(await screen.findByText('Boom interno')).toBeInTheDocument()
  })

  it('DISABLED en el lookup: refresca la lista (la tarjeta se oculta si queda apagada)', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'DISABLED' })
    const { user, container } = setup(list([]))
    const consult = await screen.findByRole('button', { name: 'Consultar en Castrol' })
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
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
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
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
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
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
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
          { typeId: 't1', category: 'CARS', label: 'Seat León 1.6 TDI 90', make: 'SEAT', model: 'León', type: '1.6 TDI' },
          { typeId: 't2', category: 'CARS', label: 'Seat León 1.6 TDI 105', make: 'SEAT', model: 'León', type: '1.6 TDI' },
        ],
      },
    })
    api.selectIadaTypeRequest.mockResolvedValue({ status: 'OK', profile: iadaProfile })
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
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
        preselect: { category: 'CARS', makeId: 'm1', make: 'SEAT', models: [{ modelId: 'mo2', label: 'León' }] },
      },
    })
    api.selectIadaTypeRequest.mockResolvedValue({ status: 'OK', profile: iadaProfile })
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
    const dialog = await screen.findByRole('dialog')
    // Marca preseleccionada: el selector ya muestra SEAT y aparece el de modelo.
    await within(dialog).findByRole('button', { name: /SEAT/ })
    expect(api.getIadaModelsRequest).toHaveBeenCalledWith('m1')
    expect(api.getIadaMakesRequest).toHaveBeenCalledWith('CARS')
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
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
    const notice = await screen.findByTestId('fluids-iada-unavailable')
    expect(within(notice).getByRole('link')).toHaveAttribute('href', expect.stringContaining('iada.es'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('select UNAVAILABLE (fuente caída tras elegir): aviso de no disponible con la fuente', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants: [variants[0]] })
    api.selectFluidsRequest.mockResolvedValue({ status: 'UNAVAILABLE' })
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
    const notice = await screen.findByTestId('fluids-unavailable')
    expect(within(notice).getByRole('link')).toHaveTextContent('Castrol')
  })

  it('lookup OK sin variantes: aviso de no disponible, nunca select', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants: [] })
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
    expect(await screen.findByTestId('fluids-unavailable')).toBeInTheDocument()
    expect(api.selectFluidsRequest).not.toHaveBeenCalled()
  })

  it('el logo de IADA abre la cascada vacía; IADA caída en la lista avisa y bloquea', async () => {
    api.getIadaMakesRequest.mockResolvedValue({ status: 'UNAVAILABLE' })
    const { user } = setup(list([castrolProfile]))
    await user.click(await screen.findByTestId('fluids-provider-IADA'))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByTestId('fluids-iada-list-unavailable')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Ver capacidades' })).toBeDisabled()
    expect(api.lookupFluidsRequest).not.toHaveBeenCalled()
  })

  it('FLUIDS_IADA_NOT_VERIFIED: purga las listas de IADA (D-423) y repite el lookup con la fuente del cruce', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants })
    api.selectIadaTypeRequest.mockRejectedValue(new ApiError('No verificado', 400, { code: 'FLUIDS_IADA_NOT_VERIFIED' }))
    api.selectFluidsRequest.mockResolvedValue({
      status: 'OK',
      profile: castrolProfile,
      iada: {
        status: 'AMBIGUOUS',
        candidates: [{ typeId: 't1', category: 'CARS', label: 'Candidato A', make: 'S', model: 'L', type: 'T' }],
      },
    })
    const { user, client } = setup(list([]))
    // Listas cacheadas con ids que van a caducar.
    client.setQueryData(queryKeys.fluidsIadaMakes('CARS'), { status: 'OK', items: [] })
    client.setQueryData(queryKeys.fluidsIadaMakes('LCV'), { status: 'OK', items: [] })
    client.setQueryData(queryKeys.fluidsIadaModels('CARS', 'm1'), { status: 'OK', items: [] })
    client.setQueryData(queryKeys.fluidsIadaTypes('LCV', 'mo1'), { status: 'OK', items: [] })
    client.setQueryData(queryKeys.vehicleFluids('OTRA'), list([]))

    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
    let dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('radio', { name: variants[0].label }))
    await user.click(within(dialog).getByRole('button', { name: 'Ver fluidos' }))
    dialog = await screen.findByRole('dialog', { name: /IADA/ })
    await user.click(within(dialog).getByRole('radio', { name: 'Candidato A' }))
    await user.click(within(dialog).getByRole('button', { name: 'Ver capacidades' }))

    await waitFor(() => expect(api.lookupFluidsRequest).toHaveBeenCalledTimes(2))
    expect(api.lookupFluidsRequest).toHaveBeenLastCalledWith({ plate: PLATE, source: 'CASTROL' })
    expect(client.getQueryData(queryKeys.fluidsIadaMakes('CARS'))).toBeUndefined()
    expect(client.getQueryData(queryKeys.fluidsIadaMakes('LCV'))).toBeUndefined()
    expect(client.getQueryData(queryKeys.fluidsIadaModels('CARS', 'm1'))).toBeUndefined()
    expect(client.getQueryData(queryKeys.fluidsIadaTypes('LCV', 'mo1'))).toBeUndefined()
    // Solo se purga IADA: lo demás sigue en caché.
    expect(client.getQueryData(queryKeys.vehicleFluids('OTRA'))).toBeDefined()
  })
})

describe('VehicleFluidsCard · permisos y función apagada', () => {
  it('enabled:false con perfil guardado: se ve el perfil sin botones de proveedor', async () => {
    setup(list([castrolProfile], false))
    expect(await screen.findByTestId('fluids-result')).toBeInTheDocument()
    expect(screen.queryByTestId('fluids-provider-CASTROL')).toBeNull()
    expect(screen.queryByTestId('fluids-provider-IADA')).toBeNull()
    expect(screen.queryByTestId('fluids-providers')).toBeNull()
  })

  it('ADMINISTRATION con enabled:true y perfil: solo ve, sin botones', async () => {
    auth.role = 'ADMINISTRATION'
    setup(list([castrolProfile], true))
    expect(await screen.findByTestId('fluids-result')).toBeInTheDocument()
    expect(screen.queryByTestId('fluids-provider-CASTROL')).toBeNull()
    expect(screen.queryByTestId('fluids-provider-IADA')).toBeNull()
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
    expect(await screen.findByRole('button', { name: 'Actualizar con Castrol' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Elegir en IADA' })).toBeEnabled()
    expect(screen.getByRole('link', { name: 'Abrir TotalEnergies en su web' })).toBeInTheDocument()
  })

  it('con perfil de IADA su botón dice «Cambiar en IADA»', async () => {
    setup(list([castrolProfile, iadaProfile], true))
    expect(await screen.findByRole('button', { name: 'Cambiar en IADA' })).toBeInTheDocument()
  })

  it('los botones llevan el logo de cada proveedor (imagen decorativa, nombre en el botón)', async () => {
    setup(list([castrolProfile], true))
    // Castrol e IADA, más las cinco marcas que se abren en su web.
    const images = (await screen.findByTestId('fluids-providers')).querySelectorAll('img')
    expect(images).toHaveLength(7)
    images.forEach((img) => expect(img).toHaveAttribute('alt', ''))
  })

  it('perfil de TotalEnergies guardado (T-0087): se ve, no se ofrece actualizarlo y Castrol consulta', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'UNAVAILABLE', tried: ['CASTROL'] })
    const { user } = setup(list([profile('TOTALENERGIES', [oil])]))
    expect(await screen.findByTestId('fluids-result')).toBeInTheDocument()
    expect(screen.queryByTestId('fluids-provider-TOTALENERGIES')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Actualizar con/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Consultar en Castrol' }))
    await waitFor(() => expect(api.lookupFluidsRequest).toHaveBeenCalledWith({ plate: PLATE, source: 'CASTROL' }))
    expect(api.lookupFluidsRequest).toHaveBeenCalledTimes(1)
  })

  it('TotalEnergies configurada en el backend (T-0087): no se ofrece «Consultar en», sí «Abrir en su web»', async () => {
    setup({
      enabled: true,
      profiles: [],
      providers: [
        { source: 'CASTROL', configured: true },
        { source: 'TOTALENERGIES', configured: true },
        { source: 'IADA', configured: true },
      ],
    })
    const pending = await screen.findByRole('group', { name: 'Proveedores de fluidos' })
    expect(within(pending).queryByRole('button', { name: /TotalEnergies/ })).toBeNull()
    expect(screen.queryByTestId('fluids-provider-TOTALENERGIES')).toBeNull()
    expect(screen.getByTestId('fluids-empty')).not.toHaveTextContent('TotalEnergies recibe')
    expect(screen.getByRole('link', { name: 'Abrir TotalEnergies en su web' })).toBeInTheDocument()
  })

  it('solo TotalEnergies configurada: aviso sin fuentes de datos y los enlaces a mano', async () => {
    setup({
      enabled: true,
      profiles: [],
      providers: [
        { source: 'CASTROL', configured: false },
        { source: 'TOTALENERGIES', configured: true },
        { source: 'IADA', configured: false },
      ],
    })
    expect(await screen.findByTestId('fluids-no-providers')).toBeInTheDocument()
    expect(screen.getByTestId('fluids-web-TOTALENERGIES')).toBeInTheDocument()
  })

  it('ningún proveedor configurado: aviso en lugar de botones', async () => {
    setup({
      enabled: true,
      profiles: [castrolProfile],
      providers: [
        { source: 'CASTROL', configured: false },
        { source: 'TOTALENERGIES', configured: false },
        { source: 'IADA', configured: false },
      ],
    })
    expect(await screen.findByTestId('fluids-no-providers')).toHaveTextContent(
      'No hay proveedores de datos de fluidos configurados',
    )
    expect(screen.queryByTestId(/^fluids-provider-/)).toBeNull()
    // Los enlaces no dependen de las variables del servidor (T-0087).
    expect(screen.getAllByRole('link', { name: /en su web$/ })).toHaveLength(5)
  })

  it('solo salen los proveedores configurados que da el backend', async () => {
    setup({
      enabled: true,
      profiles: [castrolProfile],
      providers: [
        { source: 'CASTROL', configured: true },
        { source: 'TOTALENERGIES', configured: false },
        { source: 'IADA', configured: true },
      ],
    })
    expect(await screen.findByTestId('fluids-provider-CASTROL')).toBeInTheDocument()
    expect(screen.getByTestId('fluids-provider-IADA')).toBeInTheDocument()
    expect(screen.queryByTestId('fluids-provider-TOTALENERGIES')).toBeNull()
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
    // En «Otros» la cabecera plegada dice qué lleva y, al abrir, cada fila se titula con su etiqueta.
    const others = screen.getByTestId('fluid-group-OTHERS')
    const othersHeader = within(others).getByRole('button', { name: /Otros/ })
    expect(othersHeader).toHaveTextContent('Grasa de rótulas · Aire acondicionado')
    await userEvent.setup().click(othersHeader)
    const rows = within(others).getAllByTestId(/^fluid-entry-/)
    expect(rows.map((row) => within(row).getAllByText(/Grasa de rótulas|Aire acondicionado/)[0].textContent)).toEqual([
      'Grasa de rótulas',
      'Aire acondicionado',
    ])
  })

  it('sin buscador: no hay campo de búsqueda aunque haya muchos fluidos', async () => {
    setup(list([profile('CASTROL', [oil, coolant, manual, auto, brake, steering, grease])]))
    await screen.findByTestId('fluids-result')
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(screen.queryByLabelText('Filtrar fluidos')).toBeNull()
  })

  it('cada tipo es plegable: solo «Aceite de motor» abierto y la capacidad se ve plegada', async () => {
    setup(list([profile('CASTROL', [coolant, oil, manual])]))
    await screen.findByTestId('fluids-result')
    const header = (key: string, name: RegExp) =>
      within(screen.getByTestId(`fluid-group-${key}`)).getByRole('button', { name })
    expect(header('ENGINE_OIL', /Aceite de motor/)).toHaveAttribute('aria-expanded', 'true')
    expect(header('COOLANT', /Refrigerante/)).toHaveAttribute('aria-expanded', 'false')
    expect(header('MANUAL_GEARBOX', /Caja manual/)).toHaveAttribute('aria-expanded', 'false')
    expect(header('COOLANT', /Refrigerante/)).toHaveTextContent('6,0 L')
    expect(header('MANUAL_GEARBOX', /Caja manual/)).toHaveTextContent('1,9 L')
    expect(screen.queryByTestId('fluid-entry-COOLANT')).toBeNull()

    const user = userEvent.setup()
    await user.click(header('COOLANT', /Refrigerante/))
    expect(header('COOLANT', /Refrigerante/)).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByTestId('fluid-entry-COOLANT')).toBeInTheDocument()
  })

  it('aceite: lo común una vez y cada proveedor en orden Castrol → TotalEnergies → IADA (T-0085)', async () => {
    const totalOil = component({
      kind: 'ENGINE_OIL',
      capacityText: '4,4 L',
      notes: ['Normal: 30000 km'],
      products: [{ name: 'ELF EVOLUTION 5W-30' }],
    })
    const iadaOil = component({
      kind: 'ENGINE_OIL',
      capacityText: '4,5 L',
      notes: ['Código: CZCA', 'Uso: Flexible (máx.)'],
      products: [{ name: 'IADA 5W-30' }],
    })
    // Llegan en otro orden: la tarjeta los ordena.
    setup(list([profile('IADA', [iadaOil]), profile('TOTALENERGIES', [totalOil]), castrolProfile]))
    const block = await screen.findByTestId('fluid-entry-ENGINE_OIL')
    expect(within(block).getAllByTestId(/^fluid-provider-/).map((el) => el.dataset.testid)).toEqual([
      'fluid-provider-CASTROL',
      'fluid-provider-TOTALENERGIES',
      'fluid-provider-IADA',
    ])
    const shared = within(block).getByTestId('fluid-shared-info')
    // Capacidad y cambio, del primero que los da (Castrol); el motor, de IADA, el único que lo da.
    expect(shared).toHaveTextContent('Capacidad: 4,3 L')
    expect(shared).toHaveTextContent('Cambio: 15.000 km o 1 año')
    expect(shared).toHaveTextContent('Motor: CZCA')
    expect(within(block).queryByText('4,5 L')).toBeNull()
    expect(within(block).queryByText('4,4 L')).toBeNull()
    // El resto de notas, sin repetir, en el bloque común.
    for (const note of ['Con filtro incluido', 'Normal: 30000 km', 'Uso: Flexible (máx.)']) {
      expect(within(shared).getByText(note)).toBeInTheDocument()
    }
    expect(within(block).getAllByText('Recomendado')).toHaveLength(3)
  })

  it('refrigerante: el orden es IADA → Castrol → TotalEnergies (T-0085)', async () => {
    const coolantOf = (name: string, capacityText: string) =>
      component({ kind: 'COOLANT', label: 'Refrigerante', capacityText, products: [{ name }] })
    const { user } = setup(
      list([
        profile('CASTROL', [coolantOf('Radicool', '6,0 L')]),
        profile('TOTALENERGIES', [coolantOf('Glacelf', '6,1 L')]),
        profile('IADA', [coolantOf('GLYCO eCOOL', '6,4 L')]),
      ]),
    )
    const header = await screen.findByRole('button', { name: /Refrigerante/ })
    // La capacidad plegada es la del primero del orden (IADA).
    expect(header).toHaveTextContent('6,4 L')
    await user.click(header)
    const block = screen.getByTestId('fluid-entry-COOLANT')
    expect(within(block).getAllByTestId(/^fluid-provider-/).map((el) => el.dataset.testid)).toEqual([
      'fluid-provider-IADA',
      'fluid-provider-CASTROL',
      'fluid-provider-TOTALENERGIES',
    ])
  })

  it('una sola fuente: su nombre con «Recomendado» a la derecha, el producto y lo común arriba', async () => {
    setup(list([castrolProfile]))
    const block = await screen.findByTestId('fluid-entry-ENGINE_OIL')
    const provider = within(block).getByTestId('fluid-provider-CASTROL')
    expect(provider.firstElementChild).toHaveTextContent(/^CastrolRecomendado$/)
    expect(provider.firstElementChild).toHaveClass('justify-between')
    const recommended = within(provider).getByTestId('fluid-recommended')
    expect(recommended).toHaveTextContent('Castrol EDGE 5W-30 LL')
    // La nota «Recomendado» de los perfiles antiguos no se repite junto a la insignia.
    expect(within(provider).getAllByText(/Recomendado/)).toHaveLength(1)
    const shared = within(block).getByTestId('fluid-shared-info')
    expect(shared).toHaveTextContent('Capacidad: 4,3 L')
    expect(shared).toHaveTextContent('Cambio: 15.000 km o 1 año')
    expect(within(shared).getByText('Con filtro incluido')).toBeInTheDocument()
    expect(shared).not.toHaveTextContent('Motor')
  })

  it('sin capacidad, cambio, motor ni notas en ningún proveedor: no hay bloque común', async () => {
    setup(list([profile('CASTROL', [component({ kind: 'ENGINE_OIL', products: [{ name: 'EDGE' }] })])]))
    const block = await screen.findByTestId('fluid-entry-ENGINE_OIL')
    expect(within(block).queryByTestId('fluid-shared-info')).toBeNull()
    expect(within(block).getByTestId('fluid-recommended')).toHaveTextContent('EDGE')
  })

  it('cabecera: una sola identificación del vehículo, la de la consulta por matrícula', async () => {
    setup(
      list([
        profile('IADA', [oil], { vehicleLabel: 'Mégane IV (elegido en IADA)' }),
        profile('CASTROL', [oil], { vehicleLabel: 'Renault Mégane IV 1.5 dCi (por matrícula)' }),
      ]),
    )
    expect(await screen.findByTestId('fluids-vehicle-label')).toHaveTextContent(
      /^Renault Mégane IV 1\.5 dCi \(por matrícula\)$/,
    )
  })

  it('enlace a la ficha: Castrol e IADA en pestaña nueva; TotalEnergies sin enlace', async () => {
    const oilWith = (name: string, productId: string) =>
      component({ kind: 'ENGINE_OIL', products: [{ name, productId, role: 'RECOMMENDED' }] })
    setup(
      list([
        profile('CASTROL', [oilWith('Castrol EDGE 5W-30 M', '469579')]),
        profile('TOTALENERGIES', [oilWith('ELF EVOLUTION', '5282dfa9')]),
        profile('IADA', [oilWith('GLYCO eCOOL', 'glyco-e-cool')]),
      ]),
    )
    const block = await screen.findByTestId('fluid-entry-ENGINE_OIL')
    const castrol = within(within(block).getByTestId('fluid-provider-CASTROL')).getByRole('link', {
      name: /Castrol EDGE 5W-30 M/,
    })
    expect(castrol).toHaveAttribute(
      'href',
      'https://www.castrol.com/es_es/spain/home/product-finder.html?page=product&id=469579',
    )
    expect(castrol).toHaveAttribute('target', '_blank')
    expect(castrol).toHaveAttribute('rel', 'noopener noreferrer')
    const iada = within(within(block).getByTestId('fluid-provider-IADA')).getByRole('link', { name: /GLYCO eCOOL/ })
    expect(iada).toHaveAttribute('href', 'https://www.iada.es/product/glyco-e-cool/')
    expect(iada).toHaveAttribute('target', '_blank')
    const total = within(block).getByTestId('fluid-provider-TOTALENERGIES')
    expect(within(total).queryByRole('link')).toBeNull()
    expect(within(total).getByText('ELF EVOLUTION')).toBeInTheDocument()
  })

  it('alternativas: plegadas y contadas; al abrir, la lista completa', async () => {
    const withAlternatives = component({
      kind: 'ENGINE_OIL',
      capacityText: '4,3 L',
      products: [
        { name: 'EDGE 5W-30', role: 'RECOMMENDED' },
        { name: 'MAGNATEC 5W-30', role: 'ALTERNATIVE' },
        { name: 'GTX 5W-30', role: 'ALTERNATIVE' },
      ],
    })
    const { user } = setup(list([profile('CASTROL', [withAlternatives])]))
    const row = await screen.findByTestId('fluid-entry-ENGINE_OIL')
    expect(within(row).getByTestId('fluid-recommended')).toHaveTextContent('EDGE 5W-30')
    const toggle = within(row).getByRole('button', { name: /Alternativas \(2\)/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(within(row).queryByText('MAGNATEC 5W-30')).toBeNull()
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const items = within(within(row).getByTestId('fluid-alternatives')).getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual(['MAGNATEC 5W-30', 'GTX 5W-30'])
  })

  it('el recomendado sale del rol aunque no sea el primero; sin rol, el primero', async () => {
    const byRole = component({
      kind: 'ENGINE_OIL',
      products: [
        { name: 'Alternativa A', role: 'ALTERNATIVE' },
        { name: 'El bueno', role: 'RECOMMENDED' },
      ],
    })
    const { unmount } = setup(list([profile('CASTROL', [byRole])]))
    expect(await screen.findByTestId('fluid-recommended')).toHaveTextContent('El bueno')
    expect(screen.getByRole('button', { name: /Alternativas \(1\)/ })).toBeInTheDocument()
    unmount()

    setup(list([iadaProfile]))
    expect(await screen.findByTestId('fluid-recommended')).toHaveTextContent('IADA 5W-30')
    expect(screen.queryByTestId('fluid-alternatives-toggle')).toBeNull()
  })

  it('un tipo sin productos no pinta lista', async () => {
    setup(list([profile('CASTROL', [component({ kind: 'ENGINE_OIL', capacityText: '4 L' })])]))
    const row = await screen.findByTestId('fluid-entry-ENGINE_OIL')
    expect(within(row).queryByTestId('fluid-products')).toBeNull()
    expect(within(row).queryByText('Recomendado')).toBeNull()
  })

  it('etiqueta del vehículo y sin la línea «consultado el …» (T-0091)', async () => {
    setup(list([castrolProfile, iadaProfile]))
    expect(await screen.findByTestId('fluids-vehicle-label')).toHaveTextContent('Seat León 1.6 (CASTROL)')
    expect(screen.queryByTestId('fluids-consulted')).toBeNull()
    expect(screen.queryByText(/consultado el/)).toBeNull()
  })

  it('componente sin capacidad: «Sin dato»', async () => {
    setup(list([profile('CASTROL', [component({ kind: 'COOLANT', capacityText: '' })])]))
    expect(await screen.findByText('Sin dato')).toBeInTheDocument()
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
    // Las únicas imágenes son los logos de proveedores y marcas; nada del texto de terceros.
    const logos = [screen.getByTestId('fluids-providers')]
    container.querySelectorAll('img').forEach((img) => expect(logos.some((l) => l.contains(img))).toBe(true))
    expect(container.querySelector('img[src="x"], [onerror]')).toBeNull()
    expect(container.querySelector('script')).toBeNull()
    expect(screen.getAllByText(evil, { exact: false }).length).toBeGreaterThan(0)
    expect(screen.getByText('<script>alert(2)</script>')).toBeInTheDocument()
  })
})

describe('VehicleFluidsCard · proveedor elegido y restantes (D-450)', () => {
  const sourcesOfCalls = () => api.lookupFluidsRequest.mock.calls.map(([payload]) => payload.source)

  it.each([
    ['UNAVAILABLE', 'Castrol no está disponible ahora.'],
    ['NOT_FOUND', 'Castrol no tiene datos de esta matrícula.'],
  ] as const)('%s de Castrol: aviso con su nombre y enlace; IADA sigue ofrecida', async (status, text) => {
    api.lookupFluidsRequest.mockResolvedValue({ status, tried: ['CASTROL'] })
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
    const notice = await screen.findByTestId('fluids-unavailable')
    expect(notice).toHaveTextContent(text)
    expect(within(notice).getAllByRole('link').map((l) => l.textContent)).toEqual(['Abrir buscador de Castrol'])
    // No se ofrece repetir a ciegas el mismo; los demás, sí.
    expect(screen.queryByRole('button', { name: 'Consultar en Castrol' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Elegir en IADA' })).toBeEnabled()
  })

  it('IADA caída tras el cruce: el aviso la nombra y no se ofrece IADA mientras dura', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants: [variants[0]] })
    api.selectFluidsRequest.mockResolvedValue({ status: 'OK', profile: castrolProfile, iada: { status: 'UNAVAILABLE' } })
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
    expect(await screen.findByTestId('fluids-iada-unavailable')).toHaveTextContent('IADA no está disponible ahora.')
    expect(screen.queryByTestId('fluids-provider-IADA')).toBeNull()
    expect(screen.getByTestId('fluids-provider-CASTROL')).toBeEnabled()
  })

  it('cancelar el diálogo de variante devuelve los proveedores', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants })
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    for (const name of ['Consultar en Castrol', 'Elegir en IADA']) {
      expect(screen.getByRole('button', { name })).toBeEnabled()
    }
  })

  it('cancelar el diálogo de IADA devuelve los proveedores', async () => {
    api.getIadaMakesRequest.mockResolvedValue({ status: 'OK', items: [] })
    const { user } = setup(list([castrolProfile]))
    await user.click(await screen.findByRole('button', { name: 'Elegir en IADA' }))
    const dialog = await screen.findByRole('dialog', { name: /IADA/ })
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('button', { name: 'Elegir en IADA' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Actualizar con Castrol' })).toBeEnabled()
  })

  // T-0091: una sola lista sin títulos: por consultar (IADA la última), webs y consultados al final.
  const order = (group: HTMLElement) =>
    Array.from(group.querySelectorAll('button, a')).map((el) => el.getAttribute('aria-label'))

  it('con perfil: por consultar, después las webs y al final los consultados', async () => {
    setup(list([castrolProfile]))
    const group = await screen.findByRole('group', { name: 'Proveedores de fluidos' })
    expect(order(group)).toEqual(['Elegir en IADA', 'Abrir TotalEnergies en su web', 'Abrir Elf en su web', 'Abrir Gulf en su web', 'Abrir Repsol en su web', 'Abrir Petronas en su web', 'Actualizar con Castrol'])
    expect(screen.queryByText(/^(Consultar en|Actualizar con|Abrir en su web)$/)).toBeNull()
  })

  it('los consultados se ven en gris, con el icono de recargar, y se pueden pulsar', async () => {
    setup(list([castrolProfile]))
    const done = await screen.findByRole('button', { name: 'Actualizar con Castrol' })
    const pending = screen.getByRole('button', { name: 'Elegir en IADA' })
    expect(done).toBeEnabled()
    expect(done).toHaveAttribute('data-consulted', 'true')
    expect(done.querySelector('img')).toHaveClass('grayscale')
    expect(done.querySelector('svg')).not.toBeNull()
    expect(pending).not.toHaveAttribute('data-consulted')
    expect(pending.querySelector('img')).not.toHaveClass('grayscale')
    expect(pending.querySelector('svg')).toBeNull()
  })

  it('todos consultados: las webs primero y los consultados detrás, sin «otro proveedor»', async () => {
    setup(list([castrolProfile, profile('TOTALENERGIES', [oil]), iadaProfile]))
    const group = await screen.findByRole('group', { name: 'Proveedores de fluidos' })
    // TotalEnergies ya no se actualiza desde aquí (T-0087).
    expect(order(group)).toEqual(['Abrir TotalEnergies en su web', 'Abrir Elf en su web', 'Abrir Gulf en su web', 'Abrir Repsol en su web', 'Abrir Petronas en su web', 'Actualizar con Castrol', 'Cambiar en IADA'])
    expect(screen.queryByRole('button', { name: /^(Consultar|Elegir) en/ })).toBeNull()
    expect(screen.queryByText(/otro proveedor/)).toBeNull()
  })

  it('stale: sin «Consultar fluidos» y con los proveedores a mano', async () => {
    const stale = new ApiError('Caducado', 400, { code: 'FLUIDS_VARIANT_NOT_VERIFIED' })
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants: [variants[0]] })
    api.selectFluidsRequest.mockRejectedValue(stale)
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
    const notice = await screen.findByTestId('fluids-stale')
    expect(notice).not.toHaveTextContent('Consultar fluidos')
    expect(notice).toHaveTextContent('Vuelve a elegir el proveedor')
    expect(screen.getByRole('button', { name: 'Consultar en Castrol' })).toBeEnabled()
  })

  it('IADA abierta a mano y FLUIDS_IADA_NOT_VERIFIED: no consulta la matrícula, queda caducado', async () => {
    api.getIadaMakesRequest.mockResolvedValue({ status: 'OK', items: [{ id: 'm1', label: 'SEAT', name: 'SEAT' }] })
    api.getIadaModelsRequest.mockResolvedValue({ status: 'OK', items: [{ id: 'mo1', label: 'León', name: 'León' }] })
    api.getIadaTypesRequest.mockResolvedValue({ status: 'OK', items: [{ id: 'ty1', label: '1.6 TDI', name: '1.6' }] })
    api.selectIadaTypeRequest.mockRejectedValue(new ApiError('No verificado', 400, { code: 'FLUIDS_IADA_NOT_VERIFIED' }))
    const { user } = setup(list([castrolProfile]))
    await user.click(await screen.findByRole('button', { name: 'Elegir en IADA' }))
    const dialog = await screen.findByRole('dialog', { name: /IADA/ })
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /Elige la marca/ })).toBeEnabled())
    await user.click(within(dialog).getByRole('button', { name: /Elige la marca/ }))
    await user.click(await screen.findByRole('button', { name: 'SEAT' }))
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /Elige el modelo/ })).toBeEnabled())
    await user.click(within(dialog).getByRole('button', { name: /Elige el modelo/ }))
    await user.click(await screen.findByRole('button', { name: 'León' }))
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /Elige el tipo/ })).toBeEnabled())
    await user.click(within(dialog).getByRole('button', { name: /Elige el tipo/ }))
    await user.click(await screen.findByRole('button', { name: '1.6 TDI' }))
    await user.click(within(dialog).getByRole('button', { name: 'Ver capacidades' }))
    expect(await screen.findByTestId('fluids-stale')).toBeInTheDocument()
    expect(api.lookupFluidsRequest).not.toHaveBeenCalled()
  })

  it('nunca se consulta sin `source` desde la pantalla', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants: [variants[0]] })
    api.selectFluidsRequest
      .mockRejectedValueOnce(new ApiError('Caducado', 400, { code: 'FLUIDS_VARIANT_NOT_VERIFIED' }))
      .mockResolvedValue(matched())
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
    await waitFor(() => expect(api.selectFluidsRequest).toHaveBeenCalledTimes(2))
    api.lookupFluidsRequest.mockResolvedValue({ status: 'UNAVAILABLE', tried: ['CASTROL'] })
    await user.click(await screen.findByTestId('fluids-provider-CASTROL'))
    await screen.findByTestId('fluids-unavailable')
    expect(sourcesOfCalls()).toEqual(['CASTROL', 'CASTROL', 'CASTROL'])
  })
})

describe('VehicleFluidsCard · categoría de IADA (D-451)', () => {
  const seat: IadaOption = { id: 'm1', label: 'SEAT', name: 'SEAT' }
  const renault: IadaOption = { id: 'r2', label: 'Renault (EU)', name: 'Renault (EU)' }

  function mockCatalog() {
    api.getIadaMakesRequest.mockImplementation((category: string) =>
      Promise.resolve({ status: 'OK', items: category === 'LCV' ? [renault] : [seat] }),
    )
    api.getIadaModelsRequest.mockResolvedValue({ status: 'OK', items: [{ id: 'mo1', label: 'Master', name: 'Master' }] })
  }

  async function openIadaManually() {
    mockCatalog()
    const view = setup(list([castrolProfile]))
    await view.user.click(await screen.findByRole('button', { name: 'Elegir en IADA' }))
    const dialog = await screen.findByRole('dialog', { name: /IADA/ })
    return { ...view, dialog }
  }

  it('por defecto turismos: selector de dos opciones y marcas con ?category=CARS', async () => {
    const { dialog } = await openIadaManually()
    const group = within(dialog).getByRole('radiogroup', { name: 'Tipo de vehículo' })
    expect(within(group).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Turismos', 'Comerciales < 7,5 t'])
    expect(within(group).getByRole('radio', { name: 'Turismos' })).toHaveAttribute('aria-checked', 'true')
    await waitFor(() => expect(api.getIadaMakesRequest).toHaveBeenCalledWith('CARS'))
    expect(api.getIadaMakesRequest).not.toHaveBeenCalledWith('LCV')
  })

  it('cambiar a comerciales vacía marca y modelo, pide ?category=LCV y cada lista va en su clave', async () => {
    const { dialog, user, client } = await openIadaManually()
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /Elige la marca/ })).toBeEnabled())
    await user.click(within(dialog).getByRole('button', { name: /Elige la marca/ }))
    await user.click(await screen.findByRole('button', { name: 'SEAT' }))
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /Elige el modelo/ })).toBeInTheDocument())

    await user.click(within(dialog).getByRole('radio', { name: 'Comerciales < 7,5 t' }))
    expect(within(dialog).getByRole('radio', { name: 'Comerciales < 7,5 t' })).toHaveAttribute('aria-checked', 'true')
    await waitFor(() => expect(api.getIadaMakesRequest).toHaveBeenCalledWith('LCV'))
    expect(within(dialog).queryByRole('button', { name: /Elige el modelo/ })).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Ver capacidades' })).toBeDisabled()
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /Elige la marca/ })).toBeEnabled())
    await user.click(within(dialog).getByRole('button', { name: /Elige la marca/ }))
    expect(await screen.findByRole('button', { name: 'Renault (EU)' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'SEAT' })).toBeNull()

    expect(client.getQueryData(queryKeys.fluidsIadaMakes('CARS'))).toEqual({ status: 'OK', items: [seat] })
    expect(client.getQueryData(queryKeys.fluidsIadaMakes('LCV'))).toEqual({ status: 'OK', items: [renault] })
    expect(client.getQueryData(queryKeys.fluidsIadaModels('CARS', 'm1'))).toBeDefined()
  })

  it('un cruce que acabó en comerciales abre en comerciales con la marca sugerida', async () => {
    mockCatalog()
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants: [variants[0]] })
    api.selectFluidsRequest.mockResolvedValue({
      status: 'OK',
      profile: castrolProfile,
      iada: {
        status: 'NONE',
        preselect: { category: 'LCV', makeId: 'r2', make: 'Renault (EU)', models: [{ modelId: 'mo1', label: 'Master' }] },
      },
    })
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
    const dialog = await screen.findByRole('dialog', { name: /IADA/ })
    expect(within(dialog).getByRole('radio', { name: 'Comerciales < 7,5 t' })).toHaveAttribute('aria-checked', 'true')
    await within(dialog).findByRole('button', { name: /Renault \(EU\)/ })
    expect(api.getIadaMakesRequest).toHaveBeenCalledWith('LCV')
    expect(api.getIadaModelsRequest).toHaveBeenCalledWith('r2')
    expect(api.getIadaMakesRequest).not.toHaveBeenCalledWith('CARS')
  })

  it('candidatos de las dos categorías: cada uno dice «Turismo» o «Comercial»', async () => {
    api.getIadaMakesRequest.mockResolvedValue({ status: 'OK', items: [] })
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants: [variants[0]] })
    api.selectFluidsRequest.mockResolvedValue({
      status: 'OK',
      profile: castrolProfile,
      iada: {
        status: 'AMBIGUOUS',
        candidates: [
          { typeId: 't1', category: 'CARS', label: 'Renault Trafic 2.0 dCi', make: 'R', model: 'Trafic', type: '2.0' },
          { typeId: 't2', category: 'LCV', label: 'Renault Master 2.3 dCi', make: 'R', model: 'Master', type: '2.3' },
        ],
      },
    })
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
    const dialog = await screen.findByRole('dialog', { name: /IADA/ })
    expect(within(dialog).getByRole('radio', { name: /Trafic/ })).toHaveTextContent('Turismo')
    expect(within(dialog).getByRole('radio', { name: /Master/ })).toHaveTextContent('Comercial')
    // «Ninguno coincide» abre la cascada en la categoría del primer candidato.
    await user.click(within(dialog).getByRole('button', { name: 'Ninguno coincide: buscar a mano' }))
    expect(within(dialog).getByRole('radio', { name: 'Turismos' })).toHaveAttribute('aria-checked', 'true')
  })

  it('candidatos de una sola categoría: sin insignia', async () => {
    api.lookupFluidsRequest.mockResolvedValue({ status: 'OK', source: 'CASTROL', variants: [variants[0]] })
    api.selectFluidsRequest.mockResolvedValue({
      status: 'OK',
      profile: castrolProfile,
      iada: {
        status: 'AMBIGUOUS',
        candidates: [
          { typeId: 't1', category: 'LCV', label: 'Master A', make: 'R', model: 'Master', type: 'A' },
          { typeId: 't2', category: 'LCV', label: 'Master B', make: 'R', model: 'Master', type: 'B' },
        ],
      },
    })
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
    const dialog = await screen.findByRole('dialog', { name: /IADA/ })
    expect(within(dialog).getByRole('radio', { name: 'Master A' })).not.toHaveTextContent('Comercial')
  })
})

describe('VehicleFluidsCard · «Abrir en su web» (T-0087)', () => {
  const EXPECTED: [string, string][] = [
    ['TotalEnergies', 'https://lubconsult.totalenergies.com/TOTALSPAIN/plate/5502NCV?configuration=68'],
    ['Elf', 'https://lubconsult.totalenergies.com/ELFSPAIN/plate/5502NCV?configuration=356'],
    ['Gulf', 'https://lubconsult.totalenergies.com/GULFSPAIN/plate/5502NCV?configuration=355'],
    [
      'Repsol',
      'https://lubricants.repsol.com/es/productos/buscador-por-matricula/?licensePlate=5502NCV&country=ES&vehicleType=car',
    ],
    ['Petronas', 'https://es.pli-petronas.com/es/lubricantes#/spain?searchMode=vrn&searchType=input&inputSearch=5502NCV'],
  ]

  it('enlaces reales a cada marca con la matrícula normalizada, en pestaña nueva y con logo decorativo', async () => {
    setup(list([]), '55-02 ncv')
    const group = await screen.findByRole('group', { name: 'Proveedores de fluidos' })
    const links = within(group).getAllByRole('link')
    expect(links.map((l) => [l.getAttribute('aria-label'), l.getAttribute('href')])).toEqual(
      EXPECTED.map(([name, href]) => [`Abrir ${name} en su web`, href]),
    )
    for (const link of links) {
      expect(link.tagName).toBe('A')
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
      expect(link).toHaveClass('h-11')
      expect(link.querySelector('img')).toHaveAttribute('alt', '')
    }
    // Los que traen datos son botones; las webs, enlaces. Sin la frase de privacidad (T-0091).
    expect(within(group).getAllByRole('button')).toHaveLength(2)
    expect(screen.queryByText(/Al pulsar un enlace/)).toBeNull()
  })

  it('pulsar un enlace no llama al backend ni gasta cupo; nada se abre solo', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const { user } = setup(list([]))
    const link = await screen.findByRole('link', { name: 'Abrir Repsol en su web' })
    expect(open).not.toHaveBeenCalled()
    link.addEventListener('click', (event) => event.preventDefault())
    await user.click(link)
    expect(api.lookupFluidsRequest).not.toHaveBeenCalled()
    expect(api.selectFluidsRequest).not.toHaveBeenCalled()
    expect(api.getIadaMakesRequest).not.toHaveBeenCalled()
    expect(api.getVehicleFluidsRequest).toHaveBeenCalledTimes(1)
    open.mockRestore()
  })

  it('con perfiles guardados también salen', async () => {
    setup(list([castrolProfile, iadaProfile]))
    expect(await screen.findByTestId('fluids-result')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /en su web$/ })).toHaveLength(5)
  })

  it('con el límite de consultas alcanzado siguen (no gastan cupo)', async () => {
    api.lookupFluidsRequest.mockRejectedValue(new ApiError('Too many', 429, { retryAfterSeconds: 600 }))
    const { user } = setup(list([]))
    await user.click(await screen.findByRole('button', { name: 'Consultar en Castrol' }))
    expect(await screen.findByTestId('fluids-rate-limited')).toBeInTheDocument()
    expect(screen.queryByTestId('fluids-provider-CASTROL')).toBeNull()
    expect(screen.queryByTestId('fluids-provider-IADA')).toBeNull()
    expect(screen.getAllByRole('link', { name: /en su web$/ })).toHaveLength(5)
  })

  it.each(['SUPERADMIN', 'ADMIN', 'RECEPTIONIST', 'MECHANIC'])('%s con la función activa los ve', async (role) => {
    auth.role = role
    setup(list([]))
    expect(await screen.findByTestId('fluids-web-TOTALENERGIES')).toBeInTheDocument()
  })

  it('ADMINISTRATION (sin permiso de consulta) no los ve aunque haya perfil', async () => {
    auth.role = 'ADMINISTRATION'
    setup(list([castrolProfile]))
    expect(await screen.findByTestId('fluids-result')).toBeInTheDocument()
    expect(screen.queryByTestId('fluids-web-TOTALENERGIES')).toBeNull()
  })

  it('plan o taller sin la función (enabled:false): no salen, ni con perfil', async () => {
    setup(list([castrolProfile], false))
    expect(await screen.findByTestId('fluids-result')).toBeInTheDocument()
    expect(screen.queryByTestId('fluids-web-TOTALENERGIES')).toBeNull()
  })

  it.each(['', 'PENDIENTE', 'SIN MATRICULA', 'ABC'])('matrícula no válida «%s»: no se pinta nada', (plate) => {
    const { container } = setup(list([]), plate)
    expect(container.querySelector('[data-testid="fluids-web-TOTALENERGIES"]')).toBeNull()
    expect(api.getVehicleFluidsRequest).not.toHaveBeenCalled()
  })
})
