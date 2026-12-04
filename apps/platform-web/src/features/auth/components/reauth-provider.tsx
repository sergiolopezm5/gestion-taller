import { useCallback, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { reauth } from '@/features/auth/api/auth-api'
import {
  ReauthCancelledError,
  ReauthContext,
  type ReauthApi,
} from '@/features/auth/components/reauth-context'
import { getErrorMessage, isReauthRequired } from '@/shared/api/http-client'
import { FormModal } from '@/shared/ui/form-modal'

type Waiter = { resolve: () => void; reject: (error: Error) => void }

export function ReauthProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [submitting, setSubmitting] = useState(false)
  const waiterRef = useRef<Waiter | null>(null)

  const askForCode = useCallback(
    () =>
      new Promise<void>((resolve, reject) => {
        waiterRef.current = { resolve, reject }
        setCode('')
        setError(undefined)
        setOpen(true)
      }),
    [],
  )

  const withReauth = useCallback(
    async <T,>(action: () => Promise<T>): Promise<T> => {
      try {
        return await action()
      } catch (failure) {
        if (!isReauthRequired(failure)) throw failure
        await askForCode()
        return action()
      }
    },
    [askForCode],
  )

  const close = (cancelled: boolean) => {
    setOpen(false)
    if (cancelled) waiterRef.current?.reject(new ReauthCancelledError())
    waiterRef.current = null
  }

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitting(true)
    setError(undefined)
    try {
      await reauth({ code: code.trim() })
      const waiter = waiterRef.current
      setOpen(false)
      waiterRef.current = null
      waiter?.resolve()
    } catch (failure) {
      setError(getErrorMessage(failure))
    } finally {
      setSubmitting(false)
    }
  }

  const value = useMemo<ReauthApi>(() => ({ withReauth }), [withReauth])

  return (
    <ReauthContext.Provider value={value}>
      {children}
      <FormModal
        open={open}
        onOpenChange={(next) => {
          if (!next) close(true)
        }}
        title="Confirma que eres tú"
        description="Esta acción es sensible. Introduce el código de tu aplicación de autenticación."
        formId="reauth-form"
        submitLabel="Confirmar"
        submittingLabel="Verificando…"
        isSubmitting={submitting}
        submitDisabled={code.trim().length < 6}
        errorMessage={error}
        maxWidthClassName="max-w-md"
      >
        <form id="reauth-form" onSubmit={onSubmit} className="space-y-1.5">
          <Label htmlFor="reauth-code">Código de verificación</Label>
          <Input
            id="reauth-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
            autoFocus
          />
        </form>
      </FormModal>
    </ReauthContext.Provider>
  )
}
