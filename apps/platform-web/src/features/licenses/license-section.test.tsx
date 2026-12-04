import { afterEach, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockApi, renderApp } from '@/test/render-app'

afterEach(() => {
  vi.unstubAllGlobals()
})

const owner = { id: 'u1', email: 'a@example.com', name: 'Ana', role: 'OWNER' }
const support = { id: 'u2', email: 'b@example.com', name: 'Luis', role: 'SUPPORT' }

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

const tenant = (over: Record<string, unknown> = {}) => ({
  id: 't1',
  instanceId: 'i2',
  clientId: 'c1',
  client: { id: 'c1', name: 'Norte SL' },
  name: 'Taller Centro',
  platformRef: '00000000-0000-4000-8000-000000000001',
  ownerEmail: 'jefe@example.com',
  ownerActivated: true,
  hasActivationCode: false,
  activationCodeExpiresAt: null,
  status: 'ACTIVE',
  statusReason: null,
  statusChangedAt: null,
  deletedAt: null,
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
  ...over,
})

const planRef = (over: Record<string, unknown> = {}) => ({ id: 'p1', code: 'BASE', name: 'Básico', active: true, ...over })
const planFull = (over: Record<string, unknown> = {}) => ({
  ...planRef(),
  features: [],
  maxUsers: null,
  maxTenants: null,
  isDefault: false,
  licenseCount: 0,
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
  ...over,
})

type Overrides = Record<string, boolean>
const licenseView = (overrides: Overrides = {}, plan = planRef()) => ({
  eligible: true,
  ineligibleReason: null,
  license: {
    id: 'l1',
    scope: 'INSTANCE',
    plan,
    featureOverrides: overrides,
    features: {
      plateLookup: { value: overrides.plateLookup ?? false, source: 'plateLookup' in overrides ? 'override' : 'plan' },
      aiEstimation: { value: overrides.aiEstimation ?? false, source: 'aiEstimation' in overrides ? 'override' : 'plan' },
      voiceAi: { value: overrides.voiceAi ?? false, source: 'voiceAi' in overrides ? 'override' : 'plan' },
    },
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
  },
})
const noLicense = (extra: Record<string, unknown> = {}) => ({ eligible: true, ineligibleReason: null, license: null, ...extra })

const page = <T,>(items: T[]) => ({ items, page: 1, pageSize: 25, total: items.length })
const empty = () => ({ body: page([]) })

/** Mocks de /instancias/:id (instancia, alertas, talleres y adoptados) más lo que se añada. */
function instanceApi(id: string, inst: object, extra: Record<string, () => { status?: number; body?: unknown }> = {}) {
  return {
    [`GET /instances/${id}`]: () => ({ body: inst }),
    [`GET /instances/${id}/alerts?open=true`]: () => ({ body: [] }),
    [`GET /instances/${id}/tenants?page=1&pageSize=25`]: empty,
    [`GET /instances/${id}/tenants?status=ADOPTED&page=1&pageSize=100`]: empty,
    ...extra,
  }
}

const calls = (fetchMock: ReturnType<typeof mockApi>, method: string, urlEnd: string) =>
  fetchMock.mock.calls.filter(([url, init]) => String(url).endsWith(urlEnd) && (init?.method ?? 'GET') === method)
const bodyOf = (fetchMock: ReturnType<typeof mockApi>, method: string, urlEnd: string, index = 0) => {
  const init = calls(fetchMock, method, urlEnd)[index]?.[1]
  return init?.body ? JSON.parse(String(init.body)) : undefined
}

const licenseSection = async () => (await screen.findByRole('heading', { name: 'Licencia' })).closest('section') as HTMLElement

const PLANS = [planFull({ isDefault: true }), planFull({ id: 'p2', code: 'PRO', name: 'Pro' }), planFull({ id: 'p3', code: 'OLD', name: 'Antiguo', active: false })]

async function fillReason(user: ReturnType<typeof userEvent.setup>, text = 'Acuerdo comercial') {
  await user.type(await screen.findByLabelText('Motivo'), text)
}

// ---------------------------------------------------------------- Dedicada

