import { afterEach, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockApi, renderApp } from '@/test/render-app'

afterEach(() => {
  vi.unstubAllGlobals()
})

const owner = { id: 'u1', email: 'a@example.com', name: 'Ana', role: 'OWNER' }
const support = { id: 'u2', email: 'b@example.com', name: 'Luis', role: 'SUPPORT' }

const baseInstance = {
  id: 'i1',
  name: 'Taller Norte',
  type: 'DEDICATED',
  status: 'ACTIVE',
  clientId: 'c1',
  client: { id: 'c1', name: 'Norte SL' },
  timezone: 'Europe/Madrid',
  updateDeadlineDays: 7,
  updateWindow: '03:00-05:00',
  hasRegistrationToken: false,
  registrationTokenExpiresAt: null,
  statusReason: null,
  statusChangedAt: null,
  deletedAt: null,
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
}

const baseTenant = {
  id: 't1',
  instanceId: 'i2',
  clientId: 'c1',
  client: { id: 'c1', name: 'Norte SL' },
  name: 'Taller Centro',
  platformRef: '00000000-0000-4000-8000-000000000001',
  ownerEmail: 'jefe@example.com',
  ownerActivated: false,
  hasActivationCode: true,
  activationCodeExpiresAt: '2099-01-01T00:00:00.000Z',
  status: 'PENDING',
  statusReason: null,
  statusChangedAt: null,
  deletedAt: null,
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
}

it('el listado de clientes muestra el estado de cada uno y la paginación', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /clients?page=1&pageSize=25': () => ({
      body: {
        items: [
          { id: 'c1', name: 'Norte SL', taxId: 'B123', status: 'ACTIVE', createdAt: '2026-11-01T10:00:00.000Z' },
          { id: 'c2', name: 'Sur SA', taxId: null, status: 'DELETED', createdAt: '2026-11-02T10:00:00.000Z' },
        ],
        page: 1,
        pageSize: 25,
        total: 2,
      },
    }),
  })
  renderApp('/clientes')

  const row = (await screen.findByText('Norte SL')).closest('tr') as HTMLElement
  expect(within(row).getByText('Activo')).toBeInTheDocument()
  const deleted = screen.getByText('Sur SA').closest('tr') as HTMLElement
  expect(within(deleted).getByText('Dado de baja')).toBeInTheDocument()
  expect(screen.getByText(/Página 1 de 1 · 2 clientes/)).toBeInTheDocument()
})

it('la ficha de una instancia pinta el estado y SUPPORT no ve las acciones de OWNER', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: support }),
    'GET /instances/i1': () => ({ body: { ...baseInstance, status: 'PENDING_REGISTRATION', hasRegistrationToken: true, registrationTokenExpiresAt: '2099-01-01T00:00:00.000Z' } }),
  })
  renderApp('/instancias/i1')

  expect(await screen.findByText('Pendiente de registro')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Regenerar token de registro' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Dar de baja' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Suspender' })).not.toBeInTheDocument()
})

it('OWNER ve las acciones de ciclo de vida de una instancia activa', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /instances/i1': () => ({ body: baseInstance }),
  })
  renderApp('/instancias/i1')

  expect(await screen.findByRole('button', { name: 'Suspender' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Dar de baja' })).toBeInTheDocument()
})

it('dar de baja la instancia SaaS exige escribir su nombre', async () => {
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /instances/i2': () => ({ body: { ...baseInstance, id: 'i2', name: 'SaaS Central', type: 'SAAS', clientId: null, client: null } }),
    'GET /instances/i2/tenants?page=1&pageSize=25': () => ({ body: { items: [], page: 1, pageSize: 25, total: 0 } }),
    'POST /instances/i2/delete': () => ({ body: { ok: true } }),
  })
  const user = userEvent.setup()
  renderApp('/instancias/i2')

  await user.click(await screen.findByRole('button', { name: 'Dar de baja' }))
  await user.type(await screen.findByLabelText('Motivo'), 'Cierre del servicio')
  const submit = screen.getByRole('button', { name: 'Dar de baja', hidden: false, description: '' })
  void submit
  const buttons = screen.getAllByRole('button', { name: 'Dar de baja' })
  const confirm = buttons[buttons.length - 1]
  expect(confirm).toBeDisabled()
  await user.type(screen.getByLabelText('Escribe el nombre para confirmar'), 'SaaS Central')
  expect(confirm).toBeEnabled()
  await user.click(confirm)

  await vi.waitFor(() => {
    const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/instances/i2/delete'))
    expect(call).toBeTruthy()
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ reason: 'Cierre del servicio', confirmName: 'SaaS Central' })
  })
})

it('el token de registro se muestra una vez y desaparece al cerrar el diálogo', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: support }),
    'GET /instances/i1': () => ({ body: { ...baseInstance, status: 'PENDING_REGISTRATION' } }),
    'POST /instances/i1/registration-token': () => ({ body: { secret: 'tok_SECRETO_1234', expiresAt: '2099-01-01T00:00:00.000Z' } }),
  })
  const user = userEvent.setup()
  renderApp('/instancias/i1')

  await user.click(await screen.findByRole('button', { name: 'Regenerar token de registro' }))
  await user.click(await screen.findByRole('button', { name: 'Generar token' }))

  expect(await screen.findByText('tok_SECRETO_1234')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Ya lo he guardado' }))
  await vi.waitFor(() => expect(screen.queryByText('tok_SECRETO_1234')).not.toBeInTheDocument())
})

it('regenerar el código de activación solo lo ofrece OWNER y solo en talleres pendientes', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: support }),
    'GET /instances/i2/tenants/t1': () => ({ body: baseTenant }),
  })
  renderApp('/instancias/i2/talleres/t1')

  expect(await screen.findByText('Pendiente de activar')).toBeInTheDocument()
  expect(screen.getByText('jefe@example.com')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Regenerar código de activación' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Dar de baja' })).not.toBeInTheDocument()
})

it('OWNER regenera el código de activación y el diálogo lo borra al cerrarse', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /instances/i2/tenants/t1': () => ({ body: baseTenant }),
    'POST /instances/i2/tenants/t1/activation-code': () => ({ body: { secret: 'ABCD-EFGH-JKMN-PQRS', expiresAt: '2099-01-01T00:00:00.000Z' } }),
  })
  const user = userEvent.setup()
  renderApp('/instancias/i2/talleres/t1')

  await user.click(await screen.findByRole('button', { name: 'Regenerar código de activación' }))
  await user.click(await screen.findByRole('button', { name: 'Generar código' }))
  expect(await screen.findByText('ABCD-EFGH-JKMN-PQRS')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Ya lo he guardado' }))
  await vi.waitFor(() => expect(screen.queryByText('ABCD-EFGH-JKMN-PQRS')).not.toBeInTheDocument())
})

it('el inicio muestra los recuentos por estado', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /overview': () => ({
      body: { clients: { ACTIVE: 4, DELETED: 1 }, instances: { ACTIVE: 2, SUSPENDED: 1 }, tenants: { PENDING: 3 } },
    }),
  })
  renderApp('/')

  expect(await screen.findByLabelText('Activo: 4')).toBeInTheDocument()
  expect(screen.getByLabelText('Suspendida: 1')).toBeInTheDocument()
  expect(screen.getByLabelText('Pendiente de activar: 3')).toBeInTheDocument()
})
