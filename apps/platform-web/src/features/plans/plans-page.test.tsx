import { afterEach, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockApi, renderApp } from '@/test/render-app'

afterEach(() => {
  vi.unstubAllGlobals()
})

const owner = { id: 'u1', email: 'a@example.com', name: 'Ana', role: 'OWNER' }
const support = { id: 'u2', email: 'b@example.com', name: 'Luis', role: 'SUPPORT' }

const plan = (over: Record<string, unknown> = {}) => ({
  id: 'p1',
  code: 'BASE',
  name: 'Básico',
  features: [] as string[],
  maxUsers: null,
  maxTenants: null,
  active: true,
  isDefault: false,
  licenseCount: 0,
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
  ...over,
})

const bodyOf = (fetchMock: ReturnType<typeof mockApi>, method: string, urlEnd: string, index = 0) => {
  const calls = fetchMock.mock.calls.filter(([url, init]) => String(url).endsWith(urlEnd) && (init?.method ?? 'GET') === method)
  const init = calls[index]?.[1]
  return init?.body ? JSON.parse(String(init.body)) : undefined
}
const callsTo = (fetchMock: ReturnType<typeof mockApi>, method: string, urlEnd: string) =>
  fetchMock.mock.calls.filter(([url, init]) => String(url).endsWith(urlEnd) && (init?.method ?? 'GET') === method)

const rowOf = async (text: string) => (await screen.findByText(text)).closest('tr') as HTMLElement

it('lista los planes con sus features, límites, estado y recuento de licencias', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /plans': () => ({
      body: [
        plan({ features: ['plateLookup', 'aiEstimation'], maxUsers: 5, isDefault: true, licenseCount: 3 }),
        plan({ id: 'p2', code: 'VIEJO', name: 'Antiguo', active: false }),
      ],
    }),
  })
  renderApp('/planes')

  const row = await rowOf('Básico')
  expect(within(row).getByText('BASE')).toBeInTheDocument()
  expect(within(row).getByText('Consulta de matrículas, Presupuestos con IA')).toBeInTheDocument()
  expect(within(row).getByText('Usuarios: 5 · Talleres: Sin límite')).toBeInTheDocument()
  expect(within(row).getByText('Activo')).toBeInTheDocument()
  expect(within(row).getByText('Predeterminado')).toBeInTheDocument()
  expect(within(row).getByText('3')).toBeInTheDocument()
  const old = await rowOf('Antiguo')
  expect(within(old).getByText('Inactivo')).toBeInTheDocument()
  expect(within(old).getByText('Ninguna')).toBeInTheDocument()
})

it('crear un plan envía el código en mayúsculas, features y límites; un límite vacío no se envía', async () => {
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /plans': () => ({ body: [] }),
    'POST /plans': () => ({ status: 201, body: plan() }),
  })
  const user = userEvent.setup()
  renderApp('/planes')

  await user.click((await screen.findAllByRole('button', { name: 'Nuevo plan' }))[0])
  await user.type(await screen.findByLabelText('Código'), 'pro_2')
  await user.type(screen.getByLabelText('Nombre'), '  Profesional ')
  await user.click(screen.getByRole('switch', { name: 'Consulta de matrículas' }))
  await user.type(screen.getByLabelText('Máximo de usuarios'), '10')
  expect(screen.getAllByText(/Se aplican desde la siguiente versión/).length).toBeGreaterThan(0)
  await user.click(screen.getByRole('button', { name: 'Crear plan' }))

  await waitFor(() => expect(callsTo(fetchMock, 'POST', '/plans')).toHaveLength(1))
  const body = bodyOf(fetchMock, 'POST', '/plans')
  expect(body).toEqual({ code: 'PRO_2', name: 'Profesional', features: ['plateLookup'], maxUsers: 10, isDefault: false })
  expect(body).not.toHaveProperty('maxTenants')
})

it('no deja crear con un código inválido ni con un límite fuera de rango', async () => {
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /plans': () => ({ body: [] }),
  })
  const user = userEvent.setup()
  renderApp('/planes')

  await user.click((await screen.findAllByRole('button', { name: 'Nuevo plan' }))[0])
  await user.type(await screen.findByLabelText('Código'), 'a')
  await user.type(screen.getByLabelText('Nombre'), 'X')
  expect(screen.getByRole('button', { name: 'Crear plan' })).toBeDisabled()
  await user.type(screen.getByLabelText('Código'), 'b-')
  expect(screen.getByRole('button', { name: 'Crear plan' })).toBeDisabled()
  await user.clear(screen.getByLabelText('Código'))
  await user.type(screen.getByLabelText('Código'), 'ab')
  expect(screen.getByRole('button', { name: 'Crear plan' })).toBeEnabled()
  await user.type(screen.getByLabelText('Máximo de talleres'), '1000001')
  expect(screen.getByRole('button', { name: 'Crear plan' })).toBeDisabled()
  expect(callsTo(fetchMock, 'POST', '/plans')).toHaveLength(0)
})

