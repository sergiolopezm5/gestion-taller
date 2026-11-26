import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import QRCode from 'qrcode'
import { Button } from '@/components/ui/button'
import {
  changePassword,
  enableTwoFactor,
  getTwoFactorSetup,
} from '@/features/auth/api/auth-api'
import { AuthLayout } from '@/features/auth/components/auth-layout'
import { clearPendingLogin, readPendingLogin, savePendingLogin } from '@/features/auth/lib/pending-login'
import { ApiError, getErrorMessage } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'
import { FormField } from '@/shared/ui/form-field'
import { SecretBlock } from '@/shared/ui/secret-block'
import { ErrorState, LoadingState } from '@/shared/ui/states'

type Step = 'password' | 'qr' | 'codes'

export function AccountSetupPage() {
  const pending = readPendingLogin()
  const needsSetup = pending?.next !== 'totp'
  const [step, setStep] = useState<Step>(pending?.mustChangePassword ? 'password' : 'qr')
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([])
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const finish = async () => {
    clearPendingLogin()
    await queryClient.invalidateQueries({ queryKey: queryKeys.auth.me })
    navigate('/', { replace: true })
  }

  if (step === 'password') {
    return (
      <AuthLayout
        title="Cambia tu contraseña"
        description="Tu contraseña es temporal. Elige una nueva para continuar."
      >
        <PasswordStep
          onDone={() => {
            savePendingLogin({ next: pending?.next ?? 'setup', mustChangePassword: false })
            if (needsSetup) setStep('qr')
            else navigate('/login/2fa', { replace: true })
          }}
        />
      </AuthLayout>
    )
  }

  if (step === 'codes') {
    return (
      <AuthLayout
        title="Guarda tus códigos de recuperación"
        description="Cada código sirve una vez si pierdes el acceso a tu aplicación de autenticación."
      >
        <div className="space-y-4">
          <SecretBlock values={recoveryCodes} copyLabel="Copiar códigos" />
          <p className="rounded-control border border-warning/40 bg-warning/10 p-3 text-sm" role="note">
            Esta es la única vez que verás estos códigos. Guárdalos en un gestor de contraseñas antes de
            continuar.
          </p>
          <Button type="button" className="w-full" onClick={() => void finish()}>
            He guardado los códigos
          </Button>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Activa la verificación en dos pasos"
      description="Escanea el código con tu aplicación de autenticación e introduce el código que muestre."
    >
      <QrStep
        onPasswordRequired={() => setStep('password')}
        onDone={(codes) => {
          setRecoveryCodes(codes)
          setStep('codes')
        }}
      />
    </AuthLayout>
  )
}

function PasswordStep({ onDone }: { onDone: () => void }) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  const mutation = useMutation({ mutationFn: changePassword, onSuccess: onDone })

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (newPassword !== confirmPassword) {
      setLocalError('Las contraseñas nuevas no coinciden. Revísalas y vuelve a escribirlas.')
      return
    }
    setLocalError(null)
    mutation.mutate({ currentPassword, newPassword })
  }

  const error = localError ?? (mutation.isError ? getErrorMessage(mutation.error) : null)

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <FormField
        id="current-password"
        label="Contraseña temporal"
        type="password"
        autoComplete="current-password"
        required
        value={currentPassword}
        onChange={(event) => setCurrentPassword(event.target.value)}
      />
      <FormField
        id="new-password"
        label="Contraseña nueva"
        hint="Máximo 72 caracteres (72 bytes: los acentos y símbolos cuentan más)."
        type="password"
        autoComplete="new-password"
        required
        value={newPassword}
        onChange={(event) => setNewPassword(event.target.value)}
      />
      <FormField
        id="confirm-password"
        label="Repite la contraseña nueva"
        type="password"
        autoComplete="new-password"
        required
        value={confirmPassword}
        onChange={(event) => setConfirmPassword(event.target.value)}
      />
      {error ? <ErrorState message={error} /> : null}
      <Button
        type="submit"
        className="w-full"
        disabled={mutation.isPending || !currentPassword || !newPassword || !confirmPassword}
      >
        {mutation.isPending ? 'Guardando…' : 'Cambiar contraseña'}
      </Button>
    </form>
  )
}

function QrStep({
  onDone,
  onPasswordRequired,
}: {
  onDone: (recoveryCodes: string[]) => void
  onPasswordRequired: () => void
}) {
  const [code, setCode] = useState('')
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null)
  const [qrFailed, setQrFailed] = useState(false)

  // Genera un secreto nuevo en la API: es una mutación (no se cachea) y se
  // lanza una sola vez al entrar en este paso.
  const setupMutation = useMutation({ mutationFn: getTwoFactorSetup, gcTime: 0 })
  const setupStarted = useRef(false)
  const { mutate: startSetup } = setupMutation
  useEffect(() => {
    if (setupStarted.current) return
    setupStarted.current = true
    startSetup()
  }, [startSetup])

  const uri = setupMutation.data?.otpauthUri
  useEffect(() => {
    if (!uri) return
    let cancelled = false
    QRCode.toDataURL(uri, { margin: 1, width: 220 })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url)
      })
      .catch(() => {
        if (!cancelled) setQrFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [uri])

  const mutation = useMutation({
    mutationFn: enableTwoFactor,
    onSuccess: (result) => onDone(result.recoveryCodes),
  })

  // La API exige haber cambiado la contraseña temporal antes del alta del 2FA.
  const passwordRequired = [setupMutation.error, mutation.error].some(
    (error) => error instanceof ApiError && error.code === 'PASSWORD_CHANGE_REQUIRED',
  )
  useEffect(() => {
    if (passwordRequired) onPasswordRequired()
  }, [passwordRequired, onPasswordRequired])

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    mutation.mutate({ code: code.trim() })
  }

  if (!setupMutation.data && !setupMutation.isError) return <LoadingState label="Preparando el código QR…" />
  if (setupMutation.isError || !setupMutation.data) {
    return (
      <ErrorState
        message={`${getErrorMessage(setupMutation.error)} Si el problema continúa, vuelve a iniciar sesión.`}
      />
    )
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <div className="flex flex-col items-center gap-3">
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt="Código QR para tu aplicación de autenticación"
            width={220}
            height={220}
            className="rounded-control border bg-background"
          />
        ) : qrFailed ? (
          <ErrorState message="No se ha podido dibujar el código QR. Usa la clave de abajo." />
        ) : (
          <LoadingState label="Generando el código QR…" />
        )}
        <div className="w-full space-y-1 text-center">
          <p className="text-xs text-muted-foreground">¿No puedes escanearlo? Introduce esta clave a mano:</p>
          <p className="select-all break-all font-mono text-sm">{setupMutation.data.secret}</p>
        </div>
      </div>
      <FormField
        id="setup-code"
        label="Código de verificación"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        required
        value={code}
        onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
      />
      {mutation.isError ? <ErrorState message={getErrorMessage(mutation.error)} /> : null}
      <Button type="submit" className="w-full" disabled={mutation.isPending || code.length < 6}>
        {mutation.isPending ? 'Activando…' : 'Activar verificación'}
      </Button>
    </form>
  )
}
