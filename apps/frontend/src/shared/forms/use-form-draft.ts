import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FieldValues, UseFormReturn } from 'react-hook-form'
import { useAuth } from '@/features/auth/model/auth-store'
import {
  clearDraft,
  readDraft,
  writeDraft,
  type DraftScope,
} from '@/shared/forms/form-draft-storage'

const DEBOUNCE_MS = 500

export type RestoredDraft<T> = {
  values: T
  meta?: Record<string, unknown>
  savedAt: number
  signatureDropped: boolean
}

export type FormDraftOptions<T extends FieldValues> = {
  form: UseFormReturn<T>
  /** Nombre estable del formulario (parte de la clave). */
  formName: string
  /** Distingue borradores del mismo formulario (p. ej. el id de la cita). */
  scopeId?: string
  /** Solo se guarda mientras es `true` (modal abierto). */
  enabled: boolean
  /** Súbela cuando cambie la forma de los valores: los borradores antiguos se descartan. */
  schemaVersion: number
  /** Campos que se guardan (por defecto, todos menos los prohibidos como tokens). */
  fields?: readonly string[]
  /** Campo con la firma (dataURL): si no cabe en el almacenamiento, se guarda sin ella. */
  signatureField?: string
  /** Estado de interfaz que no es un campo y hay que recuperar (se lee al guardar). */
  meta?: () => Record<string, unknown> | undefined
}

/**
 * Borrador autoguardado de un formulario de React Hook Form (T-0080). Guarda con debounce de 500 ms,
 * al ocultar la página (`visibilitychange`, `pagehide`) y al desmontar o cerrar. El formulario que
 * lo usa debe llamar a `restore()` al abrirse y a `clear()` al crear o descartar.
 */
export function useFormDraft<T extends FieldValues>({
  form,
  formName,
  scopeId,
  enabled,
  schemaVersion,
  fields,
  signatureField,
  meta,
}: FormDraftOptions<T>) {
  const { user } = useAuth()
  const tenantId = user?.tenantId
  const userId = user?.userId
  const [restoredAt, setRestoredAt] = useState<number | null>(null)
  const [signatureDropped, setSignatureDropped] = useState(false)

  // Subscribe `isDirty` del formulario para que RHF lo calcule; se lee en vivo desde el control.
  void form.formState.isDirty

  const scope: DraftScope | null = tenantId && userId ? { tenantId, userId, form: formName, scopeId } : null
  const scopeKey = scope ? `${scope.tenantId}|${scope.userId}|${formName}|${scopeId ?? ''}` : ''

  // Antes que los efectos de layout del formulario que lo usa (restaurar al abrir leen `scope`).
  const live = useRef({ form, scope, schemaVersion, fields, signatureField, meta })
  useLayoutEffect(() => {
    live.current = { form, scope, schemaVersion, fields, signatureField, meta }
  })

  // Tras `clear()` no se escribe hasta el siguiente cambio del formulario, apertura o cambio de clave.
  const cleared = useRef(false)
  const timer = useRef<number | undefined>(undefined)

  const saveFor = useCallback((target: DraftScope | null) => {
    const current = live.current
    if (!target || cleared.current || !current.form.control._formState.isDirty) return
    const result = writeDraft(target, current.schemaVersion, {
      values: current.form.getValues() as Record<string, unknown>,
      meta: current.meta?.(),
      fields: current.fields,
      signatureField: current.signatureField,
    })
    if (result === 'saved-without-signature') setSignatureDropped(true)
  }, [])

  const flush = useCallback(() => {
    window.clearTimeout(timer.current)
    saveFor(live.current.scope)
  }, [saveFor])

  const clear = useCallback(() => {
    window.clearTimeout(timer.current)
    cleared.current = true
    const target = live.current.scope
    if (target) clearDraft(target)
    setRestoredAt(null)
    setSignatureDropped(false)
  }, [])

  const restore = useCallback((): RestoredDraft<T> | null => {
    const target = live.current.scope
    const draft = target ? readDraft(target, live.current.schemaVersion) : null
    cleared.current = false
    setRestoredAt(draft?.savedAt ?? null)
    setSignatureDropped(Boolean(draft?.signatureDropped))
    if (!draft) return null
    return {
      values: draft.values as T,
      meta: draft.meta,
      savedAt: draft.savedAt,
      signatureDropped: Boolean(draft.signatureDropped),
    }
  }, [])

  useEffect(() => {
    if (!enabled || !scope) return
    cleared.current = false
    const target = scope
    const subscription = form.watch(() => {
      // Un cambio tras `clear()` («Empezar de cero») vuelve a guardar; tras crear no hay cambios.
      cleared.current = false
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => saveFor(target), DEBOUNCE_MS)
    })
    const onHide = () => {
      if (document.visibilityState === 'hidden') {
        window.clearTimeout(timer.current)
        saveFor(target)
      }
    }
    const onPageHide = () => {
      window.clearTimeout(timer.current)
      saveFor(target)
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      subscription.unsubscribe()
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onPageHide)
      window.clearTimeout(timer.current)
    }
    // `scopeKey` identifica la clave; `scope` se recrea en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, scopeKey, form, saveFor])

  // Al desmontar, cerrar o cambiar de clave se guarda con la clave anterior. Va en el cleanup de un
  // efecto de layout: corre antes de que el formulario se reinicie con los valores de la nueva clave.
  useLayoutEffect(() => {
    if (!enabled || !scope) return
    const target = scope
    return () => saveFor(target)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, scopeKey, saveFor])

  return { restore, flush, clear, restoredAt, signatureDropped }
}

export type FormDraftApi = ReturnType<typeof useFormDraft>
