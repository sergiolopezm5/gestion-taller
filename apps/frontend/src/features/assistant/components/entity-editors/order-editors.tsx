import { ClockTargetSelect } from '@/features/assistant/components/clock-target-select'
import { DoubtPicker } from '@/features/assistant/components/doubt-picker'
import { JobSelect } from '@/features/assistant/components/job-select'
import { sender, type EntityEditorProps } from '@/features/assistant/components/entity-editors/types'
import { doubtOn, doubtPatch } from '@/features/assistant/lib/draft-edits'
import { resolvedText } from '@/features/assistant/lib/draft-rules'
import { clockLaborPatch, clockServicePatch, jobPatch, newJobNamePatch, workOrderPatch } from '@/features/assistant/lib/target-edits'
import { useAuth } from '@/features/auth/model/auth-store'

/** Orden de trabajo (en fichajes, mano de obra y material la matrícula dictada también es la OT): elegir entre las candidatas o cambiarla. */
export function WorkOrderEditor({ action, locked, onPatch }: EntityEditorProps) {
  const send = sender(action, onPatch)
  const doubt = doubtOn(action, 'workOrderId')
  const pending = action.status === 'NEEDS_INPUT'
  return doubt && pending ? (
    <DoubtPicker doubt={doubt} disabled={locked} onResolve={(field, optionId) => send(doubtPatch(field, optionId))} />
  ) : (
    <DoubtPicker
      doubt={{ field: 'workOrderId', kind: 'MISSING', options: [] }}
      label="Cambiar de orden de trabajo"
      disabled={locked}
      onResolve={(_field, optionId) => send(workOrderPatch(action, optionId))}
    />
  )
}

/** Trabajo de fichaje (trabajo y labor), de mano de obra (de la OT o nuevo) o de material (o «Sin trabajo concreto»). */
export function JobEditor({ action, locked, onPatch }: EntityEditorProps) {
  const { user } = useAuth()
  const send = sender(action, onPatch)
  const workOrderId = resolvedText(action, 'workOrderId')
  const serviceId = resolvedText(action, 'serviceId')

  if (action.type === 'CLOCK_START')
    return (
      <ClockTargetSelect
        idPrefix={action.key}
        workOrderId={workOrderId}
        serviceId={resolvedText(action, 'workOrderServiceId')}
        laborId={resolvedText(action, 'workOrderServiceLaborId')}
        currentUserId={user?.userId ?? null}
        mechanicOnly={user?.role === 'MECHANIC'}
        disabled={locked}
        onPickService={(id) => send(clockServicePatch(action, id))}
        onPickLabor={(id) => send(clockLaborPatch(action, id))}
      />
    )

  const isLabor = action.type === 'ADD_LABOR'
  return (
    <JobSelect
      idPrefix={action.key}
      workOrderId={workOrderId}
      serviceId={serviceId}
      noService={isLabor ? undefined : action.resolved?.noService === true}
      newName={isLabor ? resolvedText(action, 'newServiceName') : null}
      allowNew={isLabor}
      allowNone={!isLabor}
      disabled={locked}
      onPickService={(id) => send(jobPatch(action, id))}
      onCommitNewName={(name) => (isLabor ? send(newJobNamePatch(action, name)) : undefined)}
    />
  )
}
