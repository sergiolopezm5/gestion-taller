import { useId, useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Form } from '@/components/ui/form'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { WorkOrderWorkflowCard } from '@/features/workflow/components/work-order-workflow-card'
import {
  ALL_WORKFLOW_CARD_FIELD_KEYS,
  resolveVisibleFieldKeys,
  workflowCardFieldCatalog,
} from '@/features/workflow/model/card-fields-catalog'
import {
  cardCustomizeFormSchema,
  type CardCustomizeFormValues,
} from '@/features/workflow/model/card-customize-form-schema'
import type { WorkflowCard, WorkflowCardMode, WorkflowCardPrefs } from '@/features/workflow/model/types'
import { applyServerErrors } from '@/shared/forms/server-errors'
import { formSubmitHandler } from '@/shared/forms/submit'
import { getErrorMessage } from '@/shared/api/http-client'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { AdaptiveDrawer } from '@/shared/ui/adaptive-drawer'
import { useDirtyGuard } from '@/shared/ui/use-dirty-guard'

type CardCustomizeDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  prefs: WorkflowCardPrefs | null | undefined
  previewCard?: WorkflowCard | null
  onSave: (payload: { mode: WorkflowCardMode; visibleFields: string[]; fieldOrder: string[] }) => Promise<void> | void
  onReset: () => Promise<WorkflowCardPrefs | void> | WorkflowCardPrefs | void
  isSaving?: boolean
  isResetting?: boolean
}

function visibleList(prefs: WorkflowCardPrefs | null | undefined, mode: WorkflowCardMode) {
  const visible = resolveVisibleFieldKeys(prefs, mode)
  return ALL_WORKFLOW_CARD_FIELD_KEYS.filter((key) => visible.has(key))
}

/** "Modificar tarjetas": densidad y campos visibles en las tarjetas del tablero. */
export function CardCustomizeDialog(props: CardCustomizeDialogProps) {
  // Se remonta al abrir para partir siempre de las preferencias guardadas.
  return props.open ? <CardCustomizeDialogContent {...props} /> : null
}

