import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { getTvTodayRequest } from '@/features/tv/api/tv-api'
import { TvArrivalRow, TvArrivalsBoard, TvArrivalsHead } from '@/features/tv/components/tv-arrivals-board'
import { TvWorkOrderCard } from '@/features/tv/components/tv-work-order-card'
import { CARD_TARGET, JOB_LINE_REM, MIN_JOB_PART_SECONDS, cardParts, isFlagged, pendingLineCount } from '@/features/tv/lib/tv-card'
import { tvArrivalKey, tvArrivals } from '@/features/tv/lib/tv-arrivals'
import { packGrid, packRows, type GridPlacement } from '@/features/tv/lib/pack-columns'
import { tierForInches, tvRemPx } from '@/features/tv/lib/tv-size'
import type { TvPayload } from '@/features/tv/model/types'
import type { ShopDayArrival, ShopDayVehicle } from '@/features/workflow/model/shop-day-types'
import { ApiError } from '@/shared/api/http-client'
import { resolveApiAssetUrl } from '@/shared/lib/app-branding'
import { formatClock } from '@/shared/lib/date-time'
import '@/features/tv/tv.css'

type Screen =
  | { id: string; kind: 'arrivals'; label: string; seconds: number; arrivals: ShopDayArrival[] }
  | { id: string; kind: 'shop'; label: string; seconds: number; placements: GridPlacement[] }
  | { id: string; kind: 'empty'; label: string; seconds: number; message: string }

function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
  return now
}

function useWakeLock() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null
    const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> } }
    const request = async () => {
      try {
        lock = (await nav.wakeLock?.request('screen')) ?? null
      } catch {
        lock = null
      }
    }
    void request()
    const onVisible = () => document.visibilityState === 'visible' && void request()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      void lock?.release()
    }
  }, [])
}

/**
 * En la TV, 1rem = 1/100 del lado largo de una 16:9 dividido por la densidad
 * del tramo de tamaño: la misma composición en 1080p y en 4K, y más tarjetas
 * (con la misma letra) en una TV de más pulgadas.
 */
function useTvRootScale(density: number) {
  useEffect(() => {
    document.documentElement.classList.add('tv-html')
    return () => document.documentElement.classList.remove('tv-html')
  }, [])
  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--tv-density', String(density))
    return () => {
      document.documentElement.style.removeProperty('--tv-density')
    }
  }, [density])
}

/** Las fuentes deben estar cargadas antes de medir las tarjetas. */
function useFontsReady() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const faces = ['600 2rem "TV Barlow Condensed"', '700 2rem "TV Barlow Condensed"', '400 1rem "TV Barlow"', '500 1rem "TV Barlow"', '600 1rem "TV Barlow"']
    Promise.all(faces.map((face) => document.fonts.load(face)))
      .catch(() => undefined)
      .finally(() => setReady(true))
  }, [])
  return ready
}

function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setSize({ width: el.clientWidth, height: el.clientHeight })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return { ref, size }
}

function Clock() {
  const now = useNow(1000)
  return <span className="tv-header__clock">{formatClock(now)}</span>
}

function TvHeader({ data, vehicles }: { data: TvPayload; vehicles: ShopDayVehicle[] }) {
  const { day, shop } = data
  const date = new Date(`${day.date}T12:00:00`)
  const longDate = date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })
  // Recuento de lo que sale en la TV (sin las OT listas para entregar).
  const counts: Array<{ key: string; value: number; label: string; tone?: string }> = [
    { key: 'onSite', value: vehicles.filter((v) => v.isOnSite).length, label: 'en taller' },
    { key: 'inProgress', value: vehicles.filter((v) => v.status === 'IN_PROGRESS').length, label: 'en curso' },
    {
      key: 'blocked',
      value: vehicles.filter((v) => v.status === 'WAITING_PARTS' || v.status === 'PENDING_APPROVAL').length,
      label: 'en espera',
    },
    { key: 'overdue', value: vehicles.filter((v) => v.isOverdue).length, label: 'con retraso', tone: 'late' },
  ].filter((count) => count.key === 'onSite' || count.value > 0)
  return (
    <header className="tv-header">
      <div className="tv-header__shop">
        {shop.logoUrl ? <img src={resolveApiAssetUrl(shop.logoUrl)} alt="" className="tv-header__logo" /> : null}
        <div className="min-w-0">
          <p className="tv-header__name">{shop.name ?? 'Taller'}</p>
          <p className="tv-header__date">
            {day.isToday ? (
              longDate
            ) : (
              <>
                <strong>Cerrado hoy</strong> · tablero del {longDate}
              </>
            )}
          </p>
        </div>
      </div>
      <div className="tv-header__counts" aria-label="Resumen">
        {counts.map((count) => (
          <span key={count.key} data-tone={count.tone}>
            <b>{count.value}</b>
            {count.label}
          </span>
        ))}
      </div>
      <div className="tv-header__right">
        <Clock />
      </div>
    </header>
  )
}

