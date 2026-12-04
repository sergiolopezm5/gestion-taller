import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Valores sensibles que se muestran una sola vez. Siempre como texto. */
export function SecretBlock({ values, copyLabel = 'Copiar' }: { values: string[]; copyLabel?: string }) {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(values.join('\n'))
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="space-y-3">
      <ul className="grid gap-1 rounded-control border bg-muted/40 p-3 font-mono text-sm sm:grid-cols-2">
        {values.map((value) => (
          <li key={value} className="select-all break-all">
            {value}
          </li>
        ))}
      </ul>
      <Button type="button" variant="outline" size="sm" onClick={copy}>
        {copied ? <Check /> : <Copy />}
        {copied ? 'Copiado' : copyLabel}
      </Button>
    </div>
  )
}
