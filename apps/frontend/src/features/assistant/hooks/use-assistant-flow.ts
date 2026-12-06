import { useEffect, useRef, useState } from 'react'
import { discardDraftRequest, getDraftRequest } from '@/features/assistant/api/assistant-api'
import { appliedToast } from '@/features/assistant/lib/applied-summary'
import { assistantErrorMessage } from '@/features/assistant/lib/assistant-errors'
import { audioFileName } from '@/features/assistant/lib/audio-format'
import { doubtPatch } from '@/features/assistant/lib/draft-edits'
import { markPrivacySeen } from '@/features/assistant/lib/privacy'
import { MSG_DICTATION_EMPTY } from '@/features/assistant/lib/voice-errors'
import type { AssistantDraft, ResolvedPatch } from '@/features/assistant/model/types'
import {
  useConfirmDraft,
  useCreateAudioDraft,
  useCreateTextDraft,
  useDiscardDraft,
  useRedictateAudio,
  useRedictateText,
} from '@/features/assistant/hooks/use-assistant'
import { useAudioRecorder, type RecordedAudio } from '@/features/assistant/hooks/use-audio-recorder'
import { useBrowserDictation } from '@/features/assistant/hooks/use-browser-dictation'
import { useDraftEditor } from '@/features/assistant/hooks/use-draft-editor'
import { useCapacityResources } from '@/features/planning/hooks/use-planning'
import { useToast } from '@/shared/ui/use-toast'

export type FlowPhase = 'loading' | 'capture' | 'redictate' | 'review' | 'done'

/**
 * Estado del panel: captura (voz o texto) → borrador → resultado. Vive en el panel y se
 * reinicia en cada apertura (el panel se monta con otra `key`). Con `draftId` retoma un borrador
 * abierto desde la bandeja: ese no se descarta al cerrar el panel (solo con «Descartar»).
 */