it('dedicada con licencia: pinta el plan, el valor efectivo de cada feature y su origen', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i1', instance(), {
      'GET /instances/i1/license': () => ({ body: licenseView({ aiEstimation: true }) }),
      'GET /plans': () => ({ body: PLANS }),
    }),
  })
  renderApp('/instancias/i1')

  const section = await licenseSection()
  expect(await within(section).findByText('Básico')).toBeInTheDocument()
  const list = within(section).getByRole('list', { name: 'Features de la licencia' })
  const [plate, ai] = within(list).getAllByRole('listitem')
  expect(within(plate).getByText('Consulta de matrículas')).toBeInTheDocument()
  expect(within(plate).getByText('Desactivada')).toBeInTheDocument()
  expect(within(plate).getByText('del plan')).toBeInTheDocument()
  expect(within(ai).getByText('Presupuestos con IA')).toBeInTheDocument()
  expect(within(ai).getByText('Activa')).toBeInTheDocument()
  expect(within(ai).getByText('sobrescrita')).toBeInTheDocument()
  expect(within(section).queryByText('Sin licencia')).not.toBeInTheDocument()
})

it('dedicada sin licencia: avisa de que arrancará en solo lectura y OWNER crea la licencia con PUT', async () => {
  let created = false
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i1', instance(), {
      'GET /instances/i1/license': () => ({ body: created ? licenseView() : noLicense() }),
      'GET /plans': () => ({ body: PLANS }),
      'PUT /instances/i1/license': () => {
        created = true
        return { body: licenseView() }
      },
    }),
  })
  const user = userEvent.setup()
  renderApp('/instancias/i1')

  const section = await licenseSection()
  const status = await within(section).findByRole('status')
  expect(within(status).getByText('Sin licencia')).toBeInTheDocument()
  expect(within(section).getByText('La instancia arrancará en solo lectura cuando el agente esté activo.')).toBeInTheDocument()

  await user.click(within(section).getByRole('button', { name: 'Crear licencia' }))
  const dialog = await screen.findByRole('dialog')
  // El plan predeterminado viene elegido; los inactivos no se ofrecen.
  expect(within(dialog).getByLabelText('Plan')).toHaveValue('p1')
  expect(within(dialog).queryByRole('option', { name: /Antiguo/ })).not.toBeInTheDocument()
  expect(within(dialog).getByRole('button', { name: 'Crear licencia' })).toBeDisabled()
  await fillReason(user)
  await user.click(within(dialog).getByRole('button', { name: 'Crear licencia' }))

  await waitFor(() => expect(calls(fetchMock, 'PUT', '/instances/i1/license')).toHaveLength(1))
  expect(bodyOf(fetchMock, 'PUT', '/instances/i1/license')).toEqual({ planId: 'p1', featureOverrides: {}, reason: 'Acuerdo comercial' })
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(await within(section).findByRole('list', { name: 'Features de la licencia' })).toBeInTheDocument()
})

it('cambiar de plan reenvía las sobrescrituras y no ofrece el plan actual', async () => {
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i1', instance(), {
      'GET /instances/i1/license': () => ({ body: licenseView({ plateLookup: true, aiEstimation: false }) }),
      'GET /plans': () => ({ body: PLANS }),
      'PUT /instances/i1/license': () => ({ body: licenseView() }),
    }),
  })
  const user = userEvent.setup()
  renderApp('/instancias/i1')

  const section = await licenseSection()
  await user.click(await within(section).findByRole('button', { name: 'Cambiar de plan' }))
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).queryByRole('option', { name: /Básico/ })).not.toBeInTheDocument()
  await user.selectOptions(within(dialog).getByLabelText('Plan'), 'p2')
  await fillReason(user, 'Sube de plan')
  await user.click(within(dialog).getByRole('button', { name: 'Cambiar plan' }))

  await waitFor(() => expect(calls(fetchMock, 'PUT', '/instances/i1/license')).toHaveLength(1))
  expect(bodyOf(fetchMock, 'PUT', '/instances/i1/license')).toEqual({
    planId: 'p2',
    featureOverrides: { plateLookup: true, aiEstimation: false },
    reason: 'Sube de plan',
  })
})

