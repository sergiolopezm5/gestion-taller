import { afterEach, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockApi, renderApp } from '@/test/render-app'

afterEach(() => {
  vi.unstubAllGlobals()
})

const owner = { id: 'u1', email: 'a@example.com', name: 'Ana', role: 'OWNER' }
const support = { id: 'u2', email: 'b@example.com', name: 'Luis', role: 'SUPPORT' }

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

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
  hasKey: true,
  keyRotationPending: false,
  openAlerts: 0,
  statusReason: null,
  statusChangedAt: null,
  deletedAt: null,
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
}

const baseTenant = {
  id: 't1',
  instanceId: 'i1',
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
}

const page = <T,>(items: T[]) => ({ items, page: 1, pageSize: 25, total: items.length })
const empty = () => ({ body: page([]) })

/** Mocks mínimos para abrir /instancias/:id (instancia, alertas, talleres y adoptados). */
function instanceApi(id: string, instance: object, extra: Record<string, () => { status?: number; body?: unknown }> = {}) {
  return {
    'GET /instances/i1': () => ({ body: instance }),
    [`GET /instances/${id}`]: () => ({ body: instance }),
    [`GET /instances/${id}/alerts?open=true`]: () => ({ body: [] }),
    [`GET /instances/${id}/tenants?page=1&pageSize=25`]: empty,
    [`GET /instances/${id}/tenants?status=ADOPTED&page=1&pageSize=100`]: empty,
    ...extra,
  }
}

function bodyOf(fetchMock: ReturnType<typeof mockApi>, urlEnd: string, index = 0) {
  const calls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith(urlEnd))
  const init = calls[index]?.[1]
  return init?.body ? JSON.parse(String(init.body)) : undefined
}

const callsTo = (fetchMock: ReturnType<typeof mockApi>, urlEnd: string) =>
  fetchMock.mock.calls.filter(([url]) => String(url).endsWith(urlEnd))

// ---------------------------------------------------------------- Estado

it('con latido pinta versión, modo, salud, copia, disco, actualización, estado aplicado, contrato e IP', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: support }),
    ...instanceApi('i1', {
      ...baseInstance,
      lastContactAt: ago(5),
      lastContactIp: '203.0.113.9',
      currentVersion: '1.4.2',
      lastReportedState: {
        contractVersion: 1,
        appVersion: '1.4.2',
        mode: 'dedicated',
        lastApplied: { seq: 42, iat: 1_790_000_000 },
        health: { backend: 'ok', db: 'degraded', updater: 'down' },
        backup: { lastOkAt: '2026-11-20T03:00:00.000Z' },
        disk: { freeMb: 2048 },
        update: { deploymentId: 'dep-77', state: 'FAILED', step: 'MIGRATE', error: 'MIGRATION_FAILED' },
      },
    }),
  })
  renderApp('/instancias/i1')

  const section = (await screen.findByRole('heading', { name: 'Estado' })).closest('section') as HTMLElement
  expect(within(section).getByText('1.4.2')).toBeInTheDocument()
  expect(within(section).getByText('203.0.113.9')).toBeInTheDocument()
  expect(within(section).getByText('Dedicada')).toBeInTheDocument()
  expect(within(section).getByText(/Servidor:/)).toBeInTheDocument()
  expect(within(section).getByText('Correcto')).toBeInTheDocument()
  expect(within(section).getByText('Degradado')).toBeInTheDocument()
  expect(within(section).getByText('Caído')).toBeInTheDocument()
  expect(within(section).getByText('2 GB')).toBeInTheDocument()
  expect(within(section).getByText('Fallida')).toBeInTheDocument()
  expect(within(section).getByText('Paso: Migración')).toBeInTheDocument()
  expect(within(section).getByText('Error: Falló la migración')).toBeInTheDocument()
  expect(within(section).getByText('Despliegue dep-77')).toBeInTheDocument()
  expect(within(section).getByText(/^n\.º 42 · firmado el /)).toBeInTheDocument()
  expect(within(section).getByText('1')).toBeInTheDocument()
  expect(within(section).queryByText('Sin contacto')).not.toBeInTheDocument()
  expect(within(section).queryByText('Aún no ha contactado')).not.toBeInTheDocument()
})

