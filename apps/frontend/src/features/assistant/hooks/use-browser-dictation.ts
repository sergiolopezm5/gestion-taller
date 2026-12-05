import { useCallback, useEffect, useRef, useState } from 'react'
import {
  collectTranscript,
  dictationOutcome,
  getSpeechRecognitionCtor,
  joinSpoken,
  shouldProcessLocally,
  type SpeechHost,
  type SpeechRecognitionLike,
} from '@/features/assistant/lib/speech-recognition'
import { dictationErrorMessage } from '@/features/assistant/lib/voice-errors'

/** Tiempo máximo esperando el `onend` tras `stop()` (en iPhone a veces no llega). */
export const STOP_TIMEOUT_MS = 2500

/** Lo dictado al parar: el texto final que hay que enviar, o nada nuevo que enviar. */
export type DictationResult = ReturnType<typeof dictationOutcome>

/**
 * Dictado con Web Speech (`es-ES`). Mientras se dicta llama a `onText` con el texto que había
 * antes (`base`) más lo reconocido, incluidos los resultados provisionales. Aquí no se envía
 * nada: `stopAndCollect` para el dictado y devuelve el texto final para que lo envíe quien llama.
 */
export function useBrowserDictation(onText: (text: string) => void) {
  const [listening, setListening] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const onTextRef = useRef(onText)
  const attemptRef = useRef(0)
  /** Último texto completo pasado a `onText` y el que había al empezar. */
  const latestRef = useRef('')
  const baseRef = useRef('')
  /** Quien espera en `stopAndCollect`; se resuelve una sola vez. */
  const pendingRef = useRef<((result: DictationResult | null) => void) | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** Último error real de `onerror` (el estado llega tarde): lo lee `lastError` al parar. */
  const errorRef = useRef<string | null>(null)

  useEffect(() => {
    onTextRef.current = onText
  }, [onText])

  /** Resuelve la espera de `stopAndCollect` (con `null`: no hay que enviar nada). */
  const settle = useCallback((result: DictationResult | null) => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = null
    const resolve = pendingRef.current
    pendingRef.current = null
    setStopping(false)
    resolve?.(result)
  }, [])

  const collected = useCallback(
    (): DictationResult => dictationOutcome(baseRef.current, latestRef.current),
    [],
  )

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
    settle(null)
  }, [settle])

  /**
   * Para el dictado y espera al texto final del reconocimiento (`onend`). Devuelve `null` si no
   * se estaba dictando, si ya se estaba parando (doble toque) o si se canceló mientras tanto.
   * Si `onend` no llega a tiempo, se corta y vale el último texto (también el provisional).
   */
  const stopAndCollect = useCallback((): Promise<DictationResult | null> => {
    const recognition = recognitionRef.current
    if (!recognition || pendingRef.current) return Promise.resolve(null)
    return new Promise((resolve) => {
      pendingRef.current = resolve
      setStopping(true)
      timerRef.current = setTimeout(() => {
        const current = recognitionRef.current
        recognitionRef.current = null
        if (current) {
          current.onresult = null
          current.onerror = null
          current.onend = null
          current.abort()
        }
        setListening(false)
        settle(collected())
      }, STOP_TIMEOUT_MS)
      try {
        recognition.stop()
      } catch {
        // Ya estaba parado: el `onend` o el tiempo límite resuelven.
      }
    })
  }, [collected, settle])

  const start = useCallback(
    async (base: string) => {
      if (recognitionRef.current) return
      const Ctor = getSpeechRecognitionCtor(window as unknown as SpeechHost)
      if (!Ctor) return
      setError(null)
      errorRef.current = null
      baseRef.current = base
      latestRef.current = base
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
          latestRef.current = joinSpoken(committed, interimText)
          onTextRef.current(latestRef.current)
        }
        recognition.onerror = (event) => {
          if (event.error === 'language-not-supported' && usedLocal) {
            recognition.onend = null
            recognitionRef.current = null
            launch(false)
            return
          }
          if (event.error === 'aborted') return
          errorRef.current = dictationErrorMessage(event.error)
          setError(errorRef.current)
        }
        recognition.onend = () => {
          recognitionRef.current = null
          setListening(false)
          // Tras «Parar dictado»: el texto ya es el final. Un `onend` sin nadie esperando no envía nada.
          if (pendingRef.current) settle(collected())
        }

        recognitionRef.current = recognition
        try {
          recognition.start()
          setListening(true)
        } catch {
          recognitionRef.current = null
          setListening(false)
          errorRef.current = dictationErrorMessage(null)
          setError(errorRef.current)
        }
      }
      launch(shouldProcessLocally(availability))
    },
    [collected, settle],
  )

  useEffect(() => cancel, [cancel])

  return {
    listening,
    stopping,
    error,
    start,
    stop,
    stopAndCollect,
    cancel,
    /** Error real visto durante este dictado (se lee igual justo tras `stopAndCollect`). */
    lastError: () => errorRef.current,
    clearError: () => {
      errorRef.current = null
      setError(null)
    },
  }
}
