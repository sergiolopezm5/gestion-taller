import { FormControl, FormField, FormItem, FormLabel, FormMessage, TextFormField } from '@/components/ui/form'
import { Select } from '@/components/ui/select'
import { MATERIAL_LIMITS } from '@/features/materials/model/limits'
import { NumberFormField } from '@/shared/ui/number-form-field'

/** Medidas, índices y temporada del neumático (campos del `<Form>` del material). */
export function MaterialTypeFields() {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <NumberFormField name="tireWidth" label="Anchura (mm)" min={1} step="1" integer />
      <NumberFormField name="tireProfile" label="Perfil (%)" min={1} step="1" integer />
      <NumberFormField name="tireRim" label='Llanta (")' min={1} step="1" integer />
      <NumberFormField name="tireLoadIndex" label="Índice de carga" min={1} step="1" integer />
      <TextFormField name="tireSpeedIndex" label="Índice de velocidad" max={MATERIAL_LIMITS.tireSpeedIndex} />
      <FormField
        name="tireSeason"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Temporada</FormLabel>
            <FormControl>
              <Select {...field}>
                <option value="">Seleccionar</option>
                <option value="SUMMER">Verano</option>
                <option value="WINTER">Invierno</option>
                <option value="ALL_SEASON">All season</option>
              </Select>
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  )
}
