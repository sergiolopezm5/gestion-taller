import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import type { TireMaterialFormState } from '@/features/materials/lib/material-form'

export function MaterialTypeFields({
  value,
  onChange,
}: {
  value: TireMaterialFormState
  onChange: (patch: Partial<TireMaterialFormState>) => void
}) {
  return (
    <section className="space-y-3 rounded-xl border bg-muted/20 p-4">
      <div>
        <h3 className="text-sm font-semibold">Neumatico</h3>
        <p className="text-xs text-muted-foreground">Campos especificos para productos de tipo neumatico.</p>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <LabeledInput label="Anchura" value={value.tireWidth} onChange={(next) => onChange({ tireWidth: next })} />
        <LabeledInput label="Perfil" value={value.tireProfile} onChange={(next) => onChange({ tireProfile: next })} />
        <LabeledInput label="Llanta" value={value.tireRim} onChange={(next) => onChange({ tireRim: next })} />
        <LabeledInput
          label="Indice carga"
          value={value.tireLoadIndex}
          onChange={(next) => onChange({ tireLoadIndex: next })}
        />
        <LabeledInput
          label="Indice velocidad"
          value={value.tireSpeedIndex}
          onChange={(next) => onChange({ tireSpeedIndex: next })}
        />
        <div className="space-y-1">
          <label className="text-sm font-medium">Temporada</label>
          <Select
            value={value.tireSeason}
            onChange={(event) => onChange({ tireSeason: event.target.value as TireMaterialFormState['tireSeason'] })}
          >
            <option value="">Seleccionar</option>
            <option value="SUMMER">Verano</option>
            <option value="WINTER">Invierno</option>
            <option value="ALL_SEASON">All season</option>
          </Select>
        </div>
      </div>
    </section>
  )
}

function LabeledInput({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="space-y-1">
      <label className="text-sm font-medium">{label}</label>
      <Input value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  )
}
