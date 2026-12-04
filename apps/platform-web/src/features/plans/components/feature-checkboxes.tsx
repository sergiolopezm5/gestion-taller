import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { FEATURE_CATALOG, featureLabel } from '@/features/plans/model/types'

/** Casillas del catálogo de features. Conserva claves desconocidas ya marcadas para no perderlas al guardar. */
export function FeatureCheckboxes({
  idPrefix,
  value,
  onChange,
}: {
  idPrefix: string
  value: string[]
  onChange: (next: string[]) => void
}) {
  const toggle = (key: string, checked: boolean) =>
    onChange(checked ? [...value, key] : value.filter((item) => item !== key))
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Features</legend>
      {FEATURE_CATALOG.map((key) => (
        <div key={key} className="flex min-h-11 items-center gap-3 lg:min-h-0">
          <Switch
            id={`${idPrefix}-${key}`}
            checked={value.includes(key)}
            onCheckedChange={(checked) => toggle(key, checked)}
          />
          <Label htmlFor={`${idPrefix}-${key}`} className="text-sm font-normal">
            {featureLabel(key)}
          </Label>
        </div>
      ))}
    </fieldset>
  )
}
