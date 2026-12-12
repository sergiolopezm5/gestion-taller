import { useState, type ReactNode } from 'react'
import { useDroppable } from '@dnd-kit/core'
import { CalendarX2, ChevronDown, ChevronRight } from 'lucide-react'
import { OrganizerCard, type OrganizerCardHandlers } from '@/features/workflow/components/today/organizer-card'
import { useOrganizer } from '@/features/workflow/hooks/use-shop-day'
import type { OrganizerCard as OrganizerCardData } from '@/features/workflow/model/organizer-types'
import { useMediaQuery } from '@/shared/hooks/use-media-query'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'
import { cn } from '@/lib/utils'
import { getErrorMessage } from '@/shared/api/http-client'

/** Id de la zona donde soltar un bloque de la línea de tiempo para dejarlo sin fecha. */
export const ORGANIZER_DROP_ID = 'organizer'

function CardList({ cards, handlers }: { cards: OrganizerCardData[]; handlers: OrganizerCardHandlers }) {
  return (
    <div className="space-y-2.5">
      {cards.map((card) => (
        <OrganizerCard key={card.key} card={card} handlers={handlers} />
      ))}
    </div>
  )
}

/** "En el taller": lo que hay que organizar arriba, los bloqueados y lo ya planificado (plegado) abajo. */
function OnSiteList({ cards, handlers }: { cards: OrganizerCardData[]; handlers: OrganizerCardHandlers }) {
  const [showPlanned, setShowPlanned] = useState(false)
  const pending = cards.filter((card) => !card.allPlanned && !card.blockedStatus)
  const blocked = cards.filter((card) => card.blockedStatus)
  const planned = cards.filter((card) => card.allPlanned && !card.blockedStatus)
  if (cards.length === 0) return <EmptyState title="No hay coches en el taller" subtitle="Cuando llegue uno, aparecerá aquí." />
  return (
    <div className="space-y-3">
      {pending.length > 0 ? (
        <CardList cards={pending} handlers={handlers} />
      ) : (
        <p className="rounded-control border border-dashed px-3 py-2 text-xs text-muted-foreground">
          Todo lo del taller está planificado.
        </p>
      )}
      {blocked.length > 0 ? (
        <section className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">En espera ({blocked.length})</h4>
          <CardList cards={blocked} handlers={handlers} />
        </section>
      ) : null}
      {planned.length > 0 ? (
        <section className="space-y-2">
          <button
            type="button"
            className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground"
            aria-expanded={showPlanned}
            onClick={() => setShowPlanned((value) => !value)}
          >
            {showPlanned ? <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />}
            Todo planificado ({planned.length})
          </button>
          {showPlanned ? <CardList cards={planned} handlers={handlers} /> : null}
        </section>
      ) : null}
    </div>
  )
}

function UndatedList({ cards, handlers }: { cards: OrganizerCardData[]; handlers: OrganizerCardHandlers }) {
  if (cards.length === 0) return <EmptyState title="Nada sin fecha" subtitle="Las citas y órdenes por planificar saldrán aquí." />
  return <CardList cards={cards} handlers={handlers} />
}

function ColumnHeader({ title, count, hint }: { title: string; count: number; hint: string }) {
  return (
    <div className="shrink-0 border-b px-3 py-2">
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        {title}
        <span className="rounded-full bg-muted px-1.5 text-xs font-medium text-muted-foreground">{count}</span>
      </p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  )
}

/**
 * Columnas de Plan: "En el taller" (los coches que están dentro, con el estado
 * de cada trabajo) y "Sin fecha" (citas y OT de coches que no están dentro).
 * En pantallas anchas, una al lado de otra; en estrechas, con pestañas.
 * Soltar aquí un bloque de la línea de tiempo lo deja sin fecha.
 */
export function OrganizerColumns({ handlers, className }: { handlers: OrganizerCardHandlers; className?: string }) {
  const wide = useMediaQuery('(min-width: 1280px)')
  const [tab, setTab] = useState<'onSite' | 'undated'>('onSite')
  const query = useOrganizer(handlers.canPlan)
  const { setNodeRef, isOver, active } = useDroppable({ id: ORGANIZER_DROP_ID })
  const draggingBlock = Boolean(active?.data.current?.slot)
  const onSite = query.data?.onSite ?? []
  const undated = query.data?.undated ?? []
  const toOrganize = onSite.filter((card) => !card.allPlanned && !card.blockedStatus).length

  const scroll = (content: ReactNode) => <div className="min-h-0 flex-1 overflow-y-auto p-3">{content}</div>
  const body = (which: 'onSite' | 'undated') =>
    query.isLoading ? (
      <LoadingState label="Cargando…" />
    ) : query.error ? (
      <ErrorState message={getErrorMessage(query.error)} />
    ) : which === 'onSite' ? (
      <OnSiteList cards={onSite} handlers={handlers} />
    ) : (
      <UndatedList cards={undated} handlers={handlers} />
    )
  const hint = 'Arrástralo a la línea de tiempo o púlsalo.'

  return (
    <aside
      ref={setNodeRef}
      className={cn(
        'relative flex min-h-0 shrink-0 border-l bg-background transition-colors',
        wide ? 'w-[36rem]' : 'w-80 flex-col',
        draggingBlock && isOver && 'bg-primary/5',
        className,
      )}
      aria-label="Por organizar"
    >
      {wide ? (
        <>
          <section className="flex min-h-0 w-1/2 flex-col">
            <ColumnHeader title="En el taller" count={toOrganize} hint={hint} />
            {scroll(body('onSite'))}
          </section>
          <section className="flex min-h-0 w-1/2 flex-col border-l">
            <ColumnHeader title="Sin fecha" count={undated.length} hint="Citas y órdenes de coches que no están dentro." />
            {scroll(body('undated'))}
          </section>
        </>
      ) : (
        <>
          <div className="grid shrink-0 grid-cols-2 gap-1 border-b p-1.5" role="tablist" aria-label="Por organizar">
            {(
              [
                ['onSite', 'En el taller', toOrganize],
                ['undated', 'Sin fecha', undated.length],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                className={cn(
                  'flex items-center justify-center gap-1.5 rounded-control px-2 py-1.5 text-sm font-medium',
                  tab === key ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
                onClick={() => setTab(key)}
              >
                {label}
                <span className="rounded-full bg-background px-1.5 text-xs">{count}</span>
              </button>
            ))}
          </div>
          <p className="shrink-0 border-b px-3 py-1.5 text-xs text-muted-foreground">{hint}</p>
          {scroll(body(tab))}
        </>
      )}
      {draggingBlock ? (
        <div
          className={cn(
            'pointer-events-none absolute inset-2 flex flex-col items-center justify-center gap-1 rounded-control border-2 border-dashed text-sm font-medium',
            isOver ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-background/80 text-muted-foreground',
          )}
        >
          <CalendarX2 className="h-5 w-5" aria-hidden="true" />
          Suelta aquí para dejarlo sin fecha
        </div>
      ) : null}
    </aside>
  )
}