it('sobrescribir una feature cambia solo esa clave y heredar la quita', async () => {
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i1', instance(), {
      'GET /instances/i1/license': () => ({ body: licenseView({ plateLookup: true }) }),
      'GET /plans': () => ({ body: PLANS }),
      'PUT /instances/i1/license': () => ({ body: licenseView() }),
    }),
  })
  const user = userEvent.setup()
  renderApp('/instancias/i1')

  const section = await licenseSection()
  // Presupuestos con IA hereda: se puede activar; Consulta de matrículas está activada por sobrescritura.
  const aiGroup = await within(section).findByRole('group', { name: 'Sobrescribir Presupuestos con IA' })
  expect(within(aiGroup).queryByRole('button', { name: 'Heredar Presupuestos con IA' })).not.toBeInTheDocument()
  await user.click(within(aiGroup).getByRole('button', { name: 'Activar Presupuestos con IA' }))
  let dialog = await screen.findByRole('dialog')
  await fillReason(user, 'Prueba de IA')
  await user.click(within(dialog).getByRole('button', { name: 'Activar' }))
  await waitFor(() => expect(calls(fetchMock, 'PUT', '/instances/i1/license')).toHaveLength(1))
  expect(bodyOf(fetchMock, 'PUT', '/instances/i1/license', 0)).toEqual({
    planId: 'p1',
    featureOverrides: { plateLookup: true, aiEstimation: true },
    reason: 'Prueba de IA',
  })
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

  const plateGroup = within(section).getByRole('group', { name: 'Sobrescribir Consulta de matrículas' })
  expect(within(plateGroup).queryByRole('button', { name: 'Activar Consulta de matrículas' })).not.toBeInTheDocument()
  await user.click(within(plateGroup).getByRole('button', { name: 'Heredar Consulta de matrículas' }))
  dialog = await screen.findByRole('dialog')
  await fillReason(user, 'Vuelve al plan')
  await user.click(within(dialog).getByRole('button', { name: 'Heredar' }))
  await waitFor(() => expect(calls(fetchMock, 'PUT', '/instances/i1/license')).toHaveLength(2))
  expect(bodyOf(fetchMock, 'PUT', '/instances/i1/license', 1)).toEqual({ planId: 'p1', featureOverrides: {}, reason: 'Vuelve al plan' })
})

it('desactivar una feature envía false para esa clave', async () => {
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i1', instance(), {
      'GET /instances/i1/license': () => ({ body: licenseView() }),
      'GET /plans': () => ({ body: PLANS }),
      'PUT /instances/i1/license': () => ({ body: licenseView() }),
    }),
  })
  const user = userEvent.setup()
  renderApp('/instancias/i1')

  await user.click(await screen.findByRole('button', { name: 'Desactivar Consulta de matrículas' }))
  const dialog = await screen.findByRole('dialog')
  await fillReason(user)
  await user.click(within(dialog).getByRole('button', { name: 'Desactivar' }))
  await waitFor(() => expect(calls(fetchMock, 'PUT', '/instances/i1/license')).toHaveLength(1))
  expect(bodyOf(fetchMock, 'PUT', '/instances/i1/license').featureOverrides).toEqual({ plateLookup: false })
})

it('el motivo es obligatorio: con menos de 3 caracteres no se puede enviar', async () => {
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i1', instance(), {
      'GET /instances/i1/license': () => ({ body: licenseView() }),
      'GET /plans': () => ({ body: PLANS }),
    }),
  })
  const user = userEvent.setup()
  renderApp('/instancias/i1')

  await user.click(await screen.findByRole('button', { name: 'Activar Consulta de matrículas' }))
  const dialog = await screen.findByRole('dialog')
  await user.type(within(dialog).getByLabelText('Motivo'), '  ab ')
  expect(within(dialog).getByRole('button', { name: 'Activar' })).toBeDisabled()
  expect(calls(fetchMock, 'PUT', '/instances/i1/license')).toHaveLength(0)
})

it('pide el TOTP cuando la API exige re-autenticación y reintenta el PUT', async () => {
  let reauthed = false
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i1', instance(), {
      'GET /instances/i1/license': () => ({ body: licenseView() }),
      'GET /plans': () => ({ body: PLANS }),
      'POST /auth/reauth': () => {
        reauthed = true
        return { body: { ok: true } }
      },
      'PUT /instances/i1/license': () =>
        reauthed ? { body: licenseView({ plateLookup: true }) } : { status: 403, body: { code: 'REAUTH_REQUIRED', message: 'Confirma tu identidad.' } },
    }),
  })
  const user = userEvent.setup()
  renderApp('/instancias/i1')

  await user.click(await screen.findByRole('button', { name: 'Activar Consulta de matrículas' }))
  await fillReason(user)
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Activar' }))
  await user.type(await screen.findByLabelText('Código de verificación'), '123456')
  await user.click(screen.getByRole('button', { name: 'Confirmar' }))

  await waitFor(() => expect(calls(fetchMock, 'PUT', '/instances/i1/license')).toHaveLength(2))
  expect(bodyOf(fetchMock, 'PUT', '/instances/i1/license', 1)).toEqual(bodyOf(fetchMock, 'PUT', '/instances/i1/license', 0))
})

