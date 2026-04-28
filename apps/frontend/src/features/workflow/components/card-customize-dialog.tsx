import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { WorkOrderWorkflowCard } from '@/features/workflow/components/work-order-workflow-card'
import { workflowCardFieldCatalog } from '@/features/workflow/model/card-fields-catalog'
import type { WorkflowCard, WorkflowCardMode, WorkflowCardPrefs } from '@/features/workflow/model/types'

type CardCustomizeDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  prefs: WorkflowCardPrefs | null | undefined
  previewCard?: WorkflowCard | null
  onSave: (payload: { mode: WorkflowCardMode; visibleFields: string[]; fieldOrder: string[] }) => Promise<void> | void
  onReset: () => Promise<void> | void
  isSaving?: boolean
  isResetting?: boolean
}

export function CardCustomizeDialog({
  open,
  onOpenChange,
  prefs,
  previewCard,
  onSave,
  onReset,
  isSaving = false,
  isResetting = false,
}: CardCustomizeDialogProps) {
  const [mode, setMode] = useState<WorkflowCardMode>('STANDARD')
  const [visibleFields, setVisibleFields] = useState<string[]>([])
  const [fieldOrder, setFieldOrder] = useState<string[]>([])

  useEffect(() => {
    if (!open || !prefs) return
    setMode(prefs.mode)
    setVisibleFields(prefs.visibleFields)
    setFieldOrder(prefs.fieldOrder)
  }, [open, prefs])

  const groupedFields = useMemo(() => {
    const groups = new Map<string, typeof workflowCardFieldCatalog>()
    for (const field of workflowCardFieldCatalog) {
      const list = groups.get(field.group) ?? []
      list.push(field)
      groups.set(field.group, list)
    }
    return Array.from(groups.entries())
  }, [])

  const previewPrefs = prefs
    ? {
        ...prefs,
        mode,
        visibleFields,
        fieldOrder,
      }
    : null

  const canSave = visibleFields.length > 0 && !isSaving && !isResetting

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] w-[calc(100vw-2rem)] max-w-5xl overflow-hidden p-0">
        <DialogHeader>
          <DialogTitle>Customize Cards</DialogTitle>
          <DialogDescription>Configura campos visibles y densidad de las tarjetas del workflow.</DialogDescription>
        </DialogHeader>

        <div className="grid max-h-[calc(90vh-140px)] grid-cols-1 gap-0 overflow-hidden md:grid-cols-[1.05fr_1.2fr]">
          <div className="overflow-y-auto border-r p-6">
            <Tabs value={mode} onValueChange={(value) => setMode(value as WorkflowCardMode)}>
              <TabsList className="w-full">
                <TabsTrigger value="STANDARD" className="flex-1">Standard</TabsTrigger>
                <TabsTrigger value="CONDENSED" className="flex-1">Condensed</TabsTrigger>
              </TabsList>

              <TabsContent value={mode} className="space-y-5">
                {groupedFields.map(([group, fields]) => (
                  <section key={group} className="space-y-2">
                    <h4 className="text-sm font-semibold text-foreground">{group}</h4>
                    <div className="space-y-2 rounded-lg border p-3">
                      {fields.map((field) => {
                        const checked = visibleFields.includes(field.key)
                        return (
                          <div key={field.key} className="flex items-center justify-between gap-3 rounded-md px-2 py-2 hover:bg-muted">
                            <div>
                              <Label htmlFor={`wf-field-${field.key}`} className="text-sm font-medium">
                                {field.label}
                              </Label>
                              <p className="text-xs text-muted-foreground">{field.key}</p>
                            </div>
                            <Switch
                              id={`wf-field-${field.key}`}
                              checked={checked}
                              onCheckedChange={(next) => {
                                setVisibleFields((prev) => {
                                  if (next) return prev.includes(field.key) ? prev : [...prev, field.key]
                                  return prev.filter((key) => key !== field.key)
                                })
                                setFieldOrder((prev) => (prev.includes(field.key) ? prev : [...prev, field.key]))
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
          </div>

          <div className="hidden min-h-[360px] flex-col bg-muted/60 p-6 md:flex">
            <div className="mb-3">
              <h4 className="text-sm font-semibold text-foreground">Preview</h4>
              <p className="text-xs text-muted-foreground">Vista previa con una OT real si hay datos disponibles.</p>
            </div>
            <div className="flex-1 overflow-auto rounded-xl border border-dashed bg-background p-4">
              {previewCard && previewPrefs ? (
                <WorkOrderWorkflowCard card={previewCard} prefs={previewPrefs} />
              ) : (
                <div className="rounded-md border bg-card p-4 text-sm text-muted-foreground">No hay una OT disponible para preview.</div>
              )}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => void onReset()} disabled={isSaving || isResetting}>
            {isResetting ? 'Reseteando...' : 'Reset to default'}
          </Button>
          <Button
            type="button"
            onClick={() => void onSave({ mode, visibleFields, fieldOrder })}
            disabled={!canSave}
          >
            {isSaving ? 'Guardando...' : 'Guardar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
