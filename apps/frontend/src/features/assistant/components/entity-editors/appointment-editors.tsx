import { AppointmentCandidates } from '@/features/assistant/components/appointment-candidates'
import { ChoiceList } from '@/features/assistant/components/choice-list'
import { JobsEditor } from '@/features/assistant/components/jobs-editor'
import { MechanicSelect } from '@/features/assistant/components/mechanic-select'
import { SlotPicker } from '@/features/assistant/components/slot-picker'
import { sender, type EntityEditorProps } from '@/features/assistant/components/entity-editors/types'
import {
  appointmentJobsPatch,
  mechanicPatch,
  mechanicUnset,
  newStatusPatch,
  readAppointmentJobs,
  readMechanicId,
  readMechanicLabel,
  readNewStatus,
  STATUS_CHANGES,
} from '@/features/assistant/lib/appointment-edits'
import { jobsPatch, readJobs } from '@/features/assistant/lib/draft-edits'

/** Día y hora de una cita: huecos propuestos y «Otra hora». Día y hora comparten el mismo control. */
export function SlotEditor({ action, locked, onPatch }: EntityEditorProps) {
  return <SlotPicker action={action} disabled={locked} onPatch={onPatch} />
}

/** Mecánico de una cita (crear, mover y asignar; en asignar es obligatorio y no hay «Sin asignar»). */
export function MechanicEditor({ action, locked, onPatch }: EntityEditorProps) {
  const send = sender(action, onPatch)
  const doubt = action.doubts.find((item) => item.field === 'mechanicId') ?? null
  if (action.type === 'ASSIGN_APPOINTMENT_MECHANIC')
    return (
      <div className="space-y-2">
        {doubt?.message ? <p className="text-sm text-muted-foreground">{doubt.message}</p> : null}
        <MechanicSelect
          id={`${action.key}-mechanic`}
          value={readMechanicId(action)}
          allowNone={false}
          onlyIds={doubt?.kind === 'MULTIPLE' ? doubt.options?.map((option) => option.id) : undefined}
          fallbackLabel={readMechanicLabel(action)}
          disabled={locked}
          onChange={(next) => send(mechanicPatch(action, next, false))}
        />
      </div>
    )
  return (
    <MechanicSelect
      id={`${action.key}-mechanic`}
      value={readMechanicId(action)}
      allowNone
      onlyIds={doubt?.options?.map((option) => option.id)}
      fallbackLabel={readMechanicLabel(action)}
      unset={mechanicUnset(action)}
      disabled={locked}
      // Con la duda abierta se manda siempre, aunque coincida con lo mostrado.
      onChange={(next) => send(doubt ? { mechanicId: next } : mechanicPatch(action, next, true))}
    />
  )
}

/** Qué hacer con la cita: anular, «no se presentó» o reactivar. */
export function StatusEditor({ action, locked, onPatch }: EntityEditorProps) {
  const send = sender(action, onPatch)
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">Qué hacer con la cita</p>
      <ChoiceList
        legend="Estado de la cita"
        options={STATUS_CHANGES.map((change) => ({ id: change.id, label: change.label }))}
        selectedId={readNewStatus(action)}
        disabled={locked}
        onSelect={(id) => send(newStatusPatch(action, id as (typeof STATUS_CHANGES)[number]['id']))}
      />
    </div>
  )
}

/** Cita que se va a tocar: la identificada o las candidatas. */
export function AppointmentEditor({ action, locked, onPatch }: EntityEditorProps) {
  return <AppointmentCandidates action={action} disabled={locked} onPatch={onPatch} />
}

/** Trabajos (y su duración) de la OT o cita nueva, o de los que se añaden a una cita. Un solo editor para todos los trabajos. */
export function JobsListEditor({ action, locked, onPatch }: EntityEditorProps) {
  const send = sender(action, onPatch)
  const workOrder = action.type === 'CREATE_WORK_ORDER'
  const jobs = workOrder ? readJobs(action) : readAppointmentJobs(action)
  return (
    <JobsEditor
      // Se remonta cuando el borrador cambia desde fuera (una corrección o una recarga).
      key={JSON.stringify(jobs)}
      idPrefix={action.key}
      jobs={jobs}
      minJobs={workOrder ? undefined : 1}
      disabled={locked}
      onCommit={(next) => send(workOrder ? jobsPatch(action, next) : appointmentJobsPatch(action, next))}
    />
  )
}
