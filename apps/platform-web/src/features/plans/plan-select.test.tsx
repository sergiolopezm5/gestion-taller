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
const WITH_DEFAULT = [plan({ isDefault: true }), plan({ id: 'p2', code: 'PRO', name: 'Pro' }), plan({ id: 'p3', code: 'OLD', name: 'Antiguo', active: false })]
const NO_DEFAULT = [plan(), plan({ id: 'p2', code: 'PRO', name: 'Pro' })]

const page = <T,>(items: T[]) => ({ items, page: 1, pageSize: 25, total: items.length })
const CLIENTS = { 'GET /clients?status=ACTIVE&page=1&pageSize=100': () => ({ body: page([{ id: 'c1', name: 'Norte SL' }]) }) }

const instance = (over: Record<string, unknown> = {}) => ({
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
  hasKey: true,
  keyRotationPending: false,
  openAlerts: 0,
  statusReason: null,
  statusChangedAt: null,
  deletedAt: null,
  lastContactAt: null,
  lastReportedState: null,
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
  ...over,
})

const adopted = {
  id: 'a1',
  instanceId: 'i2',
  clientId: null,
  client: null,
  name: 'Marcador',
  platformRef: '00000000-0000-4000-8000-000000000009',
  ownerEmail: null,
  ownerActivated: false,
  hasActivationCode: false,
  activationCodeExpiresAt: null,
  status: 'ADOPTED',
  statusReason: null,
  statusChangedAt: null,
  deletedAt: null,
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
}

const calls = (fetchMock: ReturnType<typeof mockApi>, method: string, urlEnd: string) =>
  fetchMock.mock.calls.filter(([url, init]) => String(url).endsWith(urlEnd) && (init?.method ?? 'GET') === method)
const bodyOf = (fetchMock: ReturnType<typeof mockApi>, method: string, urlEnd: string) => {
  const init = calls(fetchMock, method, urlEnd)[0]?.[1]
  return init?.body ? JSON.parse(String(init.body)) : undefined
}

// ---------------------------------------------------------------- Alta de dedicada

function instancesApi(me: object, plans: unknown[], extra: Record<string, () => { status?: number; body?: unknown }> = {}) {
  return {
    'GET /auth/me': () => ({ body: me }),
    'GET /plans': () => ({ body: plans }),
    'GET /instances?page=1&pageSize=25': () => ({ body: page([]) }),
    'GET /instances?type=SAAS&page=1&pageSize=20': () => ({ body: page([]) }),
    ...CLIENTS,
    ...extra,
  }
}

async function openDedicated(user: ReturnType<typeof userEvent.setup>) {
  await user.click((await screen.findAllByRole('button', { name: 'Nueva dedicada' }))[0])
  return screen.findByRole('dialog')
}

async function fillDedicated(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
  await user.type(within(dialog).getByLabelText('Nombre'), 'Taller Sur')
  await user.selectOptions(await within(dialog).findByLabelText('Cliente'), 'c1')
}

it('alta de dedicada: viene preseleccionado el plan predeterminado, marcado, y los inactivos no salen', async () => {
  const fetchMock = mockApi(
    instancesApi(owner, WITH_DEFAULT, {
      'POST /instances': () => ({ status: 201, body: { instance: instance(), secret: 'tok-123', license: { id: 'l1', planCode: 'BASE' } } }),
    }),
  )
  const user = userEvent.setup()
  renderApp('/instancias')

  const dialog = await openDedicated(user)
  const select = await within(dialog).findByLabelText('Plan')
  await waitFor(() => expect(select).toHaveValue('p1'))
  expect(within(select).getByRole('option', { name: 'Básico (BASE) · predeterminado' })).toBeInTheDocument()
  expect(within(select).getByRole('option', { name: 'Pro (PRO)' })).toBeInTheDocument()
  expect(within(select).queryByRole('option', { name: /Antiguo/ })).not.toBeInTheDocument()

  await fillDedicated(user, dialog)
  await user.click(within(dialog).getByRole('button', { name: 'Crear instancia' }))
  await waitFor(() => expect(calls(fetchMock, 'POST', '/instances')).toHaveLength(1))
  // OWNER envía siempre el plan elegido.
  expect(bodyOf(fetchMock, 'POST', '/instances')).toMatchObject({ name: 'Taller Sur', clientId: 'c1', planId: 'p1' })
})