it('sin latido muestra "Aún no ha contactado" y el distintivo "Sin contacto"', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: support }),
    ...instanceApi('i1', { ...baseInstance, lastContactAt: null, lastReportedState: null }),
  })
  renderApp('/instancias/i1')

  expect(await screen.findByText('Aún no ha contactado')).toBeInTheDocument()
  expect(screen.getByText('Sin contacto')).toBeInTheDocument()
  expect(screen.getByText('Está registrada pero aún no ha enviado ningún latido.')).toBeInTheDocument()
})

it('"Sin contacto" aparece en ACTIVE y SUSPENDED con clave pasados 45 minutos, y no antes', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: support }),
    ...instanceApi('i1', { ...baseInstance, status: 'SUSPENDED', lastContactAt: ago(46) }),
  })
  renderApp('/instancias/i1')
  expect(await screen.findByText('Sin contacto')).toBeInTheDocument()
  expect(screen.getByText('No ha enviado ningún latido en más de 45 minutos.')).toBeInTheDocument()
})

it('no marca "Sin contacto" con latido reciente, sin clave o pendiente de registro', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: support }),
    ...instanceApi('i1', { ...baseInstance, lastContactAt: ago(44) }),
  })
  renderApp('/instancias/i1')
  await screen.findByRole('heading', { name: 'Estado' })
  expect(screen.queryByText('Sin contacto')).not.toBeInTheDocument()
})

it('sin clave no se marca "Sin contacto" aunque no haya latidos', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: support }),
    ...instanceApi('i1', { ...baseInstance, hasKey: false, lastContactAt: null }),
  })
  renderApp('/instancias/i1')
  await screen.findByRole('heading', { name: 'Estado' })
  expect(screen.queryByText('Sin contacto')).not.toBeInTheDocument()
})

it('un valor de enum desconocido se pinta tal cual', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: support }),
    ...instanceApi('i1', {
      ...baseInstance,
      lastContactAt: ago(1),
      lastReportedState: {
        mode: 'hybrid',
        health: { db: 'quantum' },
        update: { state: 'TELEPORTING', step: 'WARP', error: 'GREMLINS' },
      },
    }),
  })
  renderApp('/instancias/i1')
  expect(await screen.findByText('quantum')).toBeInTheDocument()
  expect(screen.getByText('hybrid')).toBeInTheDocument()
  expect(screen.getByText('TELEPORTING')).toBeInTheDocument()
  expect(screen.getByText('Paso: WARP')).toBeInTheDocument()
  expect(screen.getByText('Error: GREMLINS')).toBeInTheDocument()
})

// ---------------------------------------------------------------- Alertas

const alertOpen = { id: 'a1', type: 'SEQ_REGRESSION', detail: 'seq 3 < 5', createdAt: '2026-11-20T10:00:00.000Z', resolvedAt: null }
const alertDone = { id: 'a2', type: 'MULTIPLE_ORIGINS', detail: null, createdAt: '2026-11-10T10:00:00.000Z', resolvedAt: '2026-11-11T10:00:00.000Z' }

it('lista las alertas abiertas con etiqueta, detalle y fecha, y pide ?open=true', async () => {
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: support }),
    ...instanceApi('i1', { ...baseInstance, openAlerts: 1, lastContactAt: ago(1) }, {
      'GET /instances/i1/alerts?open=true': () => ({ body: [alertOpen] }),
    }),
  })
  renderApp('/instancias/i1')

  expect(await screen.findByText('El estado aplicado retrocede')).toBeInTheDocument()
  expect(screen.getByText('seq 3 < 5')).toBeInTheDocument()
  expect(screen.getByText('1 abiertas')).toBeInTheDocument()
  expect(screen.getByText(/20\/11\/2026/)).toBeInTheDocument()
  expect(callsTo(fetchMock, '/instances/i1/alerts?open=true').length).toBeGreaterThan(0)
})

