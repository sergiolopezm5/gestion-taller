import { useCallback, useEffect, useRef, useState } from 'react'
import { useAppAlert } from '@/shared/ui/use-app-alert'

type DirtyGuardOptions = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Si se pasa, manda sobre la detección automática (`false` en paneles con autoguardado). */
  isDirty?: boolean
  /** Se llama al cerrar por la vía del usuario (X, Cancelar, Escape), tras confirmar si había cambios. */
  onCancel?: () => void
}

/**
 * Cierre seguro de modales y paneles: la X, «Cancelar» y Escape llaman a `requestClose()`, que
 * pregunta «¿Descartar cambios?» si el usuario ha tocado algo. Cerrar desde código (`open=false`
 * tras guardar) no pasa por aquí y no pregunta.
 *
 * `dirtyProps` va sobre el cuerpo del modal: los eventos `input`/`change` de React también
 * burbujean desde portales hijos (p. ej. la búsqueda de `EntityPicker`).
 */
export function useDirtyGuard({ open, onOpenChange, isDirty, onCancel }: DirtyGuardOptions) {
  const { confirm } = useAppAlert()
  const [touched, setTouched] = useState(false)
  const asking = useRef(false)

  useEffect(() => {
    // Cada apertura empieza limpia.
    if (open) setTouched(false)
  }, [open])

  const dirty = isDirty ?? touched

  const markDirty = useCallback(() => setTouched(true), [])

  const requestClose = useCallback(async () => {
    if (asking.current) return
    if (dirty) {
      asking.current = true
      try {
        const discard = await confirm({
          tone: 'warning',
          title: '¿Descartar cambios?',
          description: 'Se perderán los cambios que no has guardado.',
          confirmAction: { label: 'Descartar' },
        })
        if (!discard) return
      } finally {
        asking.current = false
      }
    }
    onCancel?.()
    onOpenChange(false)
  }, [dirty, confirm, onCancel, onOpenChange])

  return {
    requestClose,
    dirtyProps: { onInputCapture: markDirty, onChangeCapture: markDirty },
    isDirty: dirty,
  }
}
