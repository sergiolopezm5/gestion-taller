import { z } from 'zod'
import { INSPECTION_TEMPLATE_LIMITS as L } from '@/features/inspectionTemplates/model/limits'
import type { InspectionTemplate } from '@/features/inspectionTemplates/model/types'
import '@/shared/forms/zod-es'

const requiredText = (max: number) => z.string().trim().min(1, 'Obligatorio').max(max)

/** Datos base de la plantilla de inspección: nombre obligatorio y descripción (`CreateInspectionTemplateDto`). */
export const inspectionTemplateBaseSchema = z.object({
  name: requiredText(L.name),
  description: z.string().max(L.description),
})
export type InspectionTemplateBaseValues = z.infer<typeof inspectionTemplateBaseSchema>

export function inspectionTemplateBaseDefaults(template: InspectionTemplate | null): InspectionTemplateBaseValues {
  return { name: template?.name ?? '', description: template?.description ?? '' }
}

export function inspectionTemplateBasePayload(values: InspectionTemplateBaseValues) {
  return { name: values.name.trim(), description: values.description.trim() || null }
}

/** Sección o punto: título obligatorio y descripción. Cada fila tiene su propio formulario (D-383). */
export const inspectionSectionSchema = z.object({
  title: requiredText(L.sectionTitle),
  description: z.string().max(L.sectionDescription),
})
export const inspectionItemSchema = z.object({
  title: requiredText(L.itemTitle),
  description: z.string().max(L.itemDescription),
})
export type InspectionRowValues = z.infer<typeof inspectionSectionSchema>

export function inspectionRowToValues(row: { title: string; description: string | null }): InspectionRowValues {
  return { title: row.title, description: row.description ?? '' }
}

/** PATCH de un solo campo de una sección o un punto. */
export function inspectionRowFieldPayload(name: keyof InspectionRowValues, raw: string) {
  const value = raw.trim()
  return name === 'title' ? { title: value } : { description: value || null }
}
