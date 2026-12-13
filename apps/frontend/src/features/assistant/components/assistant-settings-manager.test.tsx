// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AssistantSettingsManager } from '@/features/assistant/components/assistant-settings-manager'
import { badRequest, renderApp } from '@/test/render-app'

const getAssistantSettingsRequest = vi.fn()
const getCapabilitiesRequest = vi.fn()
const updateAssistantSettingsRequest = vi.fn()
vi.mock('@/features/assistant/api/assistant-api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getAssistantSettingsRequest: () => getAssistantSettingsRequest(),
  getCapabilitiesRequest: () => getCapabilitiesRequest(),
  updateAssistantSettingsRequest: (...args: unknown[]) => updateAssistantSettingsRequest(...args),
}))

const SETTINGS = {
  enabled: true,
  voiceAiAllowed: true,
  sttProvider: 'GROQ_WHISPER',
  sttModel: 'mi-modelo',
  hasApiKey: true,
  apiKeyPreview: 'abcd',
}

async function setup(settings: object = SETTINGS) {
  getAssistantSettingsRequest.mockResolvedValue(settings)
  getCapabilitiesRequest.mockResolvedValue({ enabled: true, stt: { effective: 'GROQ_WHISPER' } })
  const user = userEvent.setup()
  renderApp(<AssistantSettingsManager />)
  const key = (await screen.findByLabelText('Clave de API')) as HTMLInputElement
  return {
    user,
    key,
    model: screen.getByLabelText('Modelo') as HTMLInputElement,
    save: screen.getByRole('button', { name: 'Guardar' }),
  }
}

beforeEach(() => {
  getAssistantSettingsRequest.mockReset()
  getCapabilitiesRequest.mockReset()
  updateAssistantSettingsRequest.mockReset()
})

describe('AssistantSettingsManager (T-0061)', () => {
  it('la clave guardada no se precarga: campo vacío con el final como pista', async () => {
    const { key, model, save } = await setup()
    expect(key.value).toBe('')
    expect(key).toHaveAttribute('placeholder', 'Guardada: …abcd')
    expect(model.value).toBe('mi-modelo')
    expect(save).toBeDisabled()
  })

  it('límites: modelo 120 y clave 500 no dejan escribir de más', async () => {
    const { user, key, model } = await setup()
    expect(model).toHaveAttribute('maxLength', '120')
    expect(key).toHaveAttribute('maxLength', '500')
    await user.click(key)
    await user.paste('k'.repeat(600))
    expect(key.value).toHaveLength(500)
    expect(screen.getByText('500/500')).toBeInTheDocument()
  })

  it('guardar con clave nueva: la envía recortada, y tras guardar el campo queda vacío', async () => {
    updateAssistantSettingsRequest.mockResolvedValue(SETTINGS)
    const { user, key, save } = await setup()
    await user.type(key, '  secreto-123 ')
    await user.click(save)
    await waitFor(() => expect(updateAssistantSettingsRequest).toHaveBeenCalledTimes(1))
    expect(updateAssistantSettingsRequest.mock.calls[0][0]).toMatchObject({ apiKey: 'secreto-123', sttProvider: 'GROQ_WHISPER' })
    await waitFor(() => expect(key.value).toBe(''))
    expect(await screen.findByText('Guardado')).toBeInTheDocument()
  })

  it('«Borrar la clave guardada» envía apiKey null', async () => {
    updateAssistantSettingsRequest.mockResolvedValue({ ...SETTINGS, hasApiKey: false })
    const { user, save } = await setup()
    await user.click(screen.getByRole('button', { name: 'Borrar la clave guardada' }))
    await user.click(save)
    await waitFor(() => expect(updateAssistantSettingsRequest).toHaveBeenCalled())
    expect(updateAssistantSettingsRequest.mock.calls[0][0].apiKey).toBeNull()
  })

  it('un 400 con errors[{field:"apiKey"}] vacía la clave, la deja en su campo y no la pone en el banner', async () => {
    updateAssistantSettingsRequest.mockRejectedValue(badRequest([{ field: 'apiKey', message: 'Clave rechazada' }]))
    const { user, key, save } = await setup()
    await user.type(key, 'clave-secreta-xyz')
    await user.click(save)
    expect(await screen.findByText('Clave rechazada')).toBeInTheDocument()
    expect(key.value).toBe('')
    expect(key).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(document.body.textContent).not.toContain('clave-secreta-xyz')
  })

  it('un 400 con sttModel acaba bajo el modelo (mapa del DTO al campo)', async () => {
    updateAssistantSettingsRequest.mockRejectedValue(badRequest([{ field: 'sttModel', message: 'Modelo no válido' }]))
    const { user, model, save } = await setup()
    await user.type(model, 'x')
    await user.click(save)
    expect(await screen.findByText('Modelo no válido')).toBeInTheDocument()
    expect(model).toHaveAttribute('aria-invalid', 'true')
  })

  it('un campo desconocido del servidor va al banner (y la clave sigue sin mostrarse en él)', async () => {
    updateAssistantSettingsRequest.mockRejectedValue(badRequest([{ field: 'tenantId', message: 'No permitido' }]))
    const { user, key, save } = await setup()
    await user.type(key, 'clave-secreta-xyz')
    await user.click(save)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No permitido')
    expect(alert.textContent).not.toContain('clave-secreta-xyz')
    expect(key.value).toBe('')
  })
})
