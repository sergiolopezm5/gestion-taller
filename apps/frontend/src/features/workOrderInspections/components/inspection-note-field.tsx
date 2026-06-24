import { useState } from 'react'
import { cn } from '@/lib/utils'

export function InspectionNoteField({
  title,
  addLabel,
  placeholder,
  value,
  onCommit,
  disabled,
  surface = 'muted',
}: {
  title: string
  addLabel: string
  placeholder: string
  value: string
  onCommit: (value: string) => void
  disabled?: boolean
  surface?: 'muted' | 'white'
}) {
  const [open, setOpen] = useState(Boolean(value))
  const [draft, setDraft] = useState(value)

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        className={cn(
          'rounded-xl border border-dashed px-4 mr-2 py-3 text-sm text-primary transition-colors hover:border-primary/40 hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-70',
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