function CardCustomizeDialogContent({
  open,
  onOpenChange,
  prefs,
  previewCard,
  onSave,
  onReset,
  isSaving = false,
  isResetting = false,
}: CardCustomizeDialogProps) {
  const isMobile = useIsMobile()
  const formId = useId()
  const [serverMessage, setServerMessage] = useState<string>()
  const form = useForm<CardCustomizeFormValues>({
    resolver: zodResolver(cardCustomizeFormSchema),
    defaultValues: {
      mode: prefs?.mode ?? 'STANDARD',
      visibleFields: visibleList(prefs, prefs?.mode ?? 'STANDARD'),
      fieldOrder: ALL_WORKFLOW_CARD_FIELD_KEYS,
    },
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const [mode, visibleFields] = useWatch({ control: form.control, name: ['mode', 'visibleFields'] })
  // Se monta al abrir: lo guardado es el punto de partida contra el que se compara.
  const [initial] = useState(() => ({
    mode: prefs?.mode ?? 'STANDARD',
    fields: visibleList(prefs, prefs?.mode ?? 'STANDARD').join('|'),
  }))
  const isDirty = mode !== initial.mode || [...visibleFields].sort().join('|') !== [...initial.fields.split('|')].sort().join('|')
  const guard = useDirtyGuard({ open, onOpenChange, isDirty })

  async function handleReset() {
    setServerMessage(undefined)
    try {
      const resetPrefs = await onReset()
      if (resetPrefs) {
        form.setValue('mode', resetPrefs.mode)
        form.setValue('visibleFields', visibleList(resetPrefs, resetPrefs.mode))
      }
    } catch (error) {
      setServerMessage(getErrorMessage(error))
    }
  }

  const save = formSubmitHandler(form, async (values) => {
    setServerMessage(undefined)
    try {
      // Todas las claves quedan "decididas": las que no están en visibleFields se ocultan.
      await onSave({ mode: values.mode, visibleFields: values.visibleFields, fieldOrder: ALL_WORKFLOW_CARD_FIELD_KEYS })
    } catch (error) {
      setServerMessage(applyServerErrors(form, error, () => null))
    }
  })

  const groupedFields = useMemo(() => {
    const groups = new Map<string, typeof workflowCardFieldCatalog>()
    for (const field of workflowCardFieldCatalog) {
      const list = groups.get(field.group) ?? []
      list.push(field)
      groups.set(field.group, list)
    }
    return Array.from(groups.entries())
  }, [])

  const previewPrefs = { mode, visibleFields, fieldOrder: ALL_WORKFLOW_CARD_FIELD_KEYS }
  const canSave = visibleFields.length > 0 && !isSaving && !isResetting

  const fieldsEditor = (
    <Form {...form}>
      <form id={formId} noValidate onSubmit={save} className="space-y-4">
        {serverMessage ? (
          <p role="alert" className="text-sm text-destructive">
            {serverMessage}
          </p>
        ) : null}
        <Tabs value={mode} onValueChange={(value) => form.setValue('mode', value as WorkflowCardMode)}>
          <TabsList className="w-full">
            <TabsTrigger value="STANDARD" className="flex-1">
              Estándar
            </TabsTrigger>
            <TabsTrigger value="CONDENSED" className="flex-1">
              Condensado
            </TabsTrigger>
          </TabsList>

          <TabsContent value={mode} className="space-y-5">
            {groupedFields.map(([group, fields]) => (
              <section key={group} className="space-y-2">
                <h4 className="text-sm font-semibold text-foreground">{group}</h4>
                <div className="space-y-1 rounded-lg border p-2 md:space-y-2 md:p-3">
                  {fields.map((field) => {
                    const checked = visibleFields.includes(field.key)
                    return (
                      <div
                        key={field.key}
                        className="flex min-h-11 items-center justify-between gap-3 rounded-md px-2 py-2 hover:bg-muted lg:min-h-[30px] lg:py-1"
                      >
                        <Label htmlFor={`wf-field-${field.key}`} className="text-sm font-medium">
                          {field.label}
                        </Label>
                        <Switch
                          id={`wf-field-${field.key}`}
                          checked={checked}
                          onCheckedChange={(next) => {
                            const current = form.getValues('visibleFields')
                            const updated = next
                              ? current.includes(field.key)
                                ? current
                                : [...current, field.key]
                              : current.filter((key) => key !== field.key)
                            form.setValue('visibleFields', updated, { shouldValidate: true })
                          }}
                        />
                      </div>
                    )
                  })}
                </div>
              </section>
            ))}
          </TabsContent>
        </Tabs>
      </form>
    </Form>
  )

  const footerButtons = (
    <>
      <Button type="button" variant="outline" onClick={() => void handleReset()} disabled={isSaving || isResetting}>
        {isResetting ? 'Restableciendo…' : 'Restablecer'}
      </Button>
      <Button type="submit" form={formId} disabled={!canSave}>
        {isSaving ? 'Guardando…' : 'Guardar'}
      </Button>
    </>
  )

  if (isMobile) {
    return (
      <AdaptiveDrawer
        open={open}
        onOpenChange={onOpenChange}
        isDirty={isDirty}
        title="Modificar tarjetas"
        description="Campos visibles y densidad de las tarjetas del tablero."
        footer={footerButtons}
      >
        {fieldsEditor}
      </AdaptiveDrawer>
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onRequestClose={guard.requestClose} className="max-h-[90vh] w-[calc(100vw-2rem)] max-w-5xl overflow-hidden p-0">
        <DialogHeader>
          <DialogTitle>Modificar tarjetas</DialogTitle>
          <DialogDescription>Campos visibles y densidad de las tarjetas del tablero.</DialogDescription>
        </DialogHeader>

        <div className="grid max-h-[calc(90vh-140px)] grid-cols-1 gap-0 overflow-hidden md:grid-cols-[1.05fr_1.2fr]">
          <div className="overflow-y-auto border-r p-6">{fieldsEditor}</div>

          <div className="hidden min-h-[360px] flex-col bg-muted/60 p-6 md:flex">
            <div className="mb-3">
              <h4 className="text-sm font-semibold text-foreground">Vista previa</h4>
              <p className="text-xs text-muted-foreground">Con una OT real del tablero.</p>
            </div>
            <div className="flex-1 overflow-auto rounded-xl border border-dashed bg-background p-4">
              {previewCard ? (
                <WorkOrderWorkflowCard card={previewCard} prefs={previewPrefs} isOverlay={false} />
              ) : (
                <div className="rounded-md border bg-card p-4 text-sm text-muted-foreground">
                  No hay ninguna OT para la vista previa.
                </div>
              )}
            </div>
          </div>
        </div>

        <DialogFooter>{footerButtons}</DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
