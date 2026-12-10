import { useState } from 'react'
import type { ComponentType, SVGProps } from 'react'
import { cn } from '@/lib/utils'

type IconComponent = ComponentType<SVGProps<SVGSVGElement>>

export function InspectionNoteField({
  title,
  addLabel,
  placeholder,
  value,
  onCommit,
  disabled,
  surface = 'muted',
  forceOpen = false,
  readOnly = false,
}: {
  title: string
  addLabel: string
  placeholder: string
  value: string
  onCommit: (value: string) => void
  disabled?: boolean
  surface?: 'muted' | 'white'
  forceOpen?: boolean
  /** Muestra la nota como texto, sin campo ni botón de añadir. */
  readOnly?: boolean
}) {
  const [open, setOpen] = useState(Boolean(value))
  const [draft, setDraft] = useState(value)

  if (readOnly) {
    if (!value) return null
    return (
      <div
        className={cn(
          'rounded-2xl border border-border p-3',
          surface === 'muted' ? 'bg-muted/20' : 'bg-white',
        )}
      >
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {title}
        </p>
        <p className="whitespace-pre-wrap text-sm text-foreground">{value}</p>
      </div>
    )
  }

  if (!open && !forceOpen) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        className={cn(
          'mr-2 min-h-11 touch-manipulation rounded-xl border border-dashed px-4 py-3 text-sm text-primary transition-colors hover:border-primary/40 hover:bg-primary/5 active:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-70',
        )}
      >
        + {addLabel}
      </button>
    )
  }

  return (
    <div
      className={cn(
        'rounded-2xl border border-border p-3',
        surface === 'muted' ? 'bg-muted/20' : 'bg-white',
      )}
    >
      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {title}
      </p>
      <textarea
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => onCommit(draft)}
        placeholder={placeholder}
        disabled={disabled}
        className={cn(
          'min-h-16 w-full resize-y border-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground',
          disabled && 'cursor-not-allowed opacity-70',
        )}
      />
    </div>
  )
}

export function InspectionNoteActionButton({
  label,
  icon: Icon,
  active,
  disabled,
  onClick,
}: {
  label: string
  icon: IconComponent
  active?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        'grid h-11 w-11 shrink-0 touch-manipulation place-items-center rounded-xl border border-dashed text-primary transition-colors lg:h-[30px] lg:w-[30px]',
        'hover:border-primary/40 hover:bg-primary/5 active:bg-primary/10',
        active && 'border-primary/50 bg-primary/10 ring-1 ring-primary/15',
        disabled && 'cursor-not-allowed opacity-60',
      )}
    >
      <Icon className="h-5 w-5" />
    </button>
  )
}
