import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { canConsultFluids } from '@/features/auth/lib/permissions'
import { useAuth } from '@/features/auth/model/auth-store'
import { FluidsProviderButtons } from '@/features/vehicleFluids/components/fluids-provider-buttons'
import { FluidsResult } from '@/features/vehicleFluids/components/fluids-result'
import { FluidsSourceLinks } from '@/features/vehicleFluids/components/fluids-source-links'
import { FluidsWebLinks } from '@/features/vehicleFluids/components/fluids-web-links'
import { VehicleFluidsProvider } from '@/features/vehicleFluids/components/vehicle-fluids-provider'
import { minutesUntil, type FluidsFlowState } from '@/features/vehicleFluids/hooks/fluids-flow-reducer'
import {
  useVehicleFluidsContext,
  type VehicleFluidsContextValue,
} from '@/features/vehicleFluids/hooks/vehicle-fluids-context'
import { configuredSources, consultedBySource, providerPrivacyNote } from '@/features/vehicleFluids/lib/providers'
import { FLUID_SOURCE_LABELS, type FluidProfileSource } from '@/features/vehicleFluids/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { ErrorState, LoadingState } from '@/shared/ui/states'

const NOTICE_CLASS = 'space-y-1 rounded-control border border-warning/30 bg-warning/10 p-3'

/** Fuentes que acaban de fallar: se nombran en el aviso y no se ofrecen otra vez mientras dura. */
function failedSources(state: FluidsFlowState): FluidProfileSource[] {
  if (state.step === 'unavailable') return state.tried
  if (state.step === 'iada-unavailable') return ['IADA']
  return []
}

function unavailableText(state: Extract<FluidsFlowState, { step: 'unavailable' }>) {
  if (state.tried.length === 0) return 'No hemos podido obtener los fluidos de esta matrícula.'
  const names = state.tried.map((source) => FLUID_SOURCE_LABELS[source]).join(' y ')
  const plural = state.tried.length > 1
  return state.reason === 'not-found'
    ? `${names} no ${plural ? 'tienen' : 'tiene'} datos de esta matrícula.`
    : `${names} no ${plural ? 'están disponibles' : 'está disponible'} ahora.`
}

function FlowNotice({ state }: { state: FluidsFlowState }) {
  switch (state.step) {
    case 'looking':
    case 'selecting':
      return <LoadingState label={state.step === 'looking' ? 'Consultando fluidos…' : 'Cargando capacidades…'} />
    case 'unavailable':
      return (
        <div className={NOTICE_CLASS} role="status" data-testid="fluids-unavailable">
          <p className="text-sm text-foreground">
            {unavailableText(state)} Prueba con otro proveedor o consúltalo a mano en el buscador oficial.
          </p>
          {state.tried.length > 0 ? <FluidsSourceLinks sources={state.tried} /> : null}
        </div>
      )
    case 'iada-unavailable':
      return (
        <div className={NOTICE_CLASS} role="status" data-testid="fluids-iada-unavailable">
          <p className="text-sm text-foreground">
            IADA no está disponible ahora. Prueba con otro proveedor o busca el vehículo a mano en su web.
          </p>
          <FluidsSourceLinks sources={['IADA']} />
        </div>
      )
    case 'rate-limited':
      return (
        <p className="rounded-control border border-warning/30 bg-warning/10 p-3 text-sm text-foreground" role="status" data-testid="fluids-rate-limited">
          Se ha alcanzado el límite de consultas del taller. Inténtalo en {minutesUntil(state.retryAt)} min.
        </p>
      )
    case 'stale':
      return (
        <p className="rounded-control border border-warning/30 bg-warning/10 p-3 text-sm text-foreground" role="status" data-testid="fluids-stale">
          La selección ha caducado. Vuelve a elegir el proveedor.
        </p>
      )
    case 'error':
      return <ErrorState message={state.message} />
    default:
      return null
  }
}

type Frame = (body: ReactNode) => ReactNode

/**
 * Cuerpo de «Fluidos y capacidades» para una matrícula: perfiles guardados y el flujo de consulta
 * (solo al pulsar). Sin matrícula válida, o sin perfiles y con la función apagada, no pinta nada.
 * Dentro de un `VehicleFluidsProvider` usa su estado (y su matrícula); si no, crea uno con `plate`.
 */
export function VehicleFluidsCard({
  plate,
  frame,
}: {
  plate?: string | null
  /** Marco opcional (p. ej. el `Panel` de la ficha): solo se aplica si la tarjeta pinta algo. */
  frame?: Frame
}) {
  const context = useVehicleFluidsContext()
  if (context) return <CardBody context={context} frame={frame} />
  return (
    <VehicleFluidsProvider plate={plate}>
      <ProvidedCardBody frame={frame} />
    </VehicleFluidsProvider>
  )
}

function ProvidedCardBody({ frame }: { frame?: Frame }) {
  const context = useVehicleFluidsContext()
  return context ? <CardBody context={context} frame={frame} /> : null
}

function CardBody({ context, frame }: { context: VehicleFluidsContextValue; frame?: Frame }) {
  const { plate, query, flow } = context
  const { user } = useAuth()

  if (!plate) return null
  const wrap = (body: ReactNode) => (frame ? frame(body) : body)
  if (query.isLoading) return wrap(<LoadingState label="Cargando fluidos…" />)
  if (query.isError) {
    return wrap(
      <ErrorState
        message={`No se pudieron cargar los fluidos. ${getErrorMessage(query.error)}`}
        action={
          <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>
            Reintentar
          </Button>
        }
      />,
    )
  }
  const profiles = query.data?.profiles ?? []
  const enabled = Boolean(query.data?.enabled)
  const canConsult = enabled && canConsultFluids(user?.role)
  if (profiles.length === 0 && !canConsult) return null

  const { state } = flow
  const busy = state.step === 'looking' || state.step === 'selecting' || state.step === 'rate-limited'
  const consulted = consultedBySource(profiles).map(([source]) => source)
  const offered = canConsult ? configuredSources(query.data?.providers) : []

  return wrap(
    <div className="min-w-0 space-y-3" data-testid="vehicle-fluids-card">
      {profiles.length > 0 ? (
        <FluidsResult profiles={profiles} plate={plate} />
      ) : (
        <p className="text-sm text-muted-foreground" data-testid="fluids-empty">
          Aún no se han consultado los fluidos de esta matrícula.
          {offered.length > 0 ? ` Elige dónde consultarlos. ${providerPrivacyNote(offered)}` : null}
        </p>
      )}
      <FlowNotice state={state} />
      {canConsult && state.step !== 'rate-limited' ? (
        <FluidsProviderButtons
          providers={query.data?.providers}
          consulted={consulted}
          exclude={failedSources(state)}
          busy={busy}
          onConsult={flow.start}
          onPickIada={flow.openIada}
        />
      ) : null}
      {/* No gastan cupo: también con el límite alcanzado o sin fuentes de datos (D-478). */}
      {canConsult ? <FluidsWebLinks plate={plate} /> : null}
    </div>,
  )
}
