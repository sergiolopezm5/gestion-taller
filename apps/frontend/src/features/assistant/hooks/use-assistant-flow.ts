import { useRef, useState } from 'react'
import { discardDraftRequest, getDraftRequest } from '@/features/assistant/api/assistant-api'
import { assistantErrorMessage } from '@/features/assistant/lib/assistant-errors'
import { audioFileName } from '@/features/assistant/lib/audio-format'
import { markPrivacySeen } from '@/features/assistant/lib/privacy'
import type { AssistantDraft } from '@/features/assistant/model/types'
import {
  useConfirmDraft,
  useCreateAudioDraft,
  useCreateTextDraft,
  useDiscardDraft,
  useUpdateDraft,
} from '@/features/assistant/hooks/use-assistant'
import { useAudioRecorder, type RecordedAudio } from '@/features/assistant/hooks/use-audio-recorder'
import { useBrowserDictation } from '@/features/assistant/hooks/use-browser-dictation'

export type FlowPhase = 'capture' | 'review' | 'done'

/**
 * Estado del panel: captura (voz o texto) → borrador → resultado. Vive en el panel y se
 * reinicia en cada apertura (el panel se monta con otra `key`).
 */
export function useAssistantFlow({
  contextWorkOrderId,
  onClose,
}: {
  contextWorkOrderId: string | null
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const [dictated, setDictated] = useState(false)
  const [draft, setDraftState] = useState<AssistantDraft | null>(null)
  const [error, setError] = useState<string | null>(null)
  const draftRef = useRef<AssistantDraft | null>(null)
  const disposedRef = useRef(false)

  const createText = useCreateTextDraft()
  const createAudio = useCreateAudioDraft()
  const updateDraft = useUpdateDraft()
  const confirmDraft = useConfirmDraft()
  const discardDraft = useDiscardDraft()

  const context = contextWorkOrderId ? { contextWorkOrderId } : {}

  function setDraft(next: AssistantDraft | null) {
    draftRef.current = next
    setDraftState(next)
  }

  /**
   * Lanza una petición del flujo. `recoverId`: si falla con 409 o 404 se recarga ese borrador
   * para no repetir la petición con una `revision` vieja.
   */
  async function run(action: () => Promise<AssistantDraft>, recoverId?: string) {
    setError(null)
    try {
      const result = await action()
      if (disposedRef.current) {
        // Se cerró el panel con la petición en vuelo: no queda nadie para confirmarlo.
        if (result.status === 'OPEN') void discardDraftRequest(result.id).catch(() => undefined)
        return
      }
      setDraft(result)
      markPrivacySeen()
    } catch (caught) {
      if (disposedRef.current) return
      setError(assistantErrorMessage(caught))
      const status = (caught as { status?: unknown } | null)?.status
      if (recoverId && (status === 409 || status === 404)) {
        try {
          const fresh = await getDraftRequest(recoverId)
          if (!disposedRef.current) setDraft(fresh)
        } catch {
          if (!disposedRef.current) setDraft(null)
        }
      }
    }
  }

  const recorder = useAudioRecorder((audio: RecordedAudio) => {
    void run(() =>
      createAudio
        .mutateAsync({ audio: audio.blob, fileName: audioFileName(audio.mimeType), ...context })
        // Que el audio no se quede en la caché de mutaciones.
        .finally(() => createAudio.reset()),
    )
  })
  const dictation = useBrowserDictation(setText)

  const phase: FlowPhase = !draft ? 'capture' : draft.status === 'OPEN' ? 'review' : 'done'
  const submitting = createText.isPending || createAudio.isPending
  const busy = submitting || updateDraft.isPending || confirmDraft.isPending || discardDraft.isPending

  function sendText() {
    const value = text.trim()
    if (!value || submitting) return
    dictation.cancel()
    void run(() => createText.mutateAsync({ text: value, source: dictated ? 'VOICE_BROWSER' : 'TEXT', ...context }))
  }

  function startDictation() {
    setError(null)
    setDictated(true)
    void dictation.start(text)
  }

  function startRecording() {
    setError(null)
    void recorder.start()
  }

  function resolveDoubt(actionKey: string, field: string, optionId: string) {
    if (!draft) return
    void run(() =>
      updateDraft.mutateAsync({ id: draft.id, revision: draft.revision, actions: [{ key: actionKey, resolved: { [field]: optionId } }] }),
      draft.id,
    )
  }

  function confirm() {
    if (!draft || busy) return
    void run(() => confirmDraft.mutateAsync(draft.id), draft.id)
  }

  async function discard() {
    if (draft && draft.status === 'OPEN') {
      try {
        await discardDraft.mutateAsync(draft.id)
      } catch {
        // Si ya no se puede descartar (caducó, otra pestaña), da igual: se cierra.
      }
    }
    disposedRef.current = true
    recorder.cancel()
    dictation.cancel()
    onClose()
  }

  /** Vuelve a la captura con el texto dicho, para corregirlo y reenviarlo. */
  async function editAndRetry() {
    // Con acciones ya aplicadas, repetir la orden las duplicaría.
    if (!draft || draft.actions.some((action) => action.status === 'APPLIED')) return
    const previous = draft
    setText(previous.transcript)
    setError(null)
    setDraft(null)
    try {
      await discardDraft.mutateAsync(previous.id)
    } catch {
      // Se ignora: el borrador caduca solo.
    }
  }

  function startOver() {
    setText('')
    setDictated(false)
    setError(null)
    setDraft(null)
  }

  /** Al cerrar: suelta el micrófono y descarta lo que quedó sin confirmar. */
  function dispose() {
    disposedRef.current = true
    recorder.cancel()
    dictation.cancel()
    const open = draftRef.current
    if (open && open.status === 'OPEN') void discardDraftRequest(open.id).catch(() => undefined)
  }

  return {
    phase,
    draft,
    text,
    setText,
    error: error ?? recorder.error ?? dictation.error,
    clearError: () => {
      setError(null)
      recorder.clearError()
      dictation.clearError()
    },
    submitting,
    busy,
    updating: updateDraft.isPending,
    confirming: confirmDraft.isPending,
    recorder,
    dictation,
    sendText,
    startDictation,
    startRecording,
    resolveDoubt,
    confirm,
    discard,
    editAndRetry,
    startOver,
    dispose,
  }
}

export type AssistantFlow = ReturnType<typeof useAssistantFlow>
