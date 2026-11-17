import { cn } from '@/lib/utils'

/** Letra de la estantería en un recuadro pequeño (tarjetas del kanban y de Hoy). */
export function ShelfLetter({ code, className }: { code: string; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded border px-1 text-[11px] font-semibold leading-none text-foreground',
        className,
      )}
      title={`Estantería ${code}`}
      aria-label={`Estantería ${code}`}
    >
      {code}
    </span>
  )
}