it('un 409 del PUT se muestra dentro del modal y no lo cierra', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i1', instance(), {
      'GET /instances/i1/license': () => ({ body: noLicense() }),
      'GET /plans': () => ({ body: PLANS }),
      'PUT /instances/i1/license': () => ({
        status: 409,
        body: { statusCode: 409, message: 'El plan está desactivado: no admite licencias nuevas ni cambios a él.' },
      }),
    }),
  })
  const user = userEvent.setup()
  renderApp('/instancias/i1')

  await user.click(await screen.findByRole('button', { name: 'Crear licencia' }))
  await fillReason(user)
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Crear licencia' }))
  expect(await screen.findByText('El plan está desactivado: no admite licencias nuevas ni cambios a él.')).toBeInTheDocument()
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})

it('con SUPPORT solo se lee la licencia: sin crear, cambiar ni sobrescribir', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: support }),
    ...instanceApi('i1', instance(), {
      'GET /instances/i1/license': () => ({ body: licenseView({ plateLookup: true }) }),
      'GET /plans': () => ({ body: PLANS }),
    }),
  })
  renderApp('/instancias/i1')

  const section = await licenseSection()
  expect(await within(section).findByRole('list', { name: 'Features de la licencia' })).toBeInTheDocument()
  expect(within(section).queryByRole('button')).not.toBeInTheDocument()
  expect(within(section).queryByRole('group')).not.toBeInTheDocument()
})

it('con SUPPORT y sin licencia se ve el aviso pero no el botón de crear', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: support }),
    ...instanceApi('i1', instance(), {
      'GET /instances/i1/license': () => ({ body: noLicense() }),
      'GET /plans': () => ({ body: PLANS }),
    }),
  })
  renderApp('/instancias/i1')

  const section = await licenseSection()
  expect(await within(section).findByRole('status')).toBeInTheDocument()
  expect(within(section).queryByRole('button', { name: 'Crear licencia' })).not.toBeInTheDocument()
})

it('el nombre hostil del plan y de la licencia se pinta como texto', async () => {
  const hostile = '<img src=x onerror=alert(1)>Plan'
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i1', instance(), {
      'GET /instances/i1/license': () => ({ body: licenseView({}, planRef({ name: hostile })) }),
      'GET /plans': () => ({ body: [planFull({ name: hostile })] }),
    }),
  })
  renderApp('/instancias/i1')

  const section = await licenseSection()
  expect(await within(section).findByText(hostile)).toBeInTheDocument()
  expect(section.querySelector('img')).toBeNull()
})

it('el plan inactivo de una licencia existente se marca como "Plan inactivo"', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i1', instance(), {
      'GET /instances/i1/license': () => ({ body: licenseView({}, planRef({ active: false })) }),
      'GET /plans': () => ({ body: PLANS }),
    }),
  })
  renderApp('/instancias/i1')
  expect(await within(await licenseSection()).findByText('Plan inactivo')).toBeInTheDocument()
})

it('una instancia SaaS no muestra la sección de licencia (la licencia es de cada taller)', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i2', instance({ id: 'i2', type: 'SAAS', clientId: null, client: null })),
  })
  renderApp('/instancias/i2')
  await screen.findByRole('heading', { name: 'Estado' })
  expect(screen.queryByRole('heading', { name: 'Licencia' })).not.toBeInTheDocument()
})

// ---------------------------------------------------------------- Taller

function tenantApi(t: object, extra: Record<string, () => { status?: number; body?: unknown }> = {}, instanceId = 'i2') {
  return {
    'GET /auth/me': () => ({ body: owner }),
    [`GET /instances/${instanceId}/tenants/t1`]: () => ({ body: t }),
    'GET /plans': () => ({ body: PLANS }),
    ...extra,
  }
}

it('taller de la SaaS sin licencia: avisa de que no cambia lo que ya tiene y OWNER la crea', async () => {
  const fetchMock = mockApi(
    tenantApi(tenant(), {
      'GET /instances/i2/tenants/t1/license': () => ({ body: noLicense() }),
      'PUT /instances/i2/tenants/t1/license': () => ({ body: licenseView() }),
    }),
  )
  const user = userEvent.setup()
  renderApp('/instancias/i2/talleres/t1')

  const section = await licenseSection()
  expect(await within(section).findByText('No cambia lo que ya tiene el taller mientras no exista licencia.')).toBeInTheDocument()
  expect(within(section).getByRole('status')).toHaveTextContent('Sin licencia')
  await user.click(within(section).getByRole('button', { name: 'Crear licencia' }))
  const dialog = await screen.findByRole('dialog')
  await user.selectOptions(within(dialog).getByLabelText('Plan'), 'p2')
  await fillReason(user)
  await user.click(within(dialog).getByRole('button', { name: 'Crear licencia' }))

  await waitFor(() => expect(calls(fetchMock, 'PUT', '/instances/i2/tenants/t1/license')).toHaveLength(1))
  expect(bodyOf(fetchMock, 'PUT', '/instances/i2/tenants/t1/license')).toEqual({
    planId: 'p2',
    featureOverrides: {},
    reason: 'Acuerdo comercial',
  })
})

