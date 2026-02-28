import { useState, type ReactNode } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react'
import { Button, type ButtonProps } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

export type AlertTone = 'info' | 'warning' | 'danger' | 'success'

export type AlertAction = {
  label: string
  variant?: ButtonProps['variant']
}

type BaseOptions = {
  tone?: AlertTone
  title: string
  description?: string
  icon?: ReactNode
  confirmAction?: AlertAction
  cancelAction?: AlertAction
}

export type AlertModalOptions = BaseOptions
export type ConfirmOptions = BaseOptions

export type PromptOptions = BaseOptions & {
  input: {
    label?: string
    placeholder?: string
    defaultValue?: string
    required?: boolean
    validate?: (value: string) => string | null
  }
}

export type AlertRequest =
  | { kind: 'alert'; options: AlertModalOptions }
  | { kind: 'confirm'; options: ConfirmOptions }
  | { kind: 'prompt'; options: PromptOptions }

const toneStyles: Record<AlertTone, { icon: ReactNode; iconClassName: string; confirmVariant: ButtonProps['variant'] }> = {
  info: {
    icon: <Info className="h-7 w-7" />,
    iconClassName: 'text-blue-600',
    confirmVariant: 'default',
  },
  warning: {
    icon: <AlertTriangle className="h-7 w-7" />,
    iconClassName: 'text-amber-600',
    confirmVariant: 'secondary',
  },
  danger: {
    icon: <AlertCircle className="h-7 w-7" />,
    iconClassName: 'text-destructive',
    confirmVariant: 'destructive',
  },
  success: {
    icon: <CheckCircle2 className="h-7 w-7" />,
    iconClassName: 'text-emerald-600',
    confirmVariant: 'default',
  },
}

type Props = {
  request: AlertRequest | null
  onConfirm: (value?: string) => void
  onCancel: () => void
}

export function AppAlertModal({ request, onConfirm, onCancel }: Props) {
  const initialPromptValue = request?.kind === 'prompt' ? (request.options.input.defaultValue ?? '') : ''
  const [promptValue, setPromptValue] = useState(initialPromptValue)
  const [promptError, setPromptError] = useState<string | null>(null)

  if (!request) return null

  const options = request.options
  const tone = options.tone ?? 'info'
  const style = toneStyles[tone]
  const confirmAction = options.confirmAction ?? {
    label: request.kind === 'alert' ? 'Entendido' : 'Confirmar',
    variant: style.confirmVariant,
  }
  const cancelAction = options.cancelAction ?? {
    label: 'Cancelar',
    variant: 'outline',
  }
  const showCancel = request.kind !== 'alert'

  const handleConfirm = () => {
    if (request.kind !== 'prompt') {
      onConfirm()
      return
    }

    const value = promptValue.trim()
    const isRequired = Boolean(request.options.input.required)
    if (isRequired && !value) {
      setPromptError('Este campo es obligatorio.')
      return
    }
    const validationError = request.options.input.validate?.(value) ?? null
    if (validationError) {
      setPromptError(validationError)
      return
    }

    onConfirm(value)
  }

  return (
    <AlertDialog open>
      <AlertDialogContent
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <AlertDialogHeader>
          <div className="mx-auto mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full border">
            <span className={cn(style.iconClassName)}>{options.icon ?? style.icon}</span>
          </div>
          <AlertDialogTitle>{options.title}</AlertDialogTitle>
          {options.description ? <AlertDialogDescription>{options.description}</AlertDialogDescription> : null}
        </AlertDialogHeader>

        {request.kind === 'prompt' ? (
          <div className="space-y-2 px-6 pt-4">
            {request.options.input.label ? <Label htmlFor="app-alert-prompt-input">{request.options.input.label}</Label> : null}
            <Input
              id="app-alert-prompt-input"
              value={promptValue}
              placeholder={request.options.input.placeholder}
              onChange={(event) => {
                setPromptValue(event.target.value)
                if (promptError) setPromptError(null)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  handleConfirm()
                }
              }}
              autoFocus
            />
            {promptError ? <p className="text-xs text-destructive">{promptError}</p> : null}
          </div>
        ) : null}

        <AlertDialogFooter>
          {showCancel ? (
            <AlertDialogCancel asChild>
              <Button type="button" variant={cancelAction.variant} onClick={onCancel}>
                {cancelAction.label}
              </Button>
            </AlertDialogCancel>
          ) : null}

          <AlertDialogAction asChild>
            <Button
              type="button"
              variant={confirmAction.variant}
              onClick={handleConfirm}
            >
              {confirmAction.label}
            </Button>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
