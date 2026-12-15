import type { ReactNode } from 'react'
import { Droplet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { canConsultFluids } from '@/features/auth/lib/permissions'
import { useAuth } from '@/features/auth/model/auth-store'
import { FluidsResult } from '@/features/vehicleFluids/components/fluids-result'
import { FluidsSourceLinks } from '@/features/vehicleFluids/components/fluids-source-links'
import { VehicleFluidsProvider } from '@/features/vehicleFluids/components/vehicle-fluids-provider'
import { minutesUntil, type FluidsFlowState } from '@/features/vehicleFluids/hooks/fluids-flow-reducer'
import {
  useVehicleFluidsContext,
  type VehicleFluidsContextValue,
} from '@/features/vehicleFluids/hooks/vehicle-fluids-context'
import { getErrorMessage } from '@/shared/api/http-client'
import { ErrorState, LoadingState } from '@/shared/ui/states'

function FlowNotice({ state }: { state: FluidsFlowState }) {
  switch (state.step) {
    case 'looking':
    case 'selecting':
      return <LoadingState label={state.step === 'looking' ? 'Consultando fluidos…' : 'Cargando capacidades…'} />
    case 'unavailable':
      return (
        <div className="space-y-1 rounded-control border border-warning/30 bg-warning/10 p-3" role="status" data-testid="fluids-unavailable">
          <p className="text-sm text-foreground">
            No hemos podido obtener los fluidos de esta matrícula. Puedes consultarlos a mano en el buscador oficial.
          </p>
          {state.tried.length > 0 ? <FluidsSourceLinks sources={state.tried} /> : null}
        </div>
      )
    case 'iada-unavailable':
      return (
        <div className="space-y-1 rounded-control border border-warning/30 bg-warning/10 p-3" role="status" data-testid="fluids-iada-unavailable">
          <p className="text-sm text-foreground">IADA no está disponible ahora. Puedes buscar el vehículo a mano en su web.</p>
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
          La selección ha caducado. Pulsa de nuevo en «Consultar fluidos».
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

  return wrap(
    <div className="min-w-0 space-y-3" data-testid="vehicle-fluids-card">
      {profiles.length > 0 ? (
        <FluidsResult
          profiles={profiles}
          providers={query.data?.providers}
          canConsult={canConsult && state.step !== 'rate-limited'}
          busy={busy}
          onConsult={(source) => flow.start(source)}
          onPickIada={flow.openIada}
        />
      ) : (
        <div className="space-y-2" data-testid="fluids-empty">
          <p className="text-sm text-muted-foreground">
            Aún no se han consultado los fluidos de esta matrícula. Se pide solo la matrícula a Castrol, TotalEnergies e IADA.
          </p>
          {state.step !== 'rate-limited' ? (
            <Button type="button" variant="outline" disabled={busy} onClick={() => flow.start()} data-testid="fluids-consult">
              <Droplet aria-hidden="true" />
              Consultar fluidos
            </Button>
          ) : null}
        </div>
      )}
      <FlowNotice state={state} />
    </div>,
  )
}
