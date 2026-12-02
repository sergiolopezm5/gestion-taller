import { useMemo } from 'react'
import { useAuth } from '@/features/auth/model/auth-store'
import { isAdminLike } from '@/features/auth/lib/permissions'
import { resolveInputEnvironment, type InputEnvironment } from '@/features/assistant/lib/environment'
import { getSpeechRecognitionCtor, type SpeechHost } from '@/features/assistant/lib/speech-recognition'
import type { AssistantCapabilities } from '@/features/assistant/model/types'

/** Lee el navegador (contexto seguro, Web Speech, grabación) y decide cómo se introduce la orden. */
export function useInputEnvironment(capabilities: AssistantCapabilities | undefined): InputEnvironment | null {
  const { user } = useAuth()
  const isAdmin = isAdminLike(user?.role)

  return useMemo(() => {
    if (!capabilities) return null
    return resolveInputEnvironment({
      capabilities,
      isSecureContext: window.isSecureContext,
      hostname: window.location.hostname,
      hasSpeechRecognition: getSpeechRecognitionCtor(window as unknown as SpeechHost) !== null,
      canRecordAudio: Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined',
      isAdmin,
    })
  }, [capabilities, isAdmin])
}