it('editar un plan envía null cuando se vacía un límite y no permite cambiar el código', async () => {
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /plans': () => ({ body: [plan({ maxUsers: 5, maxTenants: 2, features: ['aiEstimation'] })] }),
    'PATCH /plans/p1': () => ({ body: plan() }),
  })
  const user = userEvent.setup()
  renderApp('/planes')

  await user.click(within(await rowOf('Básico')).getByRole('button', { name: 'Editar' }))
  expect(await screen.findByText('El código no se puede cambiar.')).toBeInTheDocument()
  expect(screen.queryByLabelText('Código')).not.toBeInTheDocument()
  expect(screen.getByRole('switch', { name: 'Presupuestos con IA' })).toHaveAttribute('aria-checked', 'true')
  await user.clear(screen.getByLabelText('Máximo de usuarios'))
  await user.click(screen.getByRole('button', { name: 'Guardar plan' }))

  await waitFor(() => expect(callsTo(fetchMock, 'PATCH', '/plans/p1')).toHaveLength(1))
  expect(bodyOf(fetchMock, 'PATCH', '/plans/p1')).toEqual({
    name: 'Básico',
    features: ['aiEstimation'],
    maxUsers: null,
    maxTenants: 2,
    isDefault: false,
  })
})

it('desactiva un plan tras confirmar y reactiva uno inactivo', async () => {
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /plans': () => ({ body: [plan(), plan({ id: 'p2', code: 'VIEJO', name: 'Antiguo', active: false })] }),
    'POST /plans/p1/deactivate': () => ({}),
    'POST /plans/p2/reactivate': () => ({}),
  })
  const user = userEvent.setup()
  renderApp('/planes')

  await user.click(within(await rowOf('Básico')).getByRole('button', { name: 'Desactivar' }))
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Desactivar' }))
  await waitFor(() => expect(callsTo(fetchMock, 'POST', '/plans/p1/deactivate')).toHaveLength(1))

  const old = await rowOf('Antiguo')
  expect(within(old).queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument()
  await user.click(within(old).getByRole('button', { name: 'Reactivar' }))
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Reactivar' }))
  await waitFor(() => expect(callsTo(fetchMock, 'POST', '/plans/p2/reactivate')).toHaveLength(1))
})

it('marcar y quitar predeterminado envía solo isDefault; el predeterminado no se puede desactivar', async () => {
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /plans': () => ({ body: [plan({ isDefault: true }), plan({ id: 'p2', code: 'PRO', name: 'Pro' })] }),
    'PATCH /plans/p1': () => ({ body: plan() }),
    'PATCH /plans/p2': () => ({ body: plan() }),
  })
  const user = userEvent.setup()
  renderApp('/planes')

  const def = await rowOf('Básico')
  expect(within(def).queryByRole('button', { name: 'Desactivar' })).not.toBeInTheDocument()
  await user.click(within(def).getByRole('button', { name: 'Quitar predeterminado' }))
  await waitFor(() => expect(callsTo(fetchMock, 'PATCH', '/plans/p1')).toHaveLength(1))
  expect(bodyOf(fetchMock, 'PATCH', '/plans/p1')).toEqual({ isDefault: false })

  await user.click(within(await rowOf('Pro')).getByRole('button', { name: 'Marcar predeterminado' }))
  await waitFor(() => expect(callsTo(fetchMock, 'PATCH', '/plans/p2')).toHaveLength(1))
  expect(bodyOf(fetchMock, 'PATCH', '/plans/p2')).toEqual({ isDefault: true })
})

it('un 409 al crear se muestra como error dentro del modal', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /plans': () => ({ body: [] }),
    'POST /plans': () => ({ status: 409, body: { statusCode: 409, message: 'Ya existe un plan con ese código.' } }),
  })
  const user = userEvent.setup()
  renderApp('/planes')

  await user.click((await screen.findAllByRole('button', { name: 'Nuevo plan' }))[0])
  await user.type(await screen.findByLabelText('Código'), 'base')
  await user.type(screen.getByLabelText('Nombre'), 'Otro')
  await user.click(screen.getByRole('button', { name: 'Crear plan' }))

  expect(await screen.findByText('Ya existe un plan con ese código.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Crear plan' })).toBeInTheDocument()
})

it('un 409 al desactivar o marcar predeterminado se muestra como error', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /plans': () => ({ body: [plan()] }),
    'PATCH /plans/p1': () => ({ status: 409, body: { statusCode: 409, message: 'Por un cambio simultáneo en el plan predeterminado.' } }),
  })
  const user = userEvent.setup()
  renderApp('/planes')

  await user.click(within(await rowOf('Básico')).getByRole('button', { name: 'Marcar predeterminado' }))
  expect(await screen.findByText('Por un cambio simultáneo en el plan predeterminado.')).toBeInTheDocument()
})

it('con SUPPORT se lee el listado pero no hay acciones ni botón de crear', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: support }),
    'GET /plans': () => ({ body: [plan()] }),
  })
  renderApp('/planes')

  const row = await rowOf('Básico')
  expect(within(row).queryByRole('button')).not.toBeInTheDocument()
  expect(screen.queryByRole('columnheader', { name: 'Acciones' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Nuevo plan' })).not.toBeInTheDocument()
})

it('pinta el HTML hostil del nombre de un plan como texto', async () => {
  const hostile = '<img src=x onerror=alert(1)><script>boom()</script>'
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /plans': () => ({ body: [plan({ name: hostile })] }),
  })
  renderApp('/planes')

  const row = await rowOf(hostile)
  expect(row.querySelector('img')).toBeNull()
  expect(row.querySelector('script')).toBeNull()
  expect(within(row).getByText(hostile)).toBeInTheDocument()
})
