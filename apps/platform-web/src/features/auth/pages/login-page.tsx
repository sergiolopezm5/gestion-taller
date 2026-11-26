import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { login } from '@/features/auth/api/auth-api'
import { AuthLayout } from '@/features/auth/components/auth-layout'
import { savePendingLogin } from '@/features/auth/lib/pending-login'
import { getErrorMessage } from '@/shared/api/http-client'
import { FormField } from '@/shared/ui/form-field'
import { ErrorState } from '@/shared/ui/states'

export function LoginPage() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  const mutation = useMutation({
    mutationFn: login,
    onSuccess: (result) => {
      savePendingLogin({ next: result.next, mustChangePassword: Boolean(result.mustChangePassword) })
      // El cambio de contraseña temporal va siempre antes del TOTP y del alta del 2FA.
      const toSetup = result.next === 'setup' || Boolean(result.mustChangePassword)
      navigate(toSetup ? '/cuenta/2fa' : '/login/2fa', { replace: true })
    },
  })

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    mutation.mutate({ email: email.trim(), password })
  }

  return (
    <AuthLayout title="Iniciar sesión" description="Acceso exclusivo para el equipo de la plataforma.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <FormField
          id="login-email"
          label="Correo electrónico"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <FormField
          id="login-password"
          label="Contraseña"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {mutation.isError ? <ErrorState message={getErrorMessage(mutation.error)} /> : null}
        <Button type="submit" className="w-full" disabled={mutation.isPending || !email || !password}>
          {mutation.isPending ? 'Comprobando…' : 'Continuar'}
        </Button>
      </form>
    </AuthLayout>
  )
}
