import { useCallback, useEffect, useRef, useState } from 'react'
import {
  MAX_RECORDING_SECONDS,
  RECORDER_BITS_PER_SECOND,
  pickRecorderMimeType,
  remainingSeconds,
} from '@/features/assistant/lib/audio-format'
import {
  MSG_MIC_EMPTY,
  MSG_MIC_UNSUPPORTED,
  recorderErrorMessage,
} from '@/features/assistant/lib/voice-errors'

export type RecorderStatus = 'idle' | 'requesting' | 'recording'

export interface RecordedAudio {
  blob: Blob
  mimeType: string
}

/** Se llama al terminar (a mano o a los 60 s) con el audio, que solo vive en memoria. */
type OnComplete = (audio: RecordedAudio) => void

/** Grabadora de voz: mono, 32 kbps y corte a los 60 s. Nada se guarda: se entrega y se descarta. */
export function useAudioRecorder(onComplete: OnComplete) {
  const [status, setStatus] = useState<RecorderStatus>('idle')
  const [secondsLeft, setSecondsLeft] = useState(MAX_RECORDING_SECONDS)
  const [error, setError] = useState<string | null>(null)

  const streamRef = useRef<MediaStream | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const timerRef = useRef<number | null>(null)
  const cancelledRef = useRef(false)
  const attemptRef = useRef(0)
  const onCompleteRef = useRef(onComplete)

  useEffect(() => {
    onCompleteRef.current = onComplete
  }, [onComplete])

  const release = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    recorderRef.current = null
  }, [])

  /** Para y entrega el audio. */
  const stop = useCallback(() => {
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') recorder.stop()
  }, [])

  /** Para y descarta el audio, y libera el micrófono. Seguro de llamar en cualquier momento. */
  const cancel = useCallback(() => {
    attemptRef.current += 1 // invalida un `getUserMedia` que aún esté pendiente
    cancelledRef.current = true
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop()
    } else {
      chunksRef.current = []
      release()
    }
    setStatus('idle')
    setSecondsLeft(MAX_RECORDING_SECONDS)
  }, [release])

  const start = useCallback(async () => {
    if (recorderRef.current || status !== 'idle') return
    setError(null)
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError(MSG_MIC_UNSUPPORTED)
      return
    }

    const attempt = (attemptRef.current += 1)
    cancelledRef.current = false
    setStatus('requesting')
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      })
    } catch (caught) {
      if (attempt !== attemptRef.current) return
      setStatus('idle')
      setError(recorderErrorMessage(caught instanceof Error ? caught.name : null))
      return
    }
    if (attempt !== attemptRef.current) {
      // Se canceló o se cerró el panel mientras se pedía el permiso.
      stream.getTracks().forEach((track) => track.stop())
      return
    }

    try {
      const mimeType = pickRecorderMimeType((type) => MediaRecorder.isTypeSupported(type))
      const recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: RECORDER_BITS_PER_SECOND,
      })
      streamRef.current = stream
      recorderRef.current = recorder
      chunksRef.current = []

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data)
      }
      recorder.onerror = () => {
        cancelledRef.current = true
        setError(recorderErrorMessage(null))
        if (recorder.state !== 'inactive') recorder.stop()
      }
      recorder.onstop = () => {
        const type = recorder.mimeType || mimeType || 'audio/webm'
        const chunks = chunksRef.current
        chunksRef.current = []
        const wasCancelled = cancelledRef.current
        release()
        setStatus('idle')
        setSecondsLeft(MAX_RECORDING_SECONDS)
        if (wasCancelled) return
        const blob = new Blob(chunks, { type })
        if (blob.size === 0) {
          setError(MSG_MIC_EMPTY)
          return
        }
        onCompleteRef.current({ blob, mimeType: type })
      }

      recorder.start()
      const startedAt = Date.now()
      setSecondsLeft(MAX_RECORDING_SECONDS)
      setStatus('recording')
      timerRef.current = window.setInterval(() => {
        const left = remainingSeconds(Date.now() - startedAt)
        setSecondsLeft(left)
        if (left <= 0) stop()
      }, 250)
    } catch (caught) {
      stream.getTracks().forEach((track) => track.stop())
      release()
      setStatus('idle')
      setError(recorderErrorMessage(caught instanceof Error ? caught.name : null))
    }
  }, [release, status, stop])

  // Al desmontar: descartar y soltar el micrófono.
  useEffect(() => cancel, [cancel])

  return { status, secondsLeft, error, start, stop, cancel, clearError: () => setError(null) }
}
