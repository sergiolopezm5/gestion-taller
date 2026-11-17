import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { AlertTriangle, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { getMaintenanceSummaryRequest, purgeDataRequest } from '@/features/maintenance/api/maintenance-api'
import { DANGER_CONFIRMATION_WORD, type MaintenanceSummary } from '@/features/maintenance/model/types'
import { getErrorMessage } from '@/shared/api/http-client'
import { queryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { useAppAlert } from '@/shared/ui/use-app-alert'
import { cn } from '@/lib/utils'

type Category = 'appointments' | 'workOrders' | 'documents'

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`
}

function documentsCount(summary: MaintenanceSummary) {
  return Object.values(summary.documents).reduce((sum, value) => sum + value, 0)
}

/**
 * Limpieza de datos (solo superadministrador): borra de una vez citas, órdenes
 * y documentos de compra para empezar de cero, sin tocar clientes ni vehículos.
 */
export function SettingsCleanupPage() {
  const { alert } = useAppAlert()
  const [selected, setSelected] = useState<Record<Category, boolean>>({
    appointments: false,
    workOrders: false,
    documents: false,
  })
  const [revertStock, setRevertStock] = useState(true)
  const [resetNumbering, setResetNumbering] = useState(false)
  const [typed, setTyped] = useState('')

  const anySelected = selected.appointments || selected.workOrders || selected.documents
  const affectsStock = selected.workOrders || selected.documents
  const confirmed = typed.trim().toUpperCase() === DANGER_CONFIRMATION_WORD

  const summaryQuery = useQuery({
    queryKey: queryKeys.maintenanceSummary,
    queryFn: getMaintenanceSummaryRequest,
    staleTime: 0,
  })

  const purge = useMutation({
    mutationFn: () =>
      purgeDataRequest({
        ...selected,
        revertStock: affectsStock && revertStock,
        resetNumbering,
        confirmation: typed,
      }),
    onSuccess: async (result) => {
      setSelected({ appointments: false, workOrders: false, documents: false })
      setTyped('')
      // Cambia casi todo: se refresca toda la aplicación.
      await queryClient.invalidateQueries()
      await alert({
        tone: 'success',
        title: 'Limpieza hecha',
        description: [
          selected.appointments ? plural(result.appointments, 'cita borrada', 'citas borradas') : null,
          selected.workOrders ? plural(result.workOrders, 'orden borrada', 'órdenes borradas') : null,
          selected.documents ? plural(result.documents, 'documento de compra borrado', 'documentos de compra borrados') : null,
          result.stockMovementsReverted > 0
            ? `${plural(result.stockMovementsReverted, 'movimiento', 'movimientos')} de stock deshechos`
            : null,
        ]
          .filter(Boolean)
          .join(' · '),
      })
    },
  })

  const summary = summaryQuery.data
  const toggle = (category: Category) => setSelected((current) => ({ ...current, [category]: !current[category] }))

  return (
    <div className="space-y-4">
      <header className="space-y-1 rounded-2xl border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-semibold">Limpieza de datos</h2>
        <p className="text-sm text-muted-foreground">
          Borra de una vez citas, órdenes y documentos de compra para empezar de cero. Clientes, vehículos, materiales,
          proveedores, usuarios y configuración se conservan.
        </p>
      </header>

      <div className="rounded-2xl border bg-card p-5 shadow-sm">
        {summaryQuery.isLoading ? <LoadingState label="Contando datos..." /> : null}
        {summaryQuery.error ? <ErrorState message={summaryQuery.error.message} /> : null}

        {summary ? (
          <form
            className="space-y-6"
            onSubmit={(event) => {
              event.preventDefault()
              if (anySelected && confirmed && !purge.isPending) purge.mutate()
            }}
          >
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-medium">Qué borrar</legend>
              <CategoryOption
                checked={selected.appointments}
                onToggle={() => toggle('appointments')}
                title="Citas"
                count={plural(summary.appointments, 'cita', 'citas')}
                text="Todas, también las anuladas y las ya recibidas, con sus visitas en la agenda."
              />
              <CategoryOption
                checked={selected.workOrders}
                onToggle={() => toggle('workOrders')}
                title="Órdenes de trabajo"
                count={`${plural(summary.workOrders, 'orden', 'órdenes')}${
                  summary.invoicedWorkOrders > 0 ? `, ${summary.invoicedWorkOrders} facturada${summary.invoicedWorkOrders === 1 ? '' : 's'}` : ''
                }`}
                text="Todas, también las facturadas, con sus servicios, tiempos, materiales, inspecciones y visitas."
              />
              <CategoryOption
                checked={selected.documents}
                onToggle={() => toggle('documents')}
                title="Documentos de compra"
                count={plural(documentsCount(summary), 'documento', 'documentos')}
                text={[
                  plural(summary.documents.purchaseRequests, 'solicitud', 'solicitudes'),
                  plural(summary.documents.purchaseOrders, 'pedido', 'pedidos'),
                  plural(summary.documents.goodsReceipts, 'albarán', 'albaranes'),
                  plural(summary.documents.supplierInvoices, 'factura de proveedor', 'facturas de proveedor'),
                  plural(summary.documents.supplierReturns, 'devolución', 'devoluciones'),
                  plural(summary.documents.supplierRectificationInvoices, 'rectificativa', 'rectificativas'),
                ].join(' · ')}
              />
              {selected.workOrders !== selected.documents && (selected.workOrders || selected.documents) ? (
                <p className="text-xs text-muted-foreground">
                  {selected.workOrders
                    ? 'Los documentos de compra se conservan, pero dejan de estar vinculados a ninguna orden.'
                    : 'Las órdenes se conservan, pero dejan de tener documentos de compra vinculados.'}
                </p>
              ) : null}
            </fieldset>

            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-medium">Opciones</legend>
              <label className={cn('flex items-start justify-between gap-4 rounded-control border p-3', !affectsStock && 'opacity-60')}>
                <span>
                  <span className="block text-sm font-medium">Devolver el inventario a como estaba</span>
                  <span className="block text-xs text-muted-foreground">
                    Se deshacen las entradas y salidas de stock que hicieron las órdenes y documentos que borras, y se
                    borran esos movimientos. Los ajustes y saldos iniciales se mantienen. Si lo desactivas, las
                    existencias actuales no cambian.
                  </span>
                </span>
                <Switch checked={affectsStock && revertStock} disabled={!affectsStock} onCheckedChange={setRevertStock} />
              </label>
              <label className="flex items-start justify-between gap-4 rounded-control border p-3">
                <span>
                  <span className="block text-sm font-medium">Volver a empezar la numeración</span>
                  <span className="block text-xs text-muted-foreground">
                    Las próximas órdenes, facturas y documentos de compra vuelven a empezar por el 1. Solo afecta a lo que
                    borras.
                  </span>
                </span>
                <Switch checked={resetNumbering} onCheckedChange={setResetNumbering} />
              </label>
            </fieldset>

            <p className="text-sm text-muted-foreground">
              Se conservan {plural(summary.kept.customers, 'cliente', 'clientes')} y{' '}
              {plural(summary.kept.vehicles, 'vehículo', 'vehículos')}.
            </p>

            <div className="space-y-3 rounded-control border border-destructive/40 bg-destructive/5 p-4">
              <p className="flex gap-2 text-sm">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
                <span>
                  El borrado es definitivo y no se puede deshacer. Haz una copia de seguridad de la base de datos antes si
                  puedes necesitar estos datos.
                </span>
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="cleanup-confirmation">Escribe {DANGER_CONFIRMATION_WORD} para confirmar</Label>
                <Input
                  id="cleanup-confirmation"
                  value={typed}
                  placeholder={DANGER_CONFIRMATION_WORD}
                  autoComplete="off"
                  className="max-w-xs bg-background"
                  onChange={(event) => setTyped(event.target.value)}
                />
              </div>
              {purge.error ? (
                <p className="text-sm text-destructive" role="alert">
                  {getErrorMessage(purge.error)}
                </p>
              ) : null}
              <Button type="submit" variant="destructive" disabled={!anySelected || !confirmed || purge.isPending}>
                {purge.isPending ? 'Borrando…' : 'Borrar definitivamente'}
              </Button>
            </div>
          </form>
        ) : null}
      </div>
    </div>
  )
}

function CategoryOption({
  checked,
  onToggle,
  title,
  count,
  text,
}: {
  checked: boolean
  onToggle: () => void
  title: string
  count: string
  text: string
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={onToggle}
      className={cn(
        'flex w-full items-start gap-3 rounded-control border bg-background p-3 text-left transition-colors',
        checked ? 'border-destructive ring-1 ring-destructive/40' : 'hover:bg-muted',
      )}
    >
      <span
        className={cn(
          'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border',
          checked ? 'border-destructive bg-destructive text-destructive-foreground' : 'border-muted-foreground/50',
        )}
        aria-hidden
      >
        {checked ? <Check className="h-3 w-3" /> : null}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium">
          {title} <span className="font-normal text-muted-foreground">· {count}</span>
        </span>
        <span className="block text-xs text-muted-foreground">{text}</span>
      </span>
    </button>
  )
}
