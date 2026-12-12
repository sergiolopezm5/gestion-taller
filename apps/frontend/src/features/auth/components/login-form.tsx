import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/features/auth/model/auth-store'
import { afterLoginTarget, clearAfterLogin } from '@/features/auth/lib/after-login'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AlertTriangle, Eye, EyeOff } from 'lucide-react'
import { SESSION_EXPIRED_MESSAGE, hasSessionExpiredNotice } from '@/shared/api/session-expiry'

export function LoginForm() {
  const navigate = useNavigate()
  const { login } = useAuth()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  // Se lee al montar: el aviso se borra al entrar (o al cerrar sesión).
  const [sessionExpired] = useState(hasSessionExpiredNotice)
  const errorRef = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    if (error) errorRef.current?.focus()
  }, [error])

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setSubmitting(true)

    try {
      await login({ email, password })
      // §7.4: la pantalla que se pidió (p. ej. al tocar un aviso), validada y con el router.
      const target = afterLoginTarget()
      clearAfterLogin()
      navigate(target, { replace: true })
    } catch {
      setError('No hemos podido iniciar sesión. Revisa tus datos e inténtalo de nuevo.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="min-w-0 space-y-5" onSubmit={handleSubmit}>
      {sessionExpired ? (
        <p
          className="flex items-start gap-2 rounded-control border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-foreground"
          role="status"
        >
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          {SESSION_EXPIRED_MESSAGE}
        </p>
      ) : null}

      <div className="space-y-1.5">
        <label className="text-[13px] font-medium" htmlFor="email">
          Correo electrónico
        </label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          autoFocus
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="admin@taller.com"
        />
      </div>

      <div className="space-y-1.5">
        <label className="text-[13px] font-medium" htmlFor="password">
          Contraseña
        </label>
        <div className="relative">
          <Input
            id="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="pr-12 lg:pr-10"
          />
          <button
            type="button"
            onClick={() => setShowPassword((current) => !current)}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-control text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring lg:w-9"
            aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            aria-pressed={showPassword}
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {error ? (
        <p
          ref={errorRef}
          className="rounded-control border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive focus:outline-none"
          role="alert"
          tabIndex={-1}
        >
          {error}
        </p>
      ) : null}

      <Button className="w-full" disabled={submitting} type="submit">
        {submitting ? 'Entrando…' : 'Entrar'}
      </Button>
    </form>
  )
}