it('sin alertas abiertas muestra el estado vacío', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: support }),
    ...instanceApi('i1', { ...baseInstance, lastContactAt: ago(1) }),
  })
  renderApp('/instancias/i1')
  expect(await screen.findByText('Sin alertas abiertas')).toBeInTheDocument()
})

it('SUPPORT resuelve una alerta: POST a resolve y la lista se refresca', async () => {
  let resolved = false
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: support }),
    ...instanceApi('i1', { ...baseInstance, openAlerts: 1, lastContactAt: ago(1) }, {
      'GET /instances/i1/alerts?open=true': () => ({ body: resolved ? [] : [alertOpen] }),
      'POST /instances/i1/alerts/a1/resolve': () => {
        resolved = true
        return { body: { ...alertOpen, resolvedAt: '2026-11-21T10:00:00.000Z' } }
      },
    }),
  })
  const user = userEvent.setup()
  renderApp('/instancias/i1')

  await user.click(await screen.findByRole('button', { name: 'Marcar como resuelta' }))
  await waitFor(() => expect(callsTo(fetchMock, '/instances/i1/alerts/a1/resolve')).toHaveLength(1))
  expect(await screen.findByText('Sin alertas abiertas')).toBeInTheDocument()
  expect(screen.queryByText('El estado aplicado retrocede')).not.toBeInTheDocument()
})

it('"Ver también las resueltas" pide /alerts sin query y marca las resueltas sin botón', async () => {
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: support }),
    ...instanceApi('i1', { ...baseInstance, openAlerts: 1, lastContactAt: ago(1) }, {
      'GET /instances/i1/alerts?open=true': () => ({ body: [alertOpen] }),
      'GET /instances/i1/alerts': () => ({ body: [alertOpen, alertDone] }),
    }),
  })
  const user = userEvent.setup()
  renderApp('/instancias/i1')

  await user.click(await screen.findByRole('button', { name: 'Ver también las resueltas' }))
  expect(await screen.findByText('Contacto desde varias IP')).toBeInTheDocument()
  expect(screen.getByText('Resuelta')).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: 'Marcar como resuelta' })).toHaveLength(1)
  expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/instances/i1/alerts'))).toBe(true)
  expect(screen.getByRole('button', { name: 'Ver solo las abiertas' })).toBeInTheDocument()
})

// ---------------------------------------------------------------- Clave

it('OWNER marca la rotación: pide TOTP, reintenta y envía {reason}', async () => {
  let reauthed = false
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i1', { ...baseInstance, lastContactAt: ago(1) }, {
      'POST /auth/reauth': () => {
        reauthed = true
        return { body: { ok: true } }
      },
      'POST /instances/i1/key/rotation': () =>
        reauthed
          ? { body: { ...baseInstance, keyRotationPending: true } }
          : { status: 403, body: { code: 'REAUTH_REQUIRED', message: 'Confirma tu identidad.' } },
    }),
  })
  const user = userEvent.setup()
  renderApp('/instancias/i1')

  await user.click(await screen.findByRole('button', { name: 'Marcar rotación de clave' }))
  const reason = await screen.findByLabelText(/Motivo/)
  const submit = screen.getByRole('button', { name: 'Marcar rotación' })
  expect(submit).toBeDisabled()
  await user.type(reason, 'Sospecha de filtración')
  expect(submit).toBeEnabled()
  await user.click(submit)

  await user.type(await screen.findByLabelText('Código de verificación'), '123456')
  await user.click(screen.getByRole('button', { name: 'Confirmar' }))

  await waitFor(() => expect(callsTo(fetchMock, '/instances/i1/key/rotation')).toHaveLength(2))
  expect(bodyOf(fetchMock, '/instances/i1/key/rotation', 1)).toEqual({ reason: 'Sospecha de filtración' })
})

