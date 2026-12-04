import type { AssistantCapabilities, SttProvider } from '@/features/assistant/model/types'

/** Cómo entra la orden: audio a la nube, dictado del navegador o solo texto. */
export type InputMode = 'cloud-audio' | 'browser-dictation' | 'text-only'

export interface EnvironmentInput {
  capabilities: Pick<AssistantCapabilities, 'voiceAiAllowed' | 'stt' | 'missing'>
  /** `window.isSecureContext`. */
  isSecureContext: boolean
  /** `window.location.hostname`. */
  hostname: string
  /** Existe `SpeechRecognition` o `webkitSpeechRecognition`. */
  hasSpeechRecognition: boolean
  /** Existen `navigator.mediaDevices.getUserMedia` y `MediaRecorder` con algún formato válido. */
  canRecordAudio: boolean
  /** El usuario es ADMIN o SUPERADMIN. */
  isAdmin: boolean
}

export interface SettingsLink {
  to: string
  label: string
}

export interface InputEnvironment {
  mode: InputMode
  /** Por qué no hay micrófono (solo con `text-only`). */
  reason: string | null
  /** Limitación que no impide hablar (falta el plan o la IA: solo se entienden fichajes). */
  info: string | null
  /** Enlace a Ajustes; solo para ADMIN. */
  settingsLink: SettingsLink | null
}

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1', '[::1]']

export const STT_LABELS: Record<SttProvider, string> = {
  BROWSER: 'Navegador',
  GROQ_WHISPER: 'Groq',
  GEMINI: 'Gemini',
  OPENAI: 'OpenAI',
}

export const MSG_NEEDS_HTTPS = 'El micrófono necesita conexión segura. Escribe la orden.'
export const MSG_PLAN_ONLY_CLOCKS =
  'Con el plan del taller el asistente solo entiende fichajes: «empieza fichaje en la 1234 BCD», «para fichaje».'
export const MSG_MISSING_AI = 'Falta configurar la IA del taller. Por ahora solo se entienden fichajes.'

export function isSecureEnough(isSecureContext: boolean, hostname: string): boolean {
  return isSecureContext || LOCAL_HOSTS.includes(hostname.toLowerCase())
}

const SETTINGS_ASSISTANT: SettingsLink = { to: '/settings/asistente', label: 'Abrir ajustes del asistente' }
const SETTINGS_AI: SettingsLink = { to: '/settings/ia', label: 'Configurar la IA' }

/**
 * Decide cómo se introduce la orden y qué avisar. Nada se lee del `window`: todo entra por
 * parámetros. Un STT de nube sin clave NO cae al navegador (el taller eligió dónde va el audio).
 */
export function resolveInputEnvironment(input: EnvironmentInput): InputEnvironment {
  const { capabilities, isAdmin } = input
  const missing = capabilities.missing
  const effective = capabilities.stt.effective

  let info: string | null = null
  let infoLink: SettingsLink | null = null
  if (missing.includes('PLAN')) {
    info = MSG_PLAN_ONLY_CLOCKS
  } else if (missing.includes('AI_CONFIG')) {
    info = MSG_MISSING_AI
    infoLink = isAdmin ? SETTINGS_AI : null
  }

  const textOnly = (reason: string, link: SettingsLink | null = null): InputEnvironment => ({
    mode: 'text-only',
    reason,
    info,
    settingsLink: isAdmin ? link : null,
  })

  if (!isSecureEnough(input.isSecureContext, input.hostname)) {
    return textOnly(isAdmin ? `${MSG_NEEDS_HTTPS} Hace falta HTTPS en el servidor.` : MSG_NEEDS_HTTPS)
  }

  if (effective !== 'BROWSER') {
    if (missing.includes('STT_KEY')) {
      return textOnly(`Falta la clave de voz a texto de ${STT_LABELS[effective]}. Escribe la orden.`, SETTINGS_ASSISTANT)
    }
    if (!input.canRecordAudio) {
      return textOnly('Este navegador no puede grabar audio. Escribe la orden.')
    }
    return { mode: 'cloud-audio', reason: null, info, settingsLink: isAdmin ? infoLink : null }
  }

  if (!input.hasSpeechRecognition) {
    const suggestCloud = capabilities.voiceAiAllowed
    return textOnly(
      suggestCloud && isAdmin
        ? 'Este navegador no permite dictar por voz. Escribe la orden o elige un proveedor de voz a texto en la nube.'
        : 'Este navegador no permite dictar por voz. Escribe la orden.',
      suggestCloud ? SETTINGS_ASSISTANT : null,
    )
  }

  return { mode: 'browser-dictation', reason: null, info, settingsLink: isAdmin ? infoLink : null }
}