it('taller con licencia: sobrescribe una feature por la ruta del taller', async () => {
  const fetchMock = mockApi(
    tenantApi(tenant(), {
      'GET /instances/i2/tenants/t1/license': () => ({ body: licenseView({ aiEstimation: false }) }),
      'PUT /instances/i2/tenants/t1/license': () => ({ body: licenseView() }),
    }),
  )
  const user = userEvent.setup()
  renderApp('/instancias/i2/talleres/t1')

  await user.click(await screen.findByRole('button', { name: 'Activar Consulta de matrículas' }))
  await fillReason(user)
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Activar' }))
  await waitFor(() => expect(calls(fetchMock, 'PUT', '/instances/i2/tenants/t1/license')).toHaveLength(1))
  expect(bodyOf(fetchMock, 'PUT', '/instances/i2/tenants/t1/license').featureOverrides).toEqual({
    aiEstimation: false,
    plateLookup: true,
  })
})

it('un taller ADOPTED sin asignar muestra el motivo y ninguna acción de licencia', async () => {
  mockApi(
    tenantApi(tenant({ status: 'ADOPTED', clientId: null, client: null, ownerEmail: null }), {
      'GET /instances/i2/tenants/t1/license': () => ({
        body: { eligible: false, ineligibleReason: 'Asigna primero el taller a un cliente.', license: null },
      }),
    }),
  )
  renderApp('/instancias/i2/talleres/t1')

  const section = await licenseSection()
  expect(await within(section).findByText('Asigna primero el taller a un cliente.')).toBeInTheDocument()
  expect(within(section).queryByRole('button')).not.toBeInTheDocument()
  expect(within(section).queryByRole('status')).not.toBeInTheDocument()
})

it('un taller de una dedicada usa la licencia de la instancia y enlaza a ella', async () => {
  mockApi(
    tenantApi(
      tenant({ instanceId: 'i1' }),
      {
        'GET /instances/i1/tenants/t1/license': () => ({
          body: { eligible: false, ineligibleReason: 'Este taller usa la licencia de la instancia dedicada.', license: null },
        }),
      },
      'i1',
    ),
  )
  renderApp('/instancias/i1/talleres/t1')

  const section = await licenseSection()
  expect(await within(section).findByText('Este taller usa la licencia de la instancia dedicada.')).toBeInTheDocument()
  expect(within(section).getByRole('link', { name: 'Ver la licencia de la instancia' })).toHaveAttribute('href', '/instancias/i1')
  expect(within(section).queryByRole('button')).not.toBeInTheDocument()
})

it('un taller dado de baja con licencia la muestra en solo lectura y con el motivo', async () => {
  mockApi(
    tenantApi(tenant({ status: 'DELETED' }), {
      'GET /instances/i2/tenants/t1/license': () => ({
        body: { ...licenseView(), eligible: false, ineligibleReason: 'El taller está dado de baja.' },
      }),
    }),
  )
  renderApp('/instancias/i2/talleres/t1')

  const section = await licenseSection()
  expect(await within(section).findByText('El taller está dado de baja.')).toBeInTheDocument()
  expect(within(section).getByRole('list', { name: 'Features de la licencia' })).toBeInTheDocument()
  expect(within(section).queryByRole('button')).not.toBeInTheDocument()
})

it('con SUPPORT, la licencia de un taller sin licencia solo se lee', async () => {
  mockApi({
    ...tenantApi(tenant(), { 'GET /instances/i2/tenants/t1/license': () => ({ body: noLicense() }) }),
    'GET /auth/me': () => ({ body: support }),
  })
  renderApp('/instancias/i2/talleres/t1')

  const section = await licenseSection()
  expect(await within(section).findByRole('status')).toHaveTextContent('Sin licencia')
  expect(within(section).queryByRole('button')).not.toBeInTheDocument()
})