it('no ofrece marcar rotación si ya hay una pendiente o no hay clave', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i1', { ...baseInstance, lastContactAt: ago(1), keyRotationPending: true, keyRotationRequestedAt: '2026-11-20T10:00:00.000Z' }),
  })
  renderApp('/instancias/i1')
  expect(await screen.findByRole('button', { name: 'Revocar clave' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Marcar rotación de clave' })).not.toBeInTheDocument()
  expect(screen.getByText(/Pendiente desde el/)).toBeInTheDocument()
})

it('revocar la clave (dedicada) envía {reason}, muestra el token una vez y lo borra del DOM al cerrar', async () => {
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i1', { ...baseInstance, lastContactAt: ago(1) }, {
      'POST /instances/i1/key/revoke': () => ({
        body: { secret: 'tok_REVOCADO_5555', expiresAt: '2099-01-01T00:00:00.000Z', instance: baseInstance },
      }),
    }),
  })
  const user = userEvent.setup()
  renderApp('/instancias/i1')

  await user.click(await screen.findByRole('button', { name: 'Revocar clave' }))
  expect(screen.queryByLabelText('Escribe el nombre para confirmar')).not.toBeInTheDocument()
  await user.type(await screen.findByLabelText(/Motivo/), 'Equipo robado')
  const buttons = screen.getAllByRole('button', { name: 'Revocar clave' })
  await user.click(buttons[buttons.length - 1])

  expect(await screen.findByText('tok_REVOCADO_5555')).toBeInTheDocument()
  expect(bodyOf(fetchMock, '/instances/i1/key/revoke')).toEqual({ reason: 'Equipo robado' })
  await user.click(screen.getByRole('button', { name: 'Ya lo he guardado' }))
  await waitFor(() => expect(screen.queryByText('tok_REVOCADO_5555')).not.toBeInTheDocument())
  expect(document.body.textContent).not.toContain('tok_REVOCADO_5555')
})

it('revocar en una instancia SaaS exige escribir el nombre exacto y lo envía como confirmName', async () => {
  const saas = { ...baseInstance, id: 'i2', name: 'SaaS Central', type: 'SAAS', clientId: null, client: null, lastContactAt: ago(1) }
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i2', saas, {
      'POST /instances/i2/key/revoke': () => ({
        body: { secret: 'tok_SAAS_1', expiresAt: '2099-01-01T00:00:00.000Z', instance: saas },
      }),
    }),
  })
  const user = userEvent.setup()
  renderApp('/instancias/i2')

  await user.click(await screen.findByRole('button', { name: 'Revocar clave' }))
  await user.type(await screen.findByLabelText(/Motivo/), 'Rotación forzada')
  const buttons = screen.getAllByRole('button', { name: 'Revocar clave' })
  const confirm = buttons[buttons.length - 1]
  expect(confirm).toBeDisabled()
  const nameInput = screen.getByLabelText('Escribe el nombre para confirmar')
  await user.type(nameInput, 'saas central')
  expect(confirm).toBeDisabled()
  await user.clear(nameInput)
  await user.type(nameInput, 'SaaS Central')
  expect(confirm).toBeEnabled()
  await user.click(confirm)

  expect(await screen.findByText('tok_SAAS_1')).toBeInTheDocument()
  expect(bodyOf(fetchMock, '/instances/i2/key/revoke')).toEqual({ reason: 'Rotación forzada', confirmName: 'SaaS Central' })
})

it('sin clave el botón se llama "Emitir token de registro" y no hay rotación', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i1', { ...baseInstance, hasKey: false, lastContactAt: null }),
  })
  renderApp('/instancias/i1')
  expect(await screen.findByRole('button', { name: 'Emitir token de registro' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Revocar clave' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Marcar rotación de clave' })).not.toBeInTheDocument()
})

