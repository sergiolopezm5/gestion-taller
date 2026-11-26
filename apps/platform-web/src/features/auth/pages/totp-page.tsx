import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { verifyTotp } from '@/features/auth/api/auth-api'
import { AuthLayout } from '@/features/auth/components/auth-layout'
import { clearPendingLogin, savePendingLogin } from '@/features/auth/lib/pending-login'
import { ApiError, getErrorMessage } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'
import { FormField } from '@/shared/ui/form-field'
import { ErrorState } from '@/shared/ui/states'

export function TotpPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [useRecovery, setUseRecovery] = useState(false)
  const [value, setValue] = useState('')

  const mutation = useMutation({
    mutationFn: verifyTotp,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.auth.me })
      clearPendingLogin()
      navigate('/', { replace: true })
    },
    onError: (error) => {
      // Si aún quedaba la contraseña temporal por cambiar, se cambia primero.
      if (error instanceof ApiError && error.code === 'PASSWORD_CHANGE_REQUIRED') {
        savePendingLogin({ next: 'totp', mustChangePassword: true })
        navigate('/cuenta/2fa', { replace: true })
      }
    },
  })

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = value.trim()
    mutation.mutate(useRecovery ? { recoveryCode: trimmed } : { code: trimmed })
  }

  const toggleMode = () => {
    setUseRecovery((current) => !current)
    setValue('')
    mutation.reset()
  }

  return (
    <AuthLayout
      title="Verificación en dos pasos"
      description={
        useRecovery
          ? 'Introduce uno de tus códigos de recuperación. Cada código solo sirve una vez.'
          : 'Introduce el código de 6 dígitos de tu aplicación de autenticación.'
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {useRecovery ? (
          <FormField
            key="recovery"
            id="totp-recovery"
            label="Código de recuperación"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        ) : (
          <FormField
            key="code"
            id="totp-code"
            label="Código de verificación"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            required
            value={value}
            onChange={(event) => setValue(event.target.value.replace(/\D/g, ''))}
          />
        )}
        {mutation.isError ? <ErrorState message={getErrorMessage(mutation.error)} /> : null}
        <Button type="submit" className="w-full" disabled={mutation.isPending || !value.trim()}>
          {mutation.isPending ? 'Verificando…' : 'Verificar'}
        </Button>
        <div className="flex flex-col gap-1 sm:flex-row sm:justify-between">
          <Button type="button" variant="link" className="h-auto px-0 shadow-none" onClick={toggleMode}>
            {useRecovery ? 'Usar el código de la aplicación' : 'Usar un código de recuperación'}
          </Button>
          <Button asChild variant="link" className="h-auto px-0 shadow-none">
            <Link to="/login">Volver a iniciar sesión</Link>
          </Button>
        </div>
      </form>
    </AuthLayout>
  )
}
