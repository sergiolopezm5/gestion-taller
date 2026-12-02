import { useState, type ComponentProps } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

/**
 * Campo de texto que envía su valor al salir (blur) o con Enter, solo si cambió y es válido.
 * Si el valor de fuera cambia (el borrador se recargó), el campo lo recoge.
 */
export function CommitInput({
  id,
  label,
  value,
  disabled,
  hint,
  validate,
  onCommit,
  className,
  ...inputProps
}: {
  id: string
  label: string
  value: string
  disabled?: boolean
  hint?: string
  /** Devuelve el error a mostrar, o `null` si el texto es válido. */
  validate: (text: string) => string | null
  onCommit: (text: string) => void
} & Omit<ComponentProps<typeof Input>, 'value' | 'onChange' | 'onBlur' | 'onKeyDown' | 'id' | 'disabled'>) {
  const [text, setText] = useState(value)
  const [seen, setSeen] = useState(value)
  const [error, setError] = useState<string | null>(null)
  if (value !== seen) {
    setSeen(value)
    setText(value)
    setError(null)
  }

  function commit() {
    if (text.trim() === value.trim()) {
      setError(null)
      return
    }
    const problem = validate(text)
    setError(problem)
    if (!problem) onCommit(text.trim())
  }

  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <Input
        {...inputProps}
        id={id}
        value={text}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={cn(error && 'border-destructive', className)}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commit()
          }
        }}
      />
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  )
}