export function useAssistantFlow({
  contextWorkOrderId,
  draftId,
  onClose,
}: {
  contextWorkOrderId: string | null
  draftId: string | null
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const [dictated, setDictated] = useState(false)
  const [draft, setDraftState] = useState<AssistantDraft | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(Boolean(draftId))
  const [correcting, setCorrecting] = useState(false)
  const [resumed, setResumed] = useState(Boolean(draftId))
  const draftRef = useRef<AssistantDraft | null>(null)
  const correctingRef = useRef(false)
  const resumedRef = useRef(Boolean(draftId))
  const disposedRef = useRef(false)

  const createText = useCreateTextDraft()
  const createAudio = useCreateAudioDraft()
  const redictateText = useRedictateText()
  const redictateAudio = useRedictateAudio()
  const confirmDraft = useConfirmDraft()
  const discardDraft = useDiscardDraft()
  const toast = useToast()
  const timeZone = useCapacityResources().data?.timeZone

  const context = contextWorkOrderId ? { contextWorkOrderId } : {}

  function setDraft(next: AssistantDraft | null) {
    draftRef.current = next
    setDraftState(next)
  }

  function setCorrectingMode(next: boolean) {
    correctingRef.current = next
    setCorrecting(next)
  }

  const editor = useDraftEditor({
    onDraft: (next) => {
      setDraft(next)
      markPrivacySeen()
    },
    onGone: () => {
      setCorrectingMode(false)
      setDraft(null)
    },
    onError: setError,
    isDisposed: () => disposedRef.current,
  })

  // Retomar un borrador de la bandeja.
  useEffect(() => {
    if (!draftId) return
    let cancelled = false
    getDraftRequest(draftId)
      .then((loaded) => {
        if (!cancelled) setDraft(loaded)
      })
      .catch((caught) => {
        if (cancelled) return
        setError(assistantErrorMessage(caught))
        // Sin borrador retomado: lo que se cree desde aquí sí es del panel y se descarta al cerrar.
        resumedRef.current = false
        setResumed(false)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
    // Se carga una sola vez: el panel se monta de nuevo en cada apertura.
  }, [draftId])

  /** Crea un borrador; si el panel se cerró con la petición en vuelo, no queda nadie para confirmarlo. */
  function create(action: () => Promise<AssistantDraft>) {
    return editor.run(action, undefined, (result) => {
      if (result.status === 'OPEN') void discardDraftRequest(result.id).catch(() => undefined)
    })
  }

  /** «Volver a hablar»: con 409/404 se recarga el borrador y se sale del modo corrección. */
  async function redictate(action: () => Promise<AssistantDraft>, id: string) {
    const result = await editor.run(action, id)
    if (result) {
      setCorrectingMode(false)
      setText('')
      setDictated(false)
    }
  }

  const recorder = useAudioRecorder((audio: RecordedAudio) => {
    const current = draftRef.current
    const fileName = audioFileName(audio.mimeType)
    if (correctingRef.current && current) {
      void redictate(
        () =>
          redictateAudio
            .mutateAsync({ id: current.id, revision: current.revision, audio: audio.blob, fileName })
            .finally(() => redictateAudio.reset()),
        current.id,
      )
      return
    }
    void create(() =>
      createAudio
        .mutateAsync({ audio: audio.blob, fileName, ...context })
        // Que el audio no se quede en la caché de mutaciones.
        .finally(() => createAudio.reset()),
    )
  })
  const dictation = useBrowserDictation(setText)

  const phase: FlowPhase = loading
    ? 'loading'
    : !draft
      ? 'capture'
      : correcting
        ? 'redictate'
        : draft.status === 'OPEN'
          ? 'review'
          : 'done'
  const submitting =
    createText.isPending || createAudio.isPending || redictateText.isPending || redictateAudio.isPending
  const busy = submitting || editor.updating || confirmDraft.isPending || discardDraft.isPending

  /** Envía el texto del cuadro (o `override`, el que deja el dictado al parar). */
  function sendText(override?: string) {
    const value = (override ?? text).trim()
    if (!value || submitting) return
    dictation.cancel()
    const source = dictated ? 'VOICE_BROWSER' : 'TEXT'
    const current = draftRef.current
    if (correctingRef.current && current) {
      void redictate(
        () => redictateText.mutateAsync({ id: current.id, revision: current.revision, text: value, source }),
        current.id,
      )
      return
    }
    void create(() => createText.mutateAsync({ text: value, source, ...context }))
  }

  /**
   * «Parar dictado»: espera al texto final y lo interpreta sin más toques (D-224). Sin nada
   * nuevo oído no envía y avisa; con el panel cerrado o un doble toque, no hace nada.
   */
  async function stopDictation() {
    const result = await dictation.stopAndCollect()
    if (!result || disposedRef.current) return
    if (!result.send) {
      // Un error real del dictado (red, permiso…) ya se muestra: no se pisa con «No he oído nada».
      if (dictation.lastError()) return
      setError(MSG_DICTATION_EMPTY)
      return
    }
    sendText(result.text)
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

  /** Corrige un campo del borrador (dudas y ediciones de las tarjetas). */
  function patch(actionKey: string, resolved: ResolvedPatch, onInlineError?: (message: string) => void) {
    if (!draft || busy) return
    void editor.patch(draft, actionKey, resolved, onInlineError)
  }

  function resolveDoubt(actionKey: string, field: string, optionId: string) {
    const resolved = doubtPatch(field, optionId)
    if (resolved) patch(actionKey, resolved)
  }

  function confirm() {
    if (!draft || busy) return
    // Aplicado (o enviado a aprobar): el panel se cierra y un aviso dice qué pasó. Si alguna acción
    // falló, el borrador sigue `OPEN` y se queda en la revisión con el error en su tarjeta.
    void editor.run(
      () =>
        confirmDraft.mutateAsync(draft.id).then((result) => {
          const notice = appliedToast(result, timeZone)
          if (notice) {
            toast(notice)
            disposedRef.current = true
            recorder.cancel()
            dictation.cancel()
            onClose()
          }
          return result
        }),
      draft.id,
    )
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

  /** Empieza «Volver a hablar»: se corrige el borrador con una frase nueva. */
  function startCorrecting() {
    if (!draft || busy) return
    setError(null)
    setText('')
    setDictated(false)
    setCorrectingMode(true)
  }

  function cancelCorrecting() {
    recorder.cancel()
    dictation.cancel()
    setError(null)
    setText('')
    setDictated(false)
    setCorrectingMode(false)
  }

  /** Vuelve a la captura con el texto dicho, para corregirlo y reenviarlo. */
  async function editAndRetry() {
    // Con acciones ya aplicadas, repetir la orden las duplicaría.
    if (!draft || draft.actions.some((action) => action.status === 'APPLIED')) return
    const previous = draft
    setText(previous.transcript)
    setError(null)
    resumedRef.current = false
    setResumed(false)
    setDraft(null)
    try {
      await discardDraft.mutateAsync(previous.id)
    } catch {
      // Se ignora: el borrador caduca solo.
    }
  }

  function startOver() {
    resumedRef.current = false
    setResumed(false)
    setText('')
    setDictated(false)
    setError(null)
    setCorrectingMode(false)
    setDraft(null)
  }

  /** Al cerrar: suelta el micrófono y descarta lo que quedó sin confirmar (salvo un borrador retomado). */
  function dispose() {
    disposedRef.current = true
    recorder.cancel()
    dictation.cancel()
    const open = draftRef.current
    if (open && open.status === 'OPEN' && !resumedRef.current) void discardDraftRequest(open.id).catch(() => undefined)
  }

  return {
    phase,
    draft,
    resumed,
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
    updating: editor.updating,
    confirming: confirmDraft.isPending,
    recorder,
    dictation,
    sendText,
    startDictation,
    stopDictation,
    startRecording,
    patch,
    resolveDoubt,
    confirm,
    discard,
    startCorrecting,
    cancelCorrecting,
    editAndRetry,
    startOver,
    dispose,
  }
}

export type AssistantFlow = ReturnType<typeof useAssistantFlow>
