import { z } from 'zod'
import { SERVICE_TEMPLATE_LIMITS as L } from '@/features/serviceTemplates/model/limits'
import type {
  CreateServiceTemplateLaborDto,
  CreateServiceTemplatePartDto,
  ServiceTemplate,
  ServiceTemplateLabor,
  ServiceTemplatePart,
  UpdateServiceTemplateLaborDto,
  UpdateServiceTemplatePartDto,
} from '@/features/serviceTemplates/model/types'
import { decimalString } from '@/shared/forms/decimal-fields'
import { intString } from '@/shared/forms/number-fields'
import '@/shared/forms/zod-es'

const requiredText = (max: number) => z.string().trim().min(1, 'Obligatorio').max(max)

/** Datos base de la plantilla de servicio (`CreateServiceTemplateDto`): nombre obligatorio y descripción. */
export const serviceTemplateBaseSchema = z.object({
  name: requiredText(L.name),
  description: z.string().max(L.description),
})
export type ServiceTemplateBaseValues = z.infer<typeof serviceTemplateBaseSchema>

export function serviceTemplateBaseDefaults(template: ServiceTemplate | null): ServiceTemplateBaseValues {
  return { name: template?.name ?? '', description: template?.description ?? '' }
}

export function serviceTemplateBasePayload(values: ServiceTemplateBaseValues) {
  return { name: values.name.trim(), description: values.description.trim() || null }
}

/** Nombre y descripción al guardar un servicio de la OT como plantilla. */
export const saveServiceAsTemplateSchema = serviceTemplateBaseSchema

/** Aplicar plantilla: el formulario solo lleva la plantilla elegida (la búsqueda queda fuera). */
export const applyServiceTemplateSchema = z.object({ templateId: z.string() })
export type ApplyServiceTemplateValues = z.infer<typeof applyServiceTemplateSchema>

// ── Mano de obra ──────────────────────────────────────────────────────────────

/** Fila de mano de obra de la plantilla (alta y edición). Mismas reglas que sus DTO. */
export const serviceTemplateLaborSchema = z.object({
  name: requiredText(L.laborName),
  description: z.string().max(L.laborDescription),
  estimatedMinutes: intString({ min: 0 }),
  billedMinutes: intString({ min: 0 }),
  rateSnapshot: decimalString({ min: 0 }),
  discountPercent: decimalString({ min: 0, max: 100 }),
})
export type ServiceTemplateLaborValues = z.infer<typeof serviceTemplateLaborSchema>

export const emptyLaborValues: ServiceTemplateLaborValues = {
  name: '',
  description: '',
  estimatedMinutes: '',
  billedMinutes: '',
  rateSnapshot: '',
  discountPercent: '',
}

export const laborNumericFields = ['estimatedMinutes', 'billedMinutes', 'rateSnapshot', 'discountPercent'] as const

const text = (value: string | number | null | undefined) => (value == null ? '' : String(value))

export function laborToValues(labor: ServiceTemplateLabor): ServiceTemplateLaborValues {
  return {
    name: labor.name,
    description: text(labor.description),
    estimatedMinutes: text(labor.estimatedMinutes),
    billedMinutes: text(labor.billedMinutes),
    rateSnapshot: text(labor.rateSnapshot),
    discountPercent: text(labor.discountPercent),
  }
}

function laborField<K extends keyof ServiceTemplateLaborValues>(
  name: K,
  raw: string,
): Pick<UpdateServiceTemplateLaborDto, K> {
  const value = raw.trim()
  const dto: Record<keyof ServiceTemplateLaborValues, unknown> = {
    name: value,
    description: value || null,
    estimatedMinutes: value ? Number(value) : null,
    billedMinutes: value ? Number(value) : null,
    rateSnapshot: value || null,
    discountPercent: value || null,
  }
  return { [name]: dto[name] } as Pick<UpdateServiceTemplateLaborDto, K>
}

/** PATCH de un solo campo de la fila de mano de obra. */
export function laborFieldPayload(name: keyof ServiceTemplateLaborValues, raw: string): UpdateServiceTemplateLaborDto {
  return laborField(name, raw)
}

export function laborValuesToPayload(values: ServiceTemplateLaborValues): CreateServiceTemplateLaborDto {
  return {
    name: values.name.trim(),
    description: laborField('description', values.description).description,
    estimatedMinutes: laborField('estimatedMinutes', values.estimatedMinutes).estimatedMinutes,
    billedMinutes: laborField('billedMinutes', values.billedMinutes).billedMinutes,
    rateSnapshot: laborField('rateSnapshot', values.rateSnapshot).rateSnapshot,
    discountPercent: laborField('discountPercent', values.discountPercent).discountPercent,
  }
}

