import { cn } from '@/lib/utils'

/** Desde qué fracción del límite se avisa (color y lectura por lector de pantalla). */
const NEAR_LIMIT = 0.9

/**
 * Contador «N/máx» para campos de texto con límite (D-358). Cerca del tope se pinta en tono de
 * aviso y se anuncia (`aria-live="polite"`); lejos del tope no se anuncia para no hacer ruido.
 * El campo lleva su `maxLength` y enlaza este contador con `aria-describedby`.
 */
export function CharCount({ id, value, max, className }: { id?: string; value: string; max: number; className?: string }) {
  const length = value.length
  const near = length >= Math.floor(max * NEAR_LIMIT)
  return (
    <span
      id={id}
      className={cn('shrink-0 text-xs tabular-nums', near ? 'font-medium text-warning' : 'text-muted-foreground', className)}
      aria-live={near ? 'polite' : undefined}
    >
      <span className="sr-only">Caracteres: </span>
      {length}/{max}
    </span>
  )
}
