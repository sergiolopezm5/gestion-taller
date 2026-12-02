import { getDraftRequest } from '@/features/assistant/api/assistant-api'
import { useUpdateDraft } from '@/features/assistant/hooks/use-assistant'
import { assistantErrorMessage } from '@/features/assistant/lib/assistant-errors'
import type { AssistantDraft, ResolvedPatch } from '@/features/assistant/model/types'

interface DraftEditorOptions {
  /** El borrador cambió (respuesta de una petición o recarga tras un 409/404). */
  onDraft: (draft: AssistantDraft) => void
  /** El borrador ya no existe o no se pudo recargar. */
  onGone: () => void
  onError: (message: string | null) => void
  /** Devuelve `true` si el contenedor (panel, detalle) ya se cerró: se ignora el resultado. */
  isDisposed?: () => boolean
}

/**
 * Lanza peticiones sobre un borrador con recuperación: si fallan con 409 (otra persona lo tocó o
 * la `revision` quedó vieja) o 404, se recarga el borrador en vez de repetir con datos viejos.
 * Lo comparten el panel del asistente y el detalle de la bandeja.
 */
export function useDraftEditor({ onDraft, onGone, onError, isDisposed }: DraftEditorOptions) {
  const updateDraft = useUpdateDraft()

  /**
   * `recoverId`: borrador que se recarga si la petición falla con 409 o 404.
   * `onDisposedResult`: qué hacer con el resultado si se cerró el contenedor con la petición en vuelo.
   */
  async function run(
    action: () => Promise<AssistantDraft>,
    recoverId?: string,
    onDisposedResult?: (draft: AssistantDraft) => void,
  ): Promise<AssistantDraft | null> {
    onError(null)
    try {
      const result = await action()
      if (isDisposed?.()) {
        onDisposedResult?.(result)
        return null
      }
      onDraft(result)
      return result
    } catch (caught) {
      if (isDisposed?.()) return null
      onError(assistantErrorMessage(caught))
      const status = (caught as { status?: unknown } | null)?.status
      if (recoverId && (status === 409 || status === 404)) {
        try {
          const fresh = await getDraftRequest(recoverId)
          if (!isDisposed?.()) onDraft(fresh)
        } catch {
          if (!isDisposed?.()) onGone()
        }
      }
      return null
    }
  }

  /** Corrige `resolved` de una acción con la `revision` actual del borrador. */
  function patch(draft: AssistantDraft, actionKey: string, resolved: ResolvedPatch) {
    if (updateDraft.isPending) return Promise.resolve(null)
    return run(
      () =>
        updateDraft.mutateAsync({
          id: draft.id,
          revision: draft.revision,
          actions: [{ key: actionKey, resolved }],
        }),
      draft.id,
    )
  }

  return { run, patch, updating: updateDraft.isPending }
}
