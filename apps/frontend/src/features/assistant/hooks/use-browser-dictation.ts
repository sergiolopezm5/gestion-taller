import { useCallback, useEffect, useRef, useState } from 'react'
import {
  collectTranscript,
  getSpeechRecognitionCtor,
  joinSpoken,
  shouldProcessLocally,
  type SpeechHost,
  type SpeechRecognitionLike,
} from '@/features/assistant/lib/speech-recognition'
import { dictationErrorMessage } from '@/features/assistant/lib/voice-errors'

/**
 * Dictado con Web Speech (`es-ES`). Mientras se dicta llama a `onText` con el texto que había
 * antes (`base`) más lo reconocido, incluidos los resultados provisionales. El texto sigue
 * siendo editable: aquí no se envía nada.
 */
export function useBrowserDictation(onText: (text: string) => void) {
  const [listening, setListening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const onTextRef = useRef(onText)
  const attemptRef = useRef(0)

  useEffect(() => {
    onTextRef.current = onText
  }, [onText])

  const stop = useCallback(() => recognitionRef.current?.stop(), [])

  const cancel = useCallback(() => {
    attemptRef.current += 1 // invalida un `available()` que aún esté pendiente
    const recognition = recognitionRef.current
    recognitionRef.current = null
    if (recognition) {
      recognition.onresult = null
      recognition.onerror = null
      recognition.onend = null
      recognition.abort()
    }
    setListening(false)
  }, [])

  const start = useCallback(
    async (base: string) => {
      if (recognitionRef.current) return
      const Ctor = getSpeechRecognitionCtor(window as unknown as SpeechHost)
      if (!Ctor) return
      setError(null)
      const attempt = (attemptRef.current += 1)

      // Dictado en el dispositivo solo si el paquete es-ES ya está instalado (no se instala nada);
      // si aun así falla con `language-not-supported`, se reintenta una vez sin esa opción.
      let availability: string | null = null
      try {
        availability = (await Ctor.available?.({ langs: ['es-ES'], processLocally: true })) ?? null
      } catch {
        availability = null
      }
      if (recognitionRef.current || attempt !== attemptRef.current) return
      const launch = (local: boolean) => {
        const recognition = new Ctor()
        recognition.lang = 'es-ES'
        recognition.continuous = true
        recognition.interimResults = true
        recognition.maxAlternatives = 1
        let usedLocal = false
        if (local && 'processLocally' in recognition) {
          recognition.processLocally = true
          usedLocal = true
        }
        let committed = base

        recognition.onresult = (event) => {
          const { finalText, interimText } = collectTranscript(event.results)
          committed = joinSpoken(base, finalText)
          onTextRef.current(joinSpoken(committed, interimText))
        }
        recognition.onerror = (event) => {
          if (event.error === 'language-not-supported' && usedLocal) {
            recognition.onend = null
            recognitionRef.current = null
            launch(false)
            return
          }
          if (event.error === 'aborted') return
          setError(dictationErrorMessage(event.error))
        }
        recognition.onend = () => {
          recognitionRef.current = null
          setListening(false)
        }

        recognitionRef.current = recognition
        try {
          recognition.start()
          setListening(true)
        } catch {
          recognitionRef.current = null
          setListening(false)
          setError(dictationErrorMessage(null))
        }
      }
      launch(shouldProcessLocally(availability))
    },
    [],
  )

  useEffect(() => cancel, [cancel])

  return { listening, error, start, stop, cancel, clearError: () => setError(null) }
}