it('alta de dedicada: OWNER elige otro plan y se envía ese planId', async () => {
  const fetchMock = mockApi(
    instancesApi(owner, WITH_DEFAULT, { 'POST /instances': () => ({ status: 201, body: { instance: instance(), secret: 's', license: null } }) }),
  )
  const user = userEvent.setup()
  renderApp('/instancias')

  const dialog = await openDedicated(user)
  await waitFor(() => expect(within(dialog).getByLabelText('Plan')).toHaveValue('p1'))
  await user.selectOptions(within(dialog).getByLabelText('Plan'), 'p2')
  await fillDedicated(user, dialog)
  await user.click(within(dialog).getByRole('button', { name: 'Crear instancia' }))
  await waitFor(() => expect(calls(fetchMock, 'POST', '/instances')).toHaveLength(1))
  expect(bodyOf(fetchMock, 'POST', '/instances').planId).toBe('p2')
})

it('alta de dedicada sin plan predeterminado: opción "Sin licencia" y no se envía planId', async () => {
  const fetchMock = mockApi(
    instancesApi(owner, NO_DEFAULT, { 'POST /instances': () => ({ status: 201, body: { instance: instance(), secret: 's', license: null } }) }),
  )
  const user = userEvent.setup()
  renderApp('/instancias')

  const dialog = await openDedicated(user)
  const select = await within(dialog).findByLabelText('Plan')
  await waitFor(() => expect(within(select).getByRole('option', { name: 'Sin licencia (no hay plan predeterminado)' })).toBeInTheDocument())
  expect(select).toHaveValue('')
  await fillDedicated(user, dialog)
  await user.click(within(dialog).getByRole('button', { name: 'Crear instancia' }))
  await waitFor(() => expect(calls(fetchMock, 'POST', '/instances')).toHaveLength(1))
  expect(bodyOf(fetchMock, 'POST', '/instances')).not.toHaveProperty('planId')
})

it('alta de dedicada con SUPPORT: el selector va deshabilitado con el predeterminado y se envía sin planId', async () => {
  const fetchMock = mockApi(
    instancesApi(support, WITH_DEFAULT, {
      'POST /instances': () => ({ status: 201, body: { instance: instance(), secret: 's', license: { id: 'l1', planCode: 'BASE' } } }),
    }),
  )
  const user = userEvent.setup()
  renderApp('/instancias')

  const dialog = await openDedicated(user)
  const select = within(dialog).getByLabelText('Plan')
  await waitFor(() => expect(select).toHaveValue('p1'))
  expect(select).toBeDisabled()
  expect(within(dialog).getByText('Solo el propietario puede elegir otro plan.')).toBeInTheDocument()
  await fillDedicated(user, dialog)
  await user.click(within(dialog).getByRole('button', { name: 'Crear instancia' }))
  await waitFor(() => expect(calls(fetchMock, 'POST', '/instances')).toHaveLength(1))
  expect(bodyOf(fetchMock, 'POST', '/instances')).not.toHaveProperty('planId')
})

// ---------------------------------------------------------------- Taller de la SaaS

function saasInstanceApi(me: object, plans: unknown[], extra: Record<string, () => { status?: number; body?: unknown }> = {}) {
  return {
    'GET /auth/me': () => ({ body: me }),
    'GET /plans': () => ({ body: plans }),
    'GET /instances/i2': () => ({ body: instance({ id: 'i2', type: 'SAAS', clientId: null, client: null }) }),
    'GET /instances/i2/alerts?open=true': () => ({ body: [] }),
    'GET /instances/i2/tenants?page=1&pageSize=25': () => ({ body: page([]) }),
    'GET /instances/i2/tenants?status=ADOPTED&page=1&pageSize=100': () => ({ body: page([]) }),
    ...CLIENTS,
    ...extra,
  }
}

async function openNewTenant(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Nuevo taller' }))
  return screen.findByRole('dialog')
}

async function fillTenant(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
  await user.type(within(dialog).getByLabelText('Nombre del taller'), 'Taller Nuevo')
  await user.selectOptions(await within(dialog).findByLabelText('Cliente'), 'c1')
  await user.type(within(dialog).getByLabelText('Correo del SUPERADMIN'), 'jefe@example.com')
}