// ── Materiales ────────────────────────────────────────────────────────────────

const quantity = decimalString({ min: 0 }).refine((value) => Number(value) > 0, 'Indica una cantidad mayor que 0')

const partCommonShape = {
  nameSnapshot: requiredText(L.partName),
  referenceSnapshot: z.string().max(L.reference),
  quantity,
  unit: z.string().max(L.unit),
  unitPriceSnapshot: decimalString({ min: 0 }),
  discountAmount: decimalString({ min: 0 }),
}

/** Fila de material ya guardada (se edita campo a campo). */
export const serviceTemplatePartRowSchema = z.object(partCommonShape)
export type ServiceTemplatePartRowValues = z.infer<typeof serviceTemplatePartRowSchema>

/** Borrador de material nuevo: del inventario (artículo elegido) o placeholder (con su etiqueta). */
export const serviceTemplatePartDraftSchema = z
  .object({
    ...partCommonShape,
    isPlaceholder: z.boolean(),
    inventoryItemId: z.string(),
    inventoryQuery: z.string().max(200),
    placeholderLabel: z.string().max(L.placeholderLabel),
    placeholderCategory: z.string().max(L.placeholderCategory),
    placeholderRequired: z.boolean(),
  })
  .superRefine((values, ctx) => {
    if (values.isPlaceholder) {
      if (!values.placeholderLabel.trim()) {
        ctx.addIssue({ code: 'custom', path: ['placeholderLabel'], message: 'Obligatorio' })
      }
    } else if (!values.inventoryItemId) {
      ctx.addIssue({ code: 'custom', path: ['inventoryItemId'], message: 'Elige un artículo del inventario' })
    }
  })
export type ServiceTemplatePartDraftValues = z.infer<typeof serviceTemplatePartDraftSchema>

export const emptyPartDraft: ServiceTemplatePartDraftValues = {
  isPlaceholder: false,
  inventoryItemId: '',
  inventoryQuery: '',
  placeholderLabel: '',
  placeholderCategory: '',
  placeholderRequired: true,
  nameSnapshot: '',
  referenceSnapshot: '',
  quantity: '1',
  unit: '',
  unitPriceSnapshot: '',
  discountAmount: '0',
}

export const partNumericFields = ['quantity', 'unitPriceSnapshot', 'discountAmount'] as const

export function partToValues(part: ServiceTemplatePart): ServiceTemplatePartRowValues {
  return {
    nameSnapshot: part.nameSnapshot,
    referenceSnapshot: text(part.referenceSnapshot),
    quantity: text(part.quantity),
    unit: text(part.unit),
    unitPriceSnapshot: text(part.unitPriceSnapshot),
    discountAmount: text(part.discountAmount),
  }
}

/** PATCH de un solo campo de la fila de material. */
export function partFieldPayload(name: keyof ServiceTemplatePartRowValues, raw: string): UpdateServiceTemplatePartDto {
  const value = raw.trim()
  const dto: Record<keyof ServiceTemplatePartRowValues, unknown> = {
    nameSnapshot: value,
    referenceSnapshot: value || null,
    quantity: value,
    unit: value || null,
    unitPriceSnapshot: value || null,
    discountAmount: value || null,
  }
  return { [name]: dto[name] } as UpdateServiceTemplatePartDto
}

export function partDraftToPayload(values: ServiceTemplatePartDraftValues): CreateServiceTemplatePartDto {
  const placeholder = values.isPlaceholder
  return {
    isPlaceholder: placeholder,
    inventoryItemId: placeholder ? null : values.inventoryItemId || null,
    placeholderLabel: placeholder ? values.placeholderLabel.trim() : null,
    placeholderCategory: placeholder ? values.placeholderCategory.trim() || null : null,
    placeholderRequired: placeholder ? values.placeholderRequired : true,
    nameSnapshot: values.nameSnapshot.trim(),
    referenceSnapshot: values.referenceSnapshot.trim() || null,
    quantity: values.quantity.trim(),
    unit: values.unit.trim() || null,
    unitPriceSnapshot: values.unitPriceSnapshot.trim() || null,
    discountAmount: values.discountAmount.trim() || null,
  }
}
