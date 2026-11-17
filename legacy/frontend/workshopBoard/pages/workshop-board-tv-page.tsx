import { useEffect, useMemo, useState } from 'react'
import { Clock3, Maximize, RefreshCw, TriangleAlert, Wrench } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { WorkshopLaborCard } from '@/features/workshopBoard/components/workshop-labor-card'
import { useWorkshopBoard } from '@/features/workshopBoard/hooks/use-workshop-board'
import { mechanicName } from '@/features/workshopBoard/model/display'
import { getErrorMessage } from '@/shared/api/http-client'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'

export function WorkshopBoardTvPage() {
  const [searchParams] = useSearchParams()
  const date = isDateOnly(searchParams.get('date')) ? searchParams.get('date')! : todayDate()
  const boardQuery = useWorkshopBoard(date, { polling: true })
  const [now, setNow] = useState(() => new Date())
  const [page, setPage] = useState(0)
  const queueCount = boardQuery.data?.queues.length ?? 0
  const compact = queueCount >= 7
  const pageSize = compact ? 4 : 3
  const totalPages = useMemo(() => Math.max(1, ...(boardQuery.data?.queues.map((queue) => Math.ceil(queue.labors.length / pageSize)) ?? [1])), [boardQuery.data?.queues, pageSize])
  const visiblePage = page % totalPages

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 1_000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    if (totalPages <= 1) return
    const interval = window.setInterval(() => setPage((current) => (current + 1) % totalPages), 12_000)
    return () => window.clearInterval(interval)
  }, [totalPages])

  if (!boardQuery.data && boardQuery.isLoading) {
    return <main className="grid min-h-dvh place-items-center bg-slate-950 p-8 text-white"><div className="w-full max-w-lg"><LoadingState label="Cargando pantalla de taller" /></div></main>
  }

  if (!boardQuery.data) {
    return <main className="grid min-h-dvh place-items-center bg-slate-950 p-8 text-white"><div className="w-full max-w-lg"><ErrorState message={getErrorMessage(boardQuery.error)} action={<Button onClick={() => void boardQuery.refetch()}>Reintentar</Button>} /></div></main>
  }

  return (
    <main className="flex h-dvh min-h-0 flex-col overflow-hidden bg-slate-950 text-slate-100">
      <header className="flex h-[72px] shrink-0 items-center justify-between border-b border-white/10 px-5">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-blue-600"><Wrench className="h-5 w-5" /></div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">Taller hoy</h1>
            <p className="text-xs text-slate-400">{formatBoardDate(date)} · {boardQuery.data.timeZone}</p>
          </div>
        </div>
        <div className="flex items-center gap-5">
          {boardQuery.error ? (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <TriangleAlert className="h-4 w-4" /> Sin conexión · mostrando últimos datos
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <RefreshCw className={boardQuery.isFetching ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} />
              Actualizado {formatUpdatedAt(boardQuery.dataUpdatedAt, now)}
            </div>
          )}
          {totalPages > 1 ? <span className="rounded-full bg-white/10 px-3 py-1 text-xs">Cola {visiblePage + 1}/{totalPages}</span> : null}
          <div className="flex items-center gap-2 font-mono text-2xl font-bold tabular-nums"><Clock3 className="h-5 w-5 text-blue-400" />{now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</div>
          <Button size="icon" variant="ghost" className="text-slate-300 hover:bg-white/10 hover:text-white" onClick={() => void document.documentElement.requestFullscreen?.()} aria-label="Pantalla completa"><Maximize /></Button>
        </div>
      </header>

      <section
        className="grid min-h-0 flex-1 gap-2.5 p-3"
        style={{ gridTemplateColumns: `repeat(${Math.max(1, queueCount)}, minmax(0, 1fr))` }}
      >
        {boardQuery.data.queues.length ? boardQuery.data.queues.map((queue) => {
          const visible = queue.labors.slice(visiblePage * pageSize, visiblePage * pageSize + pageSize)
          const running = queue.labors.find((labor) => labor.executionStatus === 'IN_PROGRESS')
          const nextLaborId = queue.labors.find((labor) => !labor.isBlocked && labor.executionStatus !== 'IN_PROGRESS')?.id
          return (
            <section key={queue.mechanic.id} className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-slate-900/80">
              <header className="shrink-0 border-b border-white/10 bg-slate-900 px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="truncate text-sm font-bold">{mechanicName(queue.mechanic)}</h2>
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-slate-300">{queue.labors.length}</span>
                </div>
                <p className="mt-0.5 truncate text-[10px] text-slate-400">{running ? `Ahora: ${running.workOrder.plate || running.workOrder.internalNumber}` : queue.labors.length ? 'Siguiente trabajo preparado' : 'Sin trabajos asignados'}</p>
              </header>
              <div className="min-h-0 flex-1 space-y-2 overflow-hidden p-2">
                {visible.length ? visible.map((labor) => (
                  <WorkshopLaborCard key={labor.id} labor={labor} compact={compact} tv isNext={labor.id === nextLaborId} />
                )) : (
                  <div className="grid h-full place-items-center rounded-lg border border-dashed border-white/10 p-3 text-center text-xs text-slate-500">
                    {visiblePage === 0 ? 'Cola terminada' : 'Sin más trabajos en esta página'}
                  </div>
                )}
              </div>
            </section>
          )
        }) : <div className="col-span-full grid place-items-center"><EmptyState title="No hay mecánicos disponibles" subtitle="Configura usuarios operativos para mostrar sus colas." /></div>}
      </section>

      <section className="h-[154px] shrink-0 border-t border-white/10 bg-slate-900 px-4 py-2.5">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Finalizados hoy</h2>
          <span className="text-xs text-slate-500">{boardQuery.data.completedToday.length} operaciones</span>
        </div>
        {boardQuery.data.completedToday.length ? (
          <div className="grid grid-cols-4 gap-2 xl:grid-cols-6">
            {boardQuery.data.completedToday.slice(0, 6).map((labor) => (
              <div key={labor.id} className="min-w-0 rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2">
                <div className="flex items-center justify-between gap-2"><span className="truncate font-mono text-xs font-bold">{labor.workOrder.plate || labor.workOrder.internalNumber}</span><span className="text-[10px] text-emerald-400">Hecho</span></div>
                <p className="mt-1 truncate text-xs text-slate-300">{labor.name}</p>
                <p className="mt-0.5 truncate text-[10px] text-slate-500">{labor.completedAt ? new Date(labor.completedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : ''}</p>
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-slate-500">Todavía no se han finalizado operaciones.</p>}
      </section>
    </main>
  )
}

function isDateOnly(value: string | null): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value))
}

function todayDate() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function formatBoardDate(value: string) {
  return new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${value}T12:00:00`))
}

function formatUpdatedAt(timestamp: number, now: Date) {
  if (!timestamp) return 'ahora'
  const seconds = Math.max(0, Math.floor((now.getTime() - timestamp) / 1_000))
  return seconds < 5 ? 'ahora' : `hace ${seconds} s`
}
