import { tvArrivalKey } from '@/features/tv/lib/tv-arrivals'
import { TvPlate } from '@/features/tv/components/tv-plate'
import type { ShopDayArrival } from '@/features/workflow/model/shop-day-types'
import { formatClock, formatCountdown, formatDurationShort, isDayOnly } from '@/shared/lib/date-time'

/** Una fila del tablero de llegadas (se usa también para medirlas). */
export function TvArrivalRow({ arrival, now }: { arrival: ShopDayArrival; now: Date }) {
  const dayOnly = isDayOnly(arrival)
  const late = !dayOnly && arrival.isLate && arrival.startAt
  const lateMinutes = late ? Math.round((now.getTime() - new Date(arrival.startAt!).getTime()) / 60_000) : 0
  const jobs = arrival.jobs.length ? arrival.jobs : [{ id: 'title', name: arrival.title, durationMinutes: 0 }]
  return (
    <div className="tv-arrivals__grid tv-arrival" data-late={late ? 'true' : 'false'}>
      <div>
        {dayOnly ? (
          <>
            <span className="tv-arrival__time tv-arrival__time--day-only">Sin hora</span>
            <span className="tv-arrival__when">Durante el día</span>
          </>
        ) : (
          <span className="tv-arrival__time">{arrival.startAt ? formatClock(arrival.startAt) : '—'}</span>
        )}
        {!dayOnly && arrival.startAt ? (
          <span className="tv-arrival__when">
            {late ? `Retraso ${formatDurationShort(lateMinutes)}` : formatCountdown(arrival.startAt, now)}
          </span>
        ) : null}
      </div>
      <div>
        <TvPlate plate={arrival.plate} className="tv-arrival__plate" />
      </div>
      <div className="tv-arrival__vehicle">
        {arrival.vehicleLabel ?? 'Vehículo sin ficha'}
        {arrival.customerName ? <span>{arrival.customerName}</span> : null}
        {arrival.priority === 'URGENT' || arrival.priority === 'HIGH' ? (
          <div className="tv-arrival__priority" data-level={arrival.priority === 'URGENT' ? 'urgent' : 'high'}>
            {arrival.priority === 'URGENT' ? 'URGENTE' : 'PRIORIDAD ALTA'}
          </div>
        ) : null}
      </div>
      <ul className="tv-arrival__jobs">
        {jobs.map((job) => (
          <li key={job.id}>
            <span>{job.name}</span>
            {job.durationMinutes ? <span>{formatDurationShort(job.durationMinutes)}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function TvArrivalsHead() {
  return (
    <div className="tv-arrivals__grid tv-arrivals__head" aria-hidden="true">
      <span>HORA</span>
      <span>MATRÍCULA</span>
      <span>VEHÍCULO</span>
      <span>TRABAJOS</span>
    </div>
  )
}

/** Pantalla "Llegadas": tablero tipo aeropuerto, una fila por cita. */
export function TvArrivalsBoard({
  arrivals,
  total,
  title,
  now,
}: {
  arrivals: ShopDayArrival[]
  total: number
  title: string
  now: Date
}) {
  return (
    <section className="tv-arrivals" aria-label={title}>
      <h2 className="tv-arrivals__title">
        {title}
        <span>
          {total} por llegar
        </span>
      </h2>
      <TvArrivalsHead />
      {arrivals.map((arrival) => (
        <TvArrivalRow key={tvArrivalKey(arrival)} arrival={arrival} now={now} />
      ))}
    </section>
  )
}
