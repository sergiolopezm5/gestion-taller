import {
  HEALTH_STATUS,
  INSTANCE_MODE,
  UPDATE_ERROR,
  UPDATE_STATE,
  UPDATE_STEP,
  enumLabel,
  enumStatus,
  isWithoutContact,
  reportedText,
  type Instance,
} from '@/features/instances/model/types'
import { formatDateTime, formatMegabytes, formatRelative } from '@/shared/lib/format'
import { DetailList, type DetailItem } from '@/shared/ui/detail-list'
import { StatusBadge } from '@/shared/ui/status-badge'

const HEALTH_PARTS = [
  { key: 'backend', label: 'Servidor' },
  { key: 'db', label: 'Base de datos' },
  { key: 'updater', label: 'Actualizador' },
] as const

/**
 * Lo que informa la instancia en su último latido. Todo viene de fuera (SEC-20): se pinta como
 * texto con React, nunca como HTML ni dentro de un enlace.
 */
export function InstanceStatusSection({ instance }: { instance: Instance }) {
  const state = instance.lastReportedState ?? null
  const withoutContact = isWithoutContact(instance)
  const update = state?.update

  const items: DetailItem[] = [
    {
      label: 'Último contacto',
      value: instance.lastContactAt
        ? `${formatDateTime(instance.lastContactAt)} (${formatRelative(instance.lastContactAt)})`
        : 'Aún no ha contactado',
    },
    { label: 'IP del último contacto', value: reportedText(instance.lastContactIp) },
    { label: 'Versión actual', value: reportedText(instance.currentVersion) ?? reportedText(state?.appVersion) },
    { label: 'Modo', value: state?.mode ? enumLabel(INSTANCE_MODE, state.mode) : null },
    {
      label: 'Salud',
      value: state?.health ? (
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {HEALTH_PARTS.map(({ key, label }) => {
            const value = state.health?.[key]
            return value ? (
              <div key={key} className="inline-flex items-center gap-1">
                {label}: <StatusBadge meta={enumStatus(HEALTH_STATUS, value)} />
              </div>
            ) : null
          })}
        </div>
      ) : null,
    },
    { label: 'Última copia de seguridad', value: state?.backup?.lastOkAt ? formatDateTime(state.backup.lastOkAt) : null },
    { label: 'Disco libre', value: typeof state?.disk?.freeMb === 'number' ? formatMegabytes(state.disk.freeMb) : null },
    {
      label: 'Última actualización',
      value: update?.state ? (
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge meta={enumStatus(UPDATE_STATE, update.state)} />
          {update.step ? <span>Paso: {enumLabel(UPDATE_STEP, update.step)}</span> : null}
          {update.error ? <span className="text-destructive">Error: {enumLabel(UPDATE_ERROR, update.error)}</span> : null}
          {reportedText(update.deploymentId) ? (
            <span className="break-all text-muted-foreground">Despliegue {reportedText(update.deploymentId)}</span>
          ) : null}
        </div>
      ) : null,
    },
    {
      label: 'Último estado aplicado',
      value:
        typeof state?.lastApplied?.seq === 'number'
          ? `n.º ${state.lastApplied.seq}${
              typeof state.lastApplied.iat === 'number' ? ` · firmado el ${formatDateTime(new Date(state.lastApplied.iat * 1000))}` : ''
            }`
          : null,
    },
    { label: 'Versión del contrato', value: reportedText(state?.contractVersion) },
  ]

  return (
    <section aria-labelledby="instance-state" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="instance-state" className="text-base font-semibold">
          Estado
        </h2>
        {withoutContact ? <StatusBadge meta={{ label: 'Sin contacto', tone: 'warning' }} /> : null}
      </div>
      {withoutContact ? (
        <p className="text-sm text-muted-foreground">
          {instance.lastContactAt
            ? 'No ha enviado ningún latido en más de 45 minutos.'
            : 'Está registrada pero aún no ha enviado ningún latido.'}
        </p>
      ) : null}
      <DetailList items={items} />
    </section>
  )
}
