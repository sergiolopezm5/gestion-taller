// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AiSettingsManager } from '@/features/estimations/components/ai-settings-manager'
import { badRequest, renderApp } from '@/test/render-app'

const getAiSettingsRequest = vi.fn()
const updateAiSettingsRequest = vi.fn()
vi.mock('@/features/estimations/api/estimations-api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getAiSettingsRequest: () => getAiSettingsRequest(),
  updateAiSettingsRequest: (...args: unknown[]) => updateAiSettingsRequest(...args),
  testAiSettingsRequest: vi.fn(),
}))

const SETTINGS = {
  provider: 'OPENAI_COMPATIBLE',
  model: 'llama',
  baseUrl: 'https://api.groq.com/openai/v1',
  hasApiKey: true,
  apiKeyPreview: 'wxyz',
  defaults: {
    GEMINI: { model: 'gemini-flash', baseUrl: null },
    OPENAI_COMPATIBLE: { model: 'llama-default', baseUrl: 'https://api.groq.com/openai/v1' },
  },
}

async function setup(settings: object = SETTINGS) {
  getAiSettingsRequest.mockResolvedValue(settings)
  const user = userEvent.setup()
  renderApp(<AiSettingsManager />)
  const key = (await screen.findByLabelText('Clave de API')) as HTMLInputElement
  return {
    user,
    key,
    url: screen.getByLabelText('URL de la API') as HTMLInputElement,
    model: screen.getByLabelText('Modelo') as HTMLInputElement,
    save: screen.getByRole('button', { name: 'Guardar' }),
  }
}

beforeEach(() => {
  getAiSettingsRequest.mockReset()
  updateAiSettingsRequest.mockReset()
})

describe('AiSettingsManager (T-0061)', () => {
  it('la clave no se precarga y los límites son 120 / 300 / 400', async () => {
    const { key, url, model, save } = await setup()
    expect(key.value).toBe('')
    expect(key).toHaveAttribute('maxLength', '400')
    expect(url).toHaveAttribute('maxLength', '300')
    expect(model).toHaveAttribute('maxLength', '120')
    expect(save).toBeDisabled()
  })

  it('la clave no deja escribir de más y muestra el contador', async () => {
    const { user, key } = await setup()
    await user.click(key)
    await user.paste('k'.repeat(450))
    expect(key.value).toHaveLength(400)
    expect(screen.getByText('400/400')).toBeInTheDocument()
  })

  it('URL no válida: error al salir del campo y foco al enviar', async () => {
    const { user, url, save } = await setup()
    await user.clear(url)
    await user.type(url, 'esto no es url')
    await user.tab()
    expect(await screen.findByText('URL no válida. Empieza por https://')).toBeInTheDocument()
    await user.click(save)
    await waitFor(() => expect(url).toHaveFocus())
    expect(updateAiSettingsRequest).not.toHaveBeenCalled()
  })

  it('guardar con clave nueva la envía y el campo queda vacío', async () => {
    updateAiSettingsRequest.mockResolvedValue(SETTINGS)
    const { user, key, save } = await setup()
    await user.type(key, ' nueva-clave ')
    await user.click(save)
    await waitFor(() => expect(updateAiSettingsRequest).toHaveBeenCalledTimes(1))
    expect(updateAiSettingsRequest.mock.calls[0][0]).toMatchObject({ provider: 'OPENAI_COMPATIBLE', apiKey: 'nueva-clave' })
    await waitFor(() => expect(key.value).toBe(''))
    expect(await screen.findByText('Guardado')).toBeInTheDocument()
  })

  it('un 400 con errors[{field:"apiKey"}] vacía la clave y el mensaje queda en su campo, no en el banner', async () => {
    updateAiSettingsRequest.mockRejectedValue(badRequest([{ field: 'apiKey', message: 'Clave no válida' }]))
    const { user, key, save } = await setup()
    await user.type(key, 'clave-secreta-xyz')
    await user.click(save)
    expect(await screen.findByText('Clave no válida')).toBeInTheDocument()
    expect(key.value).toBe('')
    expect(key).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('un 400 con baseUrl acaba bajo la URL', async () => {
    updateAiSettingsRequest.mockRejectedValue(badRequest([{ field: 'baseUrl', message: 'URL rechazada' }]))
    const { user, url, save } = await setup()
    await user.type(url, '/x')
    await user.click(save)
    expect(await screen.findByText('URL rechazada')).toBeInTheDocument()
    expect(url).toHaveAttribute('aria-invalid', 'true')
  })

  it('un campo desconocido va al banner sin la clave', async () => {
    updateAiSettingsRequest.mockRejectedValue(badRequest([{ field: 'tenantId', message: 'No permitido' }]))
    const { user, key, save } = await setup()
    await user.type(key, 'clave-secreta-xyz')
    await user.click(save)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No permitido')
    expect(alert.textContent).not.toContain('clave-secreta-xyz')
    expect(key.value).toBe('')
  })
})
