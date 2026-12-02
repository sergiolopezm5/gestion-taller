import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { VOICE_PRIVACY_TEXT, markPrivacySeen, readPrivacySeen } from '@/features/assistant/lib/privacy'

/** "Cómo se usa tu voz": solo la primera vez (o mientras el texto está abierto). */
export function PrivacyLink() {
  const [seen] = useState(readPrivacySeen)
  const [open, setOpen] = useState(false)
  if (seen && !open) return null

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="link"
        className="h-auto p-0 text-sm"
        onClick={() => {
          setOpen((prev) => !prev)
          markPrivacySeen()
        }}
      >
        Cómo se usa tu voz
      </Button>
      {open ? <p className="rounded-control border bg-muted/40 p-3 text-sm text-muted-foreground">{VOICE_PRIVACY_TEXT}</p> : null}
    </div>
  )
}
