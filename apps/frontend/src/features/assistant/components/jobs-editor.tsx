import { useRef, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MinutesField } from '@/features/assistant/components/minutes-field'
import { LIMITS, isDefaultTime, validateJobs, type JobView } from '@/features/assistant/lib/draft-edits'
import type { PatchJob } from '@/features/assistant/model/types'
import { formatMinutes } from '@/shared/lib/format'

interface Row {
  id: number
  name: string
  estimatedMinutes: number | null
  source?: string | null
}

/**
 * Trabajos de la OT o cita nueva (0 o 1 a 10 según `minJobs`) con nombre y minutos. Los cambios se envían completos
 * al salir de una fila o al quitar uno, solo si toda la lista es válida.
 * El padre lo remonta (`key`) cuando el borrador cambia desde fuera.
 */
export function JobsEditor({
  idPrefix,
  jobs,
  disabled,
  minJobs = LIMITS.minJobs,
  onCommit,
}: {
  idPrefix: string
  jobs: JobView[]
  disabled?: boolean
  /** Mínimo de trabajos: 0 en una OT, 1 en una cita. */
  minJobs?: number
  onCommit: (jobs: PatchJob[]) => void
}) {
  const [rows, setRows] = useState<Row[]>(() => jobs.map((job, index) => ({ id: index, ...job })))
  // Copia síncrona: el blur de la fila llega justo después del de los minutos, antes de renderizar.
  const rowsRef = useRef(rows)
  const [nextId, setNextId] = useState(jobs.length)
  const [error, setError] = useState<string | null>(null)

  function commit(next: Row[]) {
    const result = validateJobs(next, minJobs)
    setError(result.ok ? null : result.error)
    if (result.ok) onCommit(result.value)
  }

  function replace(next: Row[]) {
    rowsRef.current = next
    setRows(next)
  }

  function update(id: number, patch: Partial<Row>) {
    replace(rowsRef.current.map((row) => (row.id === id ? { ...row, ...patch } : row)))
  }

  function remove(id: number) {
    const next = rowsRef.current.filter((row) => row.id !== id)
    // Si lo que queda no es válido (p. ej. una fila nueva en blanco), no se quita: la pantalla y
    // el borrador no deben diferir.
    const result = validateJobs(next, minJobs)
    if (!result.ok) {
      setError(`${result.error} Complétalo antes de quitar otro.`)
      return
    }
    replace(next)
    commit(next)
  }

  function add() {
    replace([...rowsRef.current, { id: nextId, name: '', estimatedMinutes: null }])
    setNextId((current) => current + 1)
    setError(null)
  }

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">Trabajos</p>
      {rows.map((row, index) => (
        <div
          key={row.id}
          className="space-y-2 rounded-control border bg-muted/30 p-2"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) commit(rowsRef.current)
          }}
        >
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1 space-y-1">
              <Label htmlFor={`${idPrefix}-job-${row.id}`} className="text-xs text-muted-foreground">
                Trabajo {index + 1}
              </Label>
              <Input
                id={`${idPrefix}-job-${row.id}`}
                value={row.name}
                maxLength={LIMITS.maxLine}
                disabled={disabled}
                placeholder="Ej.: Cambio de embrague"
                onChange={(event) => update(row.id, { name: event.target.value })}
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-11 w-11 shrink-0 lg:h-[30px] lg:w-[30px]"
              disabled={disabled || rows.length <= minJobs}
              onClick={() => remove(row.id)}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">Quitar el trabajo {index + 1}</span>
            </Button>
          </div>
          <MinutesField
            id={`${idPrefix}-job-${row.id}-minutes`}
            label={`Tiempo del trabajo ${index + 1}`}
            value={row.estimatedMinutes}
            disabled={disabled}
            onCommit={(minutes) => update(row.id, { estimatedMinutes: minutes, source: null })}
          />
          {isDefaultTime(row) && row.estimatedMinutes !== null ? (
            <p className="text-xs text-muted-foreground">{formatMinutes(row.estimatedMinutes)} · por defecto. Cámbialo si no es lo habitual.</p>
          ) : null}
        </div>
      ))}
      {rows.length === 0 && minJobs === 0 ? (
        <p className="text-xs text-muted-foreground">
          Sin trabajos: se creará un «Servicio» de 0 minutos.
        </p>
      ) : null}
      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <Button
        type="button"
        variant="outline"
        className="h-11 w-full gap-2 lg:h-9"
        disabled={disabled || rows.length >= LIMITS.maxJobs}
        onClick={add}
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Añadir trabajo
      </Button>
    </div>
  )
}