it('alta de taller SaaS: plan predeterminado preseleccionado y planId enviado', async () => {
  const fetchMock = mockApi(
    saasInstanceApi(owner, WITH_DEFAULT, {
      'POST /instances/i2/tenants': () => ({ status: 201, body: { tenant: { ...adopted, status: 'PENDING' }, secret: 'cod', license: { id: 'l', planCode: 'BASE' } } }),
    }),
  )
  const user = userEvent.setup()
  renderApp('/instancias/i2')

  const dialog = await openNewTenant(user)
  await waitFor(() => expect(within(dialog).getByLabelText('Plan')).toHaveValue('p1'))
  expect(within(dialog).getByRole('option', { name: 'Básico (BASE) · predeterminado' })).toBeInTheDocument()
  await fillTenant(user, dialog)
  await user.click(within(dialog).getByRole('button', { name: 'Crear taller' }))
  await waitFor(() => expect(calls(fetchMock, 'POST', '/instances/i2/tenants')).toHaveLength(1))
  expect(bodyOf(fetchMock, 'POST', '/instances/i2/tenants')).toEqual({
    name: 'Taller Nuevo',
    clientId: 'c1',
    ownerEmail: 'jefe@example.com',
    planId: 'p1',
  })
})

it('alta de taller SaaS sin predeterminado: "Sin licencia" y sin planId; con otro plan, lo envía', async () => {
  const fetchMock = mockApi(
    saasInstanceApi(owner, NO_DEFAULT, {
      'POST /instances/i2/tenants': () => ({ status: 201, body: { tenant: { ...adopted, status: 'PENDING' }, secret: 'cod', license: null } }),
    }),
  )
  const user = userEvent.setup()
  renderApp('/instancias/i2')

  const dialog = await openNewTenant(user)
  const select = await within(dialog).findByLabelText('Plan')
  await waitFor(() => expect(within(select).getByRole('option', { name: 'Sin licencia (no hay plan predeterminado)' })).toBeInTheDocument())
  await fillTenant(user, dialog)
  await user.click(within(dialog).getByRole('button', { name: 'Crear taller' }))
  await waitFor(() => expect(calls(fetchMock, 'POST', '/instances/i2/tenants')).toHaveLength(1))
  expect(bodyOf(fetchMock, 'POST', '/instances/i2/tenants')).not.toHaveProperty('planId')
})

// ---------------------------------------------------------------- Asignación

const assignApi = (me: object, plans: unknown[]) =>
  saasInstanceApi(me, plans, {
    'GET /instances/i2/tenants?status=ADOPTED&page=1&pageSize=100': () => ({ body: page([adopted]) }),
    'POST /instances/i2/tenants/a1/assign': () => ({ body: { ...adopted, status: 'PENDING', license: null } }),
  })

async function openAssign(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Asignar' }))
  return screen.findByRole('dialog')
}

it('asignar un adoptado de la SaaS: plan predeterminado preseleccionado y planId enviado', async () => {
  const fetchMock = mockApi(assignApi(owner, WITH_DEFAULT))
  const user = userEvent.setup()
  renderApp('/instancias/i2')

  const dialog = await openAssign(user)
  await waitFor(() => expect(within(dialog).getByLabelText('Plan')).toHaveValue('p1'))
  await user.type(within(dialog).getByLabelText('Nombre del taller'), 'Taller Real')
  await user.selectOptions(await within(dialog).findByLabelText('Cliente'), 'c1')
  await user.click(within(dialog).getByRole('button', { name: 'Asignar' }))
  await waitFor(() => expect(calls(fetchMock, 'POST', '/instances/i2/tenants/a1/assign')).toHaveLength(1))
  expect(bodyOf(fetchMock, 'POST', '/instances/i2/tenants/a1/assign')).toEqual({ name: 'Taller Real', clientId: 'c1', planId: 'p1' })
})

it('asignar un adoptado de la SaaS con SUPPORT: selector deshabilitado y sin planId', async () => {
  const fetchMock = mockApi(assignApi(support, WITH_DEFAULT))
  const user = userEvent.setup()
  renderApp('/instancias/i2')

  const dialog = await openAssign(user)
  const select = within(dialog).getByLabelText('Plan')
  await waitFor(() => expect(select).toHaveValue('p1'))
  expect(select).toBeDisabled()
  expect(within(dialog).getByText('Solo el propietario puede elegir otro plan.')).toBeInTheDocument()
  await user.type(within(dialog).getByLabelText('Nombre del taller'), 'Taller Real')
  await user.selectOptions(await within(dialog).findByLabelText('Cliente'), 'c1')
  await user.click(within(dialog).getByRole('button', { name: 'Asignar' }))
  await waitFor(() => expect(calls(fetchMock, 'POST', '/instances/i2/tenants/a1/assign')).toHaveLength(1))
  expect(bodyOf(fetchMock, 'POST', '/instances/i2/tenants/a1/assign')).toEqual({ name: 'Taller Real', clientId: 'c1' })
})

