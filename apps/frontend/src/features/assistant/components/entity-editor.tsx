import type { ReactElement } from 'react'
import { MechanicEditor, AppointmentEditor, JobsListEditor, SlotEditor, StatusEditor } from '@/features/assistant/components/entity-editors/appointment-editors'
import { DurationEditor, MaterialEditor, NoteEditor, QuantityEditor, RateEditor } from '@/features/assistant/components/entity-editors/amount-editors'
import { JobEditor, WorkOrderEditor } from '@/features/assistant/components/entity-editors/order-editors'
import type { EntityEditorProps } from '@/features/assistant/components/entity-editors/types'
import { ContactEditor, VehicleEditor } from '@/features/assistant/components/entity-editors/vehicle-editors'
import { hasEntityEditor } from '@/features/assistant/lib/entity-editable'
import { entitySlot } from '@/features/assistant/lib/entity-doubt'

/** `jobs` (sin trabajos) o `jobs.N` / `jobs.N.minutes`: los trabajos de una OT o cita se editan juntos. */
const isJobsSlot = (slot: string) => /^jobs(\.|$)/.test(slot)

const CREATES = ['CREATE_WORK_ORDER', 'CREATE_APPOINTMENT']

/**
 * Control para corregir un dato, dentro del panel en línea de la lista. Reutiliza los controles de
 * siempre (selectores, buscadores, campos con validación) y manda el mismo `patch`.
 * - PLATE: vehículo (crear OT y cita) u orden de trabajo (fichaje, mano de obra y material).
 * - WORK_ORDER: orden · JOB: trabajo y labor, selector de trabajo o lista de trabajos (crear y cita).
 * - DURATION: tiempo, o la lista de trabajos · RATE: tarifa · NOTE: nota · MATERIAL / QUANTITY: material y cantidad con unidad.
 * - DAY / TIME: huecos y «Otra hora» · MECHANIC · STATUS · APPOINTMENT: citas candidatas · PERSON / PHONE: contacto.
 */
export function EntityEditor(props: EntityEditorProps): ReactElement | null {
  const { action, entity } = props
  if (!hasEntityEditor(action, entity.kind)) return null
  const creates = CREATES.includes(action.type)
  switch (entity.kind) {
    case 'PLATE':
      return creates ? <VehicleEditor {...props} /> : <WorkOrderEditor {...props} />
    case 'WORK_ORDER':
      return <WorkOrderEditor {...props} />
    case 'JOB':
      return isJobsSlot(entitySlot(action, entity)) ? <JobsListEditor {...props} /> : <JobEditor {...props} />
    case 'DURATION':
      return isJobsSlot(entitySlot(action, entity)) ? <JobsListEditor {...props} /> : <DurationEditor {...props} />
    case 'RATE':
      return <RateEditor {...props} />
    case 'NOTE':
      return <NoteEditor {...props} />
    case 'MATERIAL':
      return <MaterialEditor {...props} />
    case 'QUANTITY':
      return <QuantityEditor {...props} />
    case 'PERSON':
    case 'PHONE':
      return <ContactEditor {...props} />
    case 'DAY':
    case 'TIME':
      return <SlotEditor {...props} />
    case 'MECHANIC':
      return <MechanicEditor {...props} />
    case 'STATUS':
      return <StatusEditor {...props} />
    case 'APPOINTMENT':
      return <AppointmentEditor {...props} />
    default:
      return null
  }
}