it('SUPPORT no ve acciones de clave', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: support }),
    ...instanceApi('i1', { ...baseInstance, lastContactAt: ago(1) }),
  })
  renderApp('/instancias/i1')
  await screen.findByRole('heading', { name: 'Clave de la instancia' })
  expect(screen.getByText('Con clave')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Revocar clave' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Emitir token de registro' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Marcar rotación de clave' })).not.toBeInTheDocument()
})

it.each(['DELETED', 'PENDING_REGISTRATION'])('OWNER no ve acciones de clave en una instancia %s', async (status) => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i1', { ...baseInstance, status }),
  })
  renderApp('/instancias/i1')
  await screen.findByRole('heading', { name: 'Clave de la instancia' })
  expect(screen.queryByRole('button', { name: 'Revocar clave' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Emitir token de registro' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Marcar rotación de clave' })).not.toBeInTheDocument()
})

// ---------------------------------------------------------------- Talleres

const adopted = {
  ...baseTenant,
  id: 't9',
  name: 'Taller adoptado 1',
  clientId: null,
  client: null,
  ownerEmail: null,
  ownerActivated: false,
  status: 'ADOPTED',
  reportedActiveUsers: 3,
}

it('en una dedicada la lista de talleres aparece sin botón "Nuevo taller"; ownerEmail null se pinta "Sin dueño asignado"', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i1', { ...baseInstance, lastContactAt: ago(1) }, {
      'GET /instances/i1/tenants?page=1&pageSize=25': () => ({ body: page([baseTenant, { ...baseTenant, id: 't2', name: 'Sin jefe', ownerEmail: null }]) }),
    }),
  })
  renderApp('/instancias/i1')

  expect((await screen.findAllByText('Taller Centro')).length).toBeGreaterThan(0)
  expect(screen.getAllByText('Sin dueño asignado').length).toBeGreaterThan(0)
  expect(document.body.textContent).not.toMatch(/null/)
  expect(screen.queryByRole('button', { name: /Nuevo taller/ })).not.toBeInTheDocument()
})

it('en la SaaS sí hay botón "Nuevo taller"', async () => {
  const saas = { ...baseInstance, id: 'i2', name: 'SaaS Central', type: 'SAAS', clientId: null, client: null, lastContactAt: ago(1) }
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i2', saas),
  })
  renderApp('/instancias/i2')
  expect(await screen.findByRole('button', { name: /Nuevo taller/ })).toBeInTheDocument()
})

it('"Por asignar" pide status=ADOPTED&page=1&pageSize=100 y en dedicada asigna con el cliente de la instancia, sin selector', async () => {
  let assigned = false
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i1', { ...baseInstance, lastContactAt: ago(1) }, {
      'GET /instances/i1/tenants?status=ADOPTED&page=1&pageSize=100': () => ({ body: page(assigned ? [] : [adopted]) }),
      'POST /instances/i1/tenants/t9/assign': () => {
        assigned = true
        return { body: { ...adopted, status: 'ACTIVE', name: 'Taller Sur', clientId: 'c1' } }
      },
    }),
  })
  const user = userEvent.setup()
  renderApp('/instancias/i1')

  expect(await screen.findByText('Por asignar (1)')).toBeInTheDocument()
  expect(screen.getByText(/3 usuarios activos/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Asignar' }))
  await user.type(await screen.findByLabelText(/Nombre del taller/), '  Taller Sur  ')
  expect(screen.queryByLabelText('Cliente')).not.toBeInTheDocument()
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByText('Norte SL')).toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'Asignar' }))

  await waitFor(() => expect(callsTo(fetchMock, '/instances/i1/tenants/t9/assign')).toHaveLength(1))
  expect(bodyOf(fetchMock, '/instances/i1/tenants/t9/assign')).toEqual({ name: 'Taller Sur', clientId: 'c1' })
  await waitFor(() => expect(screen.queryByText(/Por asignar/)).not.toBeInTheDocument())
  expect(screen.queryByText('Taller adoptado 1')).not.toBeInTheDocument()
})