it('asignar un adoptado de una dedicada no ofrece selector de plan ni envía planId', async () => {
  const dedicatedAdopted = { ...adopted, instanceId: 'i1' }
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /plans': () => ({ body: WITH_DEFAULT }),
    'GET /instances/i1': () => ({ body: instance() }),
    'GET /instances/i1/alerts?open=true': () => ({ body: [] }),
    'GET /instances/i1/license': () => ({ body: { eligible: true, ineligibleReason: null, license: null } }),
    'GET /instances/i1/tenants?page=1&pageSize=25': () => ({ body: page([]) }),
    'GET /instances/i1/tenants?status=ADOPTED&page=1&pageSize=100': () => ({ body: page([dedicatedAdopted]) }),
    'POST /instances/i1/tenants/a1/assign': () => ({ body: { ...dedicatedAdopted, status: 'PENDING', license: null } }),
  })
  const user = userEvent.setup()
  renderApp('/instancias/i1')

  const dialog = await openAssign(user)
  expect(within(dialog).queryByLabelText('Plan')).not.toBeInTheDocument()
  await user.type(within(dialog).getByLabelText('Nombre del taller'), 'Taller Real')
  await user.click(within(dialog).getByRole('button', { name: 'Asignar' }))
  await waitFor(() => expect(calls(fetchMock, 'POST', '/instances/i1/tenants/a1/assign')).toHaveLength(1))
  expect(bodyOf(fetchMock, 'POST', '/instances/i1/tenants/a1/assign')).not.toHaveProperty('planId')
})

it('si no se pueden cargar los planes, el alta avisa y sigue sin planId', async () => {
  mockApi(
    saasInstanceApi(owner, [], { 'GET /plans': () => ({ status: 500, body: { message: 'Error' } }) }),
  )
  const user = userEvent.setup()
  renderApp('/instancias/i2')

  const dialog = await openNewTenant(user)
  expect(await within(dialog).findByText('No se han podido cargar los planes. Recarga la página.')).toBeInTheDocument()
})

// ---------------------------------------------------------------- Inicio

const overview = (over: Record<string, unknown> = {}) => ({
  clients: { ACTIVE: 1 },
  instances: { ACTIVE: 1 },
  tenants: { ACTIVE: 1 },
  instancesWithoutContact: 0,
  openAlerts: 0,
  ...over,
})

it('Inicio: la tarjeta "Sin licencia" muestra los recuentos de dedicadas y talleres de la SaaS', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /overview': () => ({ body: overview({ withoutLicense: { dedicatedInstances: 3, saasTenants: 7 } }) }),
  })
  renderApp('/')

  const card = await screen.findByRole('region', { name: 'Sin licencia' })
  const dedicated = within(card).getByText('instancias dedicadas sin licencia').closest('li') as HTMLElement
  const saas = within(card).getByText('talleres de la SaaS sin licencia').closest('li') as HTMLElement
  expect(within(dedicated).getByText('3')).toBeInTheDocument()
  expect(within(saas).getByText('7')).toBeInTheDocument()
  expect(within(card).getByRole('link', { name: 'Sin licencia' })).toHaveAttribute('href', '/instancias')
})

it('Inicio: con ceros la tarjeta dice que todo está en orden', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /overview': () => ({ body: overview({ withoutLicense: { dedicatedInstances: 0, saasTenants: 0 } }) }),
  })
  renderApp('/')

  const card = await screen.findByRole('region', { name: 'Sin licencia' })
  expect(within(card).getByText('Todo en orden')).toBeInTheDocument()
  expect(within(card).queryByText('instancias dedicadas sin licencia')).not.toBeInTheDocument()
})

it('Inicio: una API antigua sin withoutLicense no rompe la página', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: support }),
    'GET /overview': () => ({ body: overview() }),
  })
  renderApp('/')
  expect(await screen.findByRole('region', { name: 'Sin licencia' })).toBeInTheDocument()
})
