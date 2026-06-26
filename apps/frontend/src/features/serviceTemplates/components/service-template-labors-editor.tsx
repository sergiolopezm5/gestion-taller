import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { DurationInput } from '@/shared/ui/duration-input'
import type {
  CreateServiceTemplateLaborDto,
  ServiceTemplateLabor,
  UpdateServiceTemplateLaborDto,
} from '@/features/serviceTemplates/model/types'

type Draft = {
  name: string
  description: string
  estimatedMinutes: string
  billedMinutes: string
  rateSnapshot: string
  discountPercent: string
}

const emptyDraft: Draft = {
  name: '',
  description: '',
  estimatedMinutes: '',
  billedMinutes: '',
  rateSnapshot: '',
  discountPercent: '',
}

function toPayload(draft: Draft): CreateServiceTemplateLaborDto {
  return {
    name: draft.name.trim(),
    description: draft.description.trim() || null,
    estimatedMinutes: draft.estimatedMinutes ? Number(draft.estimatedMinutes) : null,
    billedMinutes: draft.billedMinutes ? Number(draft.billedMinutes) : null,
    rateSnapshot: draft.rateSnapshot || null,
    discountPercent: draft.discountPercent || null,
  }
}

export function ServiceTemplateLaborsEditor({
  labors,
  disabled,
  onCreate,
  onUpdate,
  onDelete,
}: {
  labors: ServiceTemplateLabor[]
  disabled?: boolean
  onCreate: (payload: CreateServiceTemplateLaborDto) => void
  onUpdate: (laborId: string, payload: UpdateServiceTemplateLaborDto) => void
  onDelete: (laborId: string) => void
}) {
  const [draft, setDraft] = useState<Draft>(emptyDraft)

  return (
    <section className="space-y-3 rounded-xl border p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Labores</h3>
          <p className="text-xs text-muted-foreground">Gestiona mano de obra incluida en la plantilla.</p>
        </div>
      </div>

      <div className="space-y-3">
        {labors.map((labor) => (
          <div key={labor.id} className="grid gap-3 rounded-lg border bg-slate-50 p-3 md:grid-cols-6">
            <InlineField
              label="Nombre"
              defaultValue={labor.name}
              onCommit={(value) => value.trim() && value !== labor.name && onUpdate(labor.id, { name: value.trim() })}
            />
            <InlineField
              label="Descripción"
              defaultValue={labor.description ?? ''}
              onCommit={(value) => onUpdate(labor.id, { description: value.trim() || null })}
            />
            <InlineField
              label="Est. min"
              type="number"
              defaultValue={labor.estimatedMinutes != null ? String(labor.estimatedMinutes) : ''}
              onCommit={(value) => onUpdate(labor.id, { estimatedMinutes: value ? Number(value) : null })}
            />
            <DurationInput
              compact
              value={labor.billedMinutes}
              onCommit={(minutes) => onUpdate(labor.id, { billedMinutes: minutes })}
            />
            <InlineField
              label="Tarifa"
              defaultValue={labor.rateSnapshot != null ? String(labor.rateSnapshot) : ''}
              onCommit={(value) => onUpdate(labor.id, { rateSnapshot: value || null })}
            />
            <div className="space-y-1">
              <Label className="text-xs">Descuento %</Label>
              <div className="flex gap-2">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  defaultValue={labor.discountPercent != null ? String(labor.discountPercent) : ''}
                  onBlur={(event) => onUpdate(labor.id, { discountPercent: event.target.value || null })}
                />
                <Button variant="outline" size="sm" type="button" onClick={() => onDelete(labor.id)}>
                  Eliminar
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-3 rounded-lg border border-dashed p-3 md:grid-cols-6">
        <Field label="Nombre" value={draft.name} onChange={(value) => setDraft((prev) => ({ ...prev, name: value }))} />
        <Field label="Descripción" value={draft.description} onChange={(value) => setDraft((prev) => ({ ...prev, description: value }))} />
        <Field label="Est. min" type="number" value={draft.estimatedMinutes} onChange={(value) => setDraft((prev) => ({ ...prev, estimatedMinutes: value }))} />
        <DurationInput
          compact
          value={draft.billedMinutes}
          onChange={(minutes) =>
            setDraft((prev) => ({
              ...prev,
              billedMinutes: minutes === null ? '' : String(minutes),
            }))
          }
        />
        <Field label="Tarifa" value={draft.rateSnapshot} onChange={(value) => setDraft((prev) => ({ ...prev, rateSnapshot: value }))} />
        <div className="space-y-1">
          <Label className="text-xs">Descuento %</Label>
          <div className="flex gap-2">
            <Input
              value={draft.discountPercent}
              type="number"
              min={0}
              max={100}
              step="0.01"
              onChange={(event) => setDraft((prev) => ({ ...prev, discountPercent: event.target.value }))}
            />
            <Button
              type="button"
              size="sm"
              disabled={disabled || !draft.name.trim()}
              onClick={() => {
                if (!draft.name.trim()) return
                onCreate(toPayload(draft))
                setDraft(emptyDraft)
              }}
            >
              Añadir
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}

function InlineField({
  label,
  defaultValue,
  onCommit,
  type = 'text',
}: {
  label: string
  defaultValue: string
  onCommit: (value: string) => void
  type?: string
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Input type={type} defaultValue={defaultValue} onBlur={(event) => onCommit(event.target.value)} />
    </div>
  )
}

function Field({
  label,
  value,
  onChange,
  type = 'text',
}: {
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Input type={type} value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  )
}