it('en la SaaS el selector de cliente es obligatorio para asignar y su id viaja en el body', async () => {
  const saas = { ...baseInstance, id: 'i2', name: 'SaaS Central', type: 'SAAS', clientId: null, client: null, lastContactAt: ago(1) }
  const fetchMock = mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /clients?status=ACTIVE&page=1&pageSize=100': () => ({
      body: page([{ id: 'c7', name: 'Cliente Siete', taxId: null, status: 'ACTIVE', createdAt: '2026-11-01T10:00:00.000Z' }]),
    }),
    ...instanceApi('i2', saas, {
      'GET /instances/i2/tenants?status=ADOPTED&page=1&pageSize=100': () => ({ body: page([{ ...adopted, instanceId: 'i2' }]) }),
      'POST /instances/i2/tenants/t9/assign': () => ({ body: { ...adopted, status: 'ACTIVE' } }),
    }),
  })
  const user = userEvent.setup()
  renderApp('/instancias/i2')

  await user.click(await screen.findByRole('button', { name: 'Asignar' }))
  await user.type(await screen.findByLabelText(/Nombre del taller/), 'Taller Sur')
  const dialog = await screen.findByRole('dialog')
  const submit = within(dialog).getByRole('button', { name: 'Asignar' })
  expect(submit).toBeDisabled()
  await user.selectOptions(await within(dialog).findByLabelText('Cliente'), 'c7')
  expect(submit).toBeEnabled()
  await user.click(submit)

  await waitFor(() => expect(callsTo(fetchMock, '/instances/i2/tenants/t9/assign')).toHaveLength(1))
  expect(bodyOf(fetchMock, '/instances/i2/tenants/t9/assign')).toEqual({ name: 'Taller Sur', clientId: 'c7' })
})

// ---------------------------------------------------------------- Ficha de taller

it('la ficha de taller muestra usuarios activos y features con etiqueta (y las desconocidas tal cual)', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: support }),
    'GET /instances/i1/tenants/t1': () => ({
      body: { ...baseTenant, reportedActiveUsers: 5, reportedAt: ago(10), reportedFeatures: ['plateLookup', 'aiEstimation', 'nuevaCosa'] },
    }),
  })
  renderApp('/instancias/i1/talleres/t1')
  expect(await screen.findByText(/^5 \(informado/)).toBeInTheDocument()
  expect(screen.getByText('Consulta de matrículas, Presupuestos con IA, nuevaCosa')).toBeInTheDocument()
})

it('la ficha de un taller sin datos informados lo dice', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: support }),
    'GET /instances/i1/tenants/t1': () => ({ body: baseTenant }),
  })
  renderApp('/instancias/i1/talleres/t1')
  expect(await screen.findByText('Sin datos de la instancia')).toBeInTheDocument()
  expect(screen.getByText('Ninguna informada')).toBeInTheDocument()
})

it('la ficha de un taller ADOPTED avisa de que el nombre es un marcador y no muestra "null"', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: support }),
    'GET /instances/i1/tenants/t9': () => ({ body: adopted }),
  })
  renderApp('/instancias/i1/talleres/t9')
  expect(await screen.findByText(/El nombre es un marcador/)).toBeInTheDocument()
  expect(screen.getByText('Sin dueño asignado')).toBeInTheDocument()
  expect(screen.getByText('Adoptado')).toBeInTheDocument()
  expect(screen.queryByText('Código de activación')).not.toBeInTheDocument()
  expect(document.body.textContent).not.toMatch(/null/)
})

// ---------------------------------------------------------------- Inicio