function RotationBar({ screens, index, cycle }: { screens: Screen[]; index: number; cycle: number }) {
  if (screens.length <= 1) return null
  return (
    <nav className="tv-rotation" aria-label="Pantallas">
      {screens.map((screen, position) => (
        <div
          key={screen.id}
          className="tv-rotation__step"
          data-state={position < index ? 'past' : position === index ? 'current' : 'next'}
        >
          <span>{screen.label}</span>
          <div className="tv-rotation__track">
            <div
              key={position === index ? `${cycle}` : 'idle'}
              className="tv-rotation__fill"
              style={position === index ? { animationDuration: `${screen.seconds}s` } : undefined}
            />
          </div>
        </div>
      ))}
    </nav>
  )
}

/**
 * Qué OT salen en la TV: las que están en el taller o tienen trabajo hoy. Las
 * listas para entregar no: ya no queda trabajo y ocuparían sitio.
 */
const HIDDEN_STATUSES = new Set(['DONE', 'DELIVERED', 'CANCELLED'])
function visibleVehicles(data: TvPayload | undefined) {
  return (data?.day.vehicles ?? []).filter(
    (vehicle) => !HIDDEN_STATUSES.has(vehicle.status) && (vehicle.isOnSite || vehicle.nextSlot),
  )
}

/** En vertical (solo de respaldo): tantas columnas y filas como quepan a buen tamaño. */
function gridFor(width: number, height: number, rem: number, gap: number) {
  const columns = Math.max(1, Math.round((width + gap) / (CARD_TARGET.width * rem + gap)))
  const rows = Math.max(1, Math.round((height + gap) / (CARD_TARGET.height * rem + gap)))
  return { columns, rows }
}

type SlotKind = `${'normal' | 'flagged'}|${1 | 2}`
const SLOT_KINDS: SlotKind[] = ['normal|1', 'flagged|1', 'normal|2', 'flagged|2']

