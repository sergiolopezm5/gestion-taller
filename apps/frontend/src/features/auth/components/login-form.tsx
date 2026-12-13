import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useAuth } from '@/features/auth/model/auth-store'
import { afterLoginTarget, clearAfterLogin } from '@/features/auth/lib/after-login'
import { loginErrorMessage } from '@/features/auth/lib/login-error'
import {
  LOGIN_EMAIL_MAX,
  LOGIN_PASSWORD_MAX,
  loginSchema,
  type LoginValues,
} from '@/features/auth/model/login-schema'
import { Button } from '@/components/ui/button'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { AlertTriangle, Eye, EyeOff } from 'lucide-react'
import { SESSION_EXPIRED_MESSAGE, hasSessionExpiredNotice } from '@/shared/api/session-expiry'
import { formSubmitHandler } from '@/shared/forms/submit'
import { isAppMode } from '@/shared/pwa/display-mode'

export function LoginForm() {
  const navigate = useNavigate()
  const { login } = useAuth()

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '', rememberMe: isAppMode() },
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  // Se lee al montar: el aviso se borra al entrar (o al cerrar sesión).
  const [sessionExpired] = useState(hasSessionExpiredNotice)
  const errorRef = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    if (error) errorRef.current?.focus()
  }, [error])

  const submit = formSubmitHandler(form, async (values) => {
    setError(null)
    setSubmitting(true)

    try {
      await login({
        email: values.email,
        password: values.password,
        rememberMe: values.rememberMe,
        isApp: isAppMode(),
      })
      // §7.4: la pantalla que se pidió (p. ej. al tocar un aviso), validada y con el router.
      const target = afterLoginTarget()
      clearAfterLogin()
      navigate(target, { replace: true })
    } catch (loginError) {
      setError(loginErrorMessage(loginError))
    } finally {
      setSubmitting(false)
    }
  })

  return (
    <Form {...form}>
      <form noValidate className="min-w-0 space-y-5" onSubmit={submit}>
        {sessionExpired ? (
          <p
            className="flex items-start gap-2 rounded-control border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-foreground"
            role="status"
          >
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            {SESSION_EXPIRED_MESSAGE}
          </p>
        ) : null}

        <FormField
          name="email"
          render={({ field }) => (
            <FormItem className="space-y-1.5">
              <FormLabel>Correo electrónico</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  type="email"
                  autoComplete="email"
                  autoFocus
                  maxLength={LOGIN_EMAIL_MAX}
                  placeholder="admin@taller.com"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          name="password"
          render={({ field }) => (
            <FormItem className="space-y-1.5">
              <FormLabel>Contraseña</FormLabel>
              <div className="relative">
                <FormControl>
                  <Input
                    {...field}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    maxLength={LOGIN_PASSWORD_MAX}
                    className="pr-12 lg:pr-10"
                  />
                </FormControl>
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
              <FormMessage />
            </FormItem>
          )}
        />

        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-muted-foreground lg:min-h-9">
          <input type="checkbox" className="h-4 w-4 rounded" {...form.register('rememberMe')} />
          Recordarme en este dispositivo
        </label>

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
    </Form>
  )
}