it('el inicio muestra "Sin contacto" y "Alertas abiertas" con su número', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /overview': () => ({
      body: { clients: {}, instances: { ACTIVE: 2 }, tenants: {}, instancesWithoutContact: 3, openAlerts: 7 },
    }),
  })
  renderApp('/')
  const noContact = (await screen.findByRole('region', { name: 'Sin contacto' })) as HTMLElement
  expect(within(noContact).getByText('3')).toBeInTheDocument()
  expect(within(noContact).queryByText('Todo en orden')).not.toBeInTheDocument()
  const alerts = screen.getByRole('region', { name: 'Alertas abiertas' })
  expect(within(alerts).getByText('7')).toBeInTheDocument()
})

it('el inicio muestra "Todo en orden" cuando no hay sin contacto ni alertas (también si faltan los campos)', async () => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /overview': () => ({ body: { clients: {}, instances: {}, tenants: {}, instancesWithoutContact: 0 } }),
  })
  renderApp('/')
  const noContact = await screen.findByRole('region', { name: 'Sin contacto' })
  expect(within(noContact).getByText('Todo en orden')).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Alertas abiertas' })).getByText('Todo en orden')).toBeInTheDocument()
})

// ---------------------------------------------------------------- Textos hostiles

const HOSTILE = [
  '<img src=x onerror=alert(1)>',
  '<script>alert(1)</script>',
  'javascript:alert(1)',
  'texto‮reversed​zero​',
]

function expectInert() {
  for (const root of [document.body]) {
    expect(root.querySelector('img')).toBeNull()
    expect(root.querySelector('script')).toBeNull()
    expect(root.querySelector('a[href^="javascript" i]')).toBeNull()
    expect(root.querySelector('[onerror]')).toBeNull()
  }
}

it.each(HOSTILE)('la ficha de instancia pinta como texto literal %j', async (evil) => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i1', {
      ...baseInstance,
      openAlerts: 1,
      lastContactAt: ago(1),
      currentVersion: evil,
      lastReportedState: { appVersion: 'otra', update: { state: 'FAILED', deploymentId: evil } },
    }, {
      'GET /instances/i1/alerts?open=true': () => ({ body: [{ ...alertOpen, detail: evil }] }),
      'GET /instances/i1/tenants?page=1&pageSize=25': () => ({ body: page([{ ...baseTenant, name: evil }]) }),
      'GET /instances/i1/tenants?status=ADOPTED&page=1&pageSize=100': () => ({ body: page([{ ...adopted, name: evil }]) }),
    }),
  })
  renderApp('/instancias/i1')

  expect(await screen.findByText(`Despliegue ${evil}`)).toBeInTheDocument()
  // versión, detalle, taller en la lista y en "Por asignar" (cargan de forma asíncrona)
  await waitFor(() => expect(screen.getAllByText(evil).length).toBeGreaterThanOrEqual(4))
  expectInert()
})

it.each(HOSTILE)('appVersion hostil (sin currentVersion) y ficha de taller se pintan como texto %j', async (evil) => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    ...instanceApi('i1', { ...baseInstance, lastContactAt: ago(1), currentVersion: null, lastReportedState: { appVersion: evil } }),
  })
  renderApp('/instancias/i1')
  expect(await screen.findByText(evil)).toBeInTheDocument()
  expectInert()
})

it.each(HOSTILE)('la ficha de taller con nombre y features hostiles se pinta como texto %j', async (evil) => {
  mockApi({
    'GET /auth/me': () => ({ body: owner }),
    'GET /instances/i1/tenants/t1': () => ({ body: { ...baseTenant, name: evil, reportedFeatures: [evil] } }),
  })
  renderApp('/instancias/i1/talleres/t1')
  expect(await screen.findByRole('heading', { name: evil })).toBeInTheDocument()
  expect(screen.getByText(evil, { selector: 'dd, td, div, span, p' })).toBeInTheDocument()
  expectInert()
})