export function TvPage() {
  const { token = '' } = useParams()
  const minuteNow = useNow(30_000)
  const firstVersion = useRef<string | null>(null)
  const fontsReady = useFontsReady()
  const { ref: stageRef, size: stage } = useElementSize<HTMLDivElement>()
  const measureRef = useRef<HTMLDivElement>(null)
  const [heights, setHeights] = useState<Record<string, number> | null>(null)
  const [index, setIndex] = useState(0)
  const [cycle, setCycle] = useState(0)
  // Cuándo empezó a verse la pantalla actual (0: aún no).
  const shownAt = useRef(0)

  const query = useQuery({
    queryKey: ['tv', token],
    queryFn: () => getTvTodayRequest(token),
    refetchInterval: 20_000,
    refetchIntervalInBackground: true,
    retry: (count, error) => !(error instanceof ApiError && error.status === 401) && count < 1000,
    retryDelay: 10_000,
  })
  const data = query.data
  const baseSeconds = Math.max(5, data?.rotationSeconds ?? 15)
  const tier = tierForInches(data?.screen.sizeInches)
  useWakeLock()
  useTvRootScale(tier.density)

  // Recarga sola tras una actualización del servidor.
  useEffect(() => {
    if (!data) return
    if (firstVersion.current && firstVersion.current !== data.serverVersion) window.location.reload()
    firstVersion.current = data.serverVersion
  }, [data])

  const vehicles = useMemo(() => visibleVehicles(data), [data])
  // Las llegadas sin hora van arriba (D-205), antes que las que tienen hora.
  const arrivals = useMemo(() => tvArrivals(data?.day), [data])
  const vehicleById = useMemo(() => new Map(vehicles.map((vehicle) => [vehicle.workOrderId, vehicle])), [vehicles])

  // Rejilla del tramo de tamaño (en vertical, la que quepa) y medidas en px.
  const rem = tvRemPx(window.innerWidth, window.innerHeight, tier.density)
  const gap = 1.1 * rem
  const landscape = window.innerWidth >= window.innerHeight
  const grid = landscape ? { columns: tier.columns, rows: tier.rows } : gridFor(stage.width, stage.height, rem, gap)
  const cell = {
    width: (stage.width - gap * (grid.columns - 1)) / grid.columns,
    height: (stage.height - gap * (grid.rows - 1)) / grid.rows,
  }

  // En la capa invisible se miden las filas de llegadas (alto variable) y la
  // zona de trabajos de una tarjeta de muestra: normal o con franja de urgencia,
  // de una fila o de dos. El observador avisa también si cambian de tamaño
  // (p. ej. al cargar las fuentes).
  useEffect(() => {
    const layer = measureRef.current
    if (!layer || !fontsReady || !stage.width) return
    const nodes = [...layer.querySelectorAll<HTMLElement>('[data-measure]')]
    const observer = new ResizeObserver(() => {
      const next: Record<string, number> = {}
      for (const node of nodes) {
        const style = getComputedStyle(node)
        next[node.dataset.measure!] =
          node.dataset.inner === 'true'
            ? node.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
            : node.getBoundingClientRect().height
      }
      setHeights(next)
    })
    nodes.forEach((node) => observer.observe(node))
    return () => observer.disconnect()
  }, [data, fontsReady, stage.width, stage.height, tier.density, grid.columns, grid.rows])

  // Líneas de trabajo que caben en cada tipo de tarjeta.
  const slots = useMemo(() => {
    const out = {} as Record<SlotKind, number>
    for (const kind of SLOT_KINDS) out[kind] = Math.max(1, Math.floor(((heights?.[`slots|${kind}`] ?? 0) + 1) / (JOB_LINE_REM * rem)))
    return out
  }, [heights, rem])
  const slotsFor = useCallback(
    (vehicle: ShopDayVehicle, span: 1 | 2) => slots[`${isFlagged(vehicle) ? 'flagged' : 'normal'}|${span}`],
    [slots],
  )

  const screens = useMemo<Screen[]>(() => {
    if (!data || !stage.height || ((arrivals.length > 0 || vehicles.length > 0) && !heights)) return []
    const pageHeight = stage.height
    const out: Screen[] = []
    const clampSeconds = (raw: number) => Math.round(Math.min(2 * baseSeconds, Math.max(baseSeconds, raw)))

    // Llegadas.
    if (arrivals.length) {
      const measured = heights ?? {}
      const available = pageHeight - (measured['arrivals-title'] ?? 0) - (measured['arrivals-head'] ?? 0)
      const pages = packRows(
        arrivals.map((arrival) => ({ key: tvArrivalKey(arrival), height: measured[`arrival|${tvArrivalKey(arrival)}`] ?? 0 })),
        available,
      )
      const byId = new Map(arrivals.map((arrival) => [tvArrivalKey(arrival), arrival]))
      pages.forEach((keys, page) => {
        const list = keys.map((key) => byId.get(key)!).filter(Boolean)
        const jobLines = list.reduce((sum, arrival) => sum + Math.max(1, arrival.jobs.length), 0)
        out.push({
          id: `arrivals-${page}`,
          kind: 'arrivals',
          label: pages.length > 1 ? `Llegadas ${page + 1}/${pages.length}` : 'Llegadas',
          seconds: clampSeconds(list.length * 2.5 + jobLines * 0.6),
          arrivals: list,
        })
      })
    }

    // Taller: tarjetas iguales por orden de urgencia; la de una OT con más
    // trabajos de los que caben ocupa dos filas (y, si aún no caben, va por partes).
    const items = vehicles.map((vehicle) => ({
      key: vehicle.workOrderId,
      span: (pendingLineCount(vehicle) > slotsFor(vehicle, 1) ? 2 : 1) as 1 | 2,
    }))
    const pages = packGrid(items, { columns: grid.columns, rows: grid.rows })
    pages.forEach((placements, page) => {
      let lines = 0
      let parts = 1
      for (const placement of placements) {
        const vehicle = vehicleById.get(placement.key)!
        lines += pendingLineCount(vehicle)
        parts = Math.max(parts, cardParts(vehicle, slotsFor(vehicle, placement.span)).length)
      }
      out.push({
        id: `shop-${page}`,
        kind: 'shop',
        label: pages.length > 1 ? `Taller ${page + 1}/${pages.length}` : 'Taller',
        // Si una lista no cabe y va por partes, la pantalla dura lo bastante para verlas todas.
        seconds: Math.max(clampSeconds(placements.length * 2.5 + lines * 0.6), parts > 1 ? parts * MIN_JOB_PART_SECONDS : 0),
        placements,
      })
    })

    if (out.length === 0) {
      out.push({ id: 'empty', kind: 'empty', label: 'Taller', seconds: baseSeconds, message: 'Sin vehículos en el taller' })
    }
    return out
  }, [data, heights, stage.height, arrivals, vehicles, vehicleById, grid.columns, grid.rows, baseSeconds, slotsFor])

  const position = screens.length ? index % screens.length : 0
  const current = screens.length ? screens[position] : null

  // Rotación: cada pantalla dura lo suyo; los datos nuevos no reinician la cuenta.
  useEffect(() => {
    if (screens.length <= 1 || !current) return
    if (!shownAt.current) shownAt.current = Date.now()
    const remaining = current.seconds * 1000 - (Date.now() - shownAt.current)
    const id = window.setTimeout(() => {
      shownAt.current = Date.now()
      setIndex((value) => ((value % screens.length) + 1) % screens.length)
      setCycle((value) => value + 1)
    }, Math.max(0, remaining))
    return () => window.clearTimeout(id)
  }, [current, screens.length])

  const offline = Boolean(query.error) && Boolean(data)
  const unauthorized = query.error instanceof ApiError && query.error.status === 401
  const theme = data?.screen.theme === 'LIGHT' ? 'light' : 'dark'

  return (
    <div className="tv" data-theme={theme}>
      {data ? <TvHeader data={data} vehicles={vehicles} /> : null}
      {offline ? (
        <p className="tv-alert">Sin conexión · datos de las {formatClock(new Date(query.dataUpdatedAt))}</p>
      ) : null}

      <main ref={stageRef} className="tv-stage">
        {unauthorized ? (
          <p className="tv-message">Pantalla no autorizada. Genera un enlace nuevo en Ajustes → Pantallas TV.</p>
        ) : !data ? (
          <p className="tv-message">{query.isLoading ? 'Cargando…' : 'No se puede conectar con el taller. Reintentando…'}</p>
        ) : current?.kind === 'arrivals' ? (
          <div key={current.id} className="tv-page">
            <TvArrivalsBoard
              arrivals={current.arrivals}
              total={arrivals.length}
              title={data.day.isToday ? 'Llegadas de hoy' : 'Llegadas'}
              now={minuteNow}
            />
          </div>
        ) : current?.kind === 'shop' ? (
          <div
            key={current.id}
            className="tv-page tv-grid"
            style={{
              gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))`,
            }}
          >
            {current.placements.map((placement) => {
              const vehicle = vehicleById.get(placement.key)
              if (!vehicle) return null
              return (
                <div
                  key={placement.key}
                  className="tv-grid__cell"
                  style={{ gridColumn: placement.column + 1, gridRow: `${placement.row + 1} / span ${placement.span}` }}
                >
                  <TvWorkOrderCard
                    vehicle={vehicle}
                    now={minuteNow}
                    screenMs={current.seconds * 1000}
                    slots={slotsFor(vehicle, placement.span)}
                  />
                </div>
              )
            })}
          </div>
        ) : current?.kind === 'empty' ? (
          <p className="tv-empty">{current.message}</p>
        ) : null}

        {/* Capa invisible: filas de llegadas a su ancho real y tarjetas de muestra al tamaño de la rejilla. */}
        {data && stage.width && (arrivals.length || vehicles.length) ? (
          <div ref={measureRef} className="tv-measure" aria-hidden="true">
            {vehicles.length ? (
              <div style={{ display: 'flex', alignItems: 'flex-start', gap }}>
                {SLOT_KINDS.filter((kind) => grid.rows >= 2 || kind.endsWith('|1')).map((kind) => (
                  <div
                    key={kind}
                    className="tv-grid__cell"
                    style={{ width: cell.width, height: kind.endsWith('|2') ? cell.height * 2 + gap : cell.height }}
                  >
                    <TvWorkOrderCard
                      vehicle={{ ...vehicles[0], priority: kind.startsWith('flagged') ? 'URGENT' : 'NORMAL' }}
                      now={minuteNow}
                      screenMs={60_000}
                      slots={1}
                      measure={`slots|${kind}`}
                    />
                  </div>
                ))}
              </div>
            ) : null}
            <div style={{ width: stage.width }}>
              <div data-measure="arrivals-title">
                <h2 className="tv-arrivals__title">
                  Llegadas<span>0 por llegar</span>
                </h2>
              </div>
              <div data-measure="arrivals-head">
                <TvArrivalsHead />
              </div>
              {arrivals.map((arrival) => (
                <div key={tvArrivalKey(arrival)} data-measure={`arrival|${tvArrivalKey(arrival)}`}>
                  <TvArrivalRow arrival={arrival} now={minuteNow} />
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </main>

      {data ? <RotationBar screens={screens} index={position} cycle={cycle} /> : null}
    </div>
  )
}
