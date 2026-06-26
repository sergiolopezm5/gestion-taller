import { useMemo, useState } from 'react'
import { Plus, Pencil, Trash2, MoreVertical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import type { WorkflowColumn } from '@/features/workflow/model/types'
import { useIsMobile } from '@/shared/hooks/use-is-mobile'
import { useAppAlert } from '@/shared/ui/use-app-alert'

type WorkflowColumnsDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  columns: WorkflowColumn[]
  onCreateColumn: (payload: { name: string }) => Promise<void> | void
  onRenameColumn: (columnId: string, payload: { name: string }) => Promise<void> | void
  onDeleteColumn: (columnId: string) => Promise<void> | void
  isCreating?: boolean
  deletingColumnId?: string | null
  renamingColumnId?: string | null
  errorMessage?: string | null
}

export function WorkflowColumnsDialog({
  open,
  onOpenChange,
  columns,
  onCreateColumn,
  onRenameColumn,
  onDeleteColumn,
  isCreating = false,
  deletingColumnId = null,
  renamingColumnId = null,
  errorMessage = null,
}: WorkflowColumnsDialogProps) {
  const { confirm } = useAppAlert()
  const isMobile = useIsMobile()
  const [newColumnName, setNewColumnName] = useState('')
  const [editingColumnId, setEditingColumnId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setNewColumnName('')
      setEditingColumnId(null)
      setEditingName('')
    }
    onOpenChange(nextOpen)
  }

  const orderedColumns = useMemo(
    () => [...columns].sort((a, b) => a.position - b.position),
    [columns],
  )

  const body = (
    <div className="space-y-5">
      <section className="rounded-xl border bg-slate-50/70 p-3 md:p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <Input
            value={newColumnName}
            onChange={(event) => setNewColumnName(event.target.value)}
            placeholder="Nombre de la nueva columna"
            className="md:flex-1"
          />
          <Button
            type="button"
            onClick={() => {
              const trimmed = newColumnName.trim()
              if (!trimmed) return
              void onCreateColumn({ name: trimmed })
              setNewColumnName('')
            }}
            disabled={!newColumnName.trim() || isCreating}
          >
            <Plus className="mr-2 h-4 w-4" />
            {isCreating ? 'Añadiendo...' : 'Añadir columna'}
          </Button>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="hidden grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 border-b bg-slate-50/60 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground md:grid">
          <span>Columna</span>
          <span className="text-center">OT</span>
          <span className="text-right">Acciones</span>
        </div>

        <div className="divide-y">
          {orderedColumns.map((column) => {
            const isEditing = editingColumnId === column.id
            const isRenaming = renamingColumnId === column.id
            const isDeleting = deletingColumnId === column.id

            return (
              <div key={column.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-3 md:grid-cols-[minmax(0,1fr)_auto_auto] md:gap-3 md:px-4">
                <div className="min-w-0">
                  {isEditing ? (
                    <div className="flex flex-col gap-2 md:flex-row md:items-center">
                      <Input
                        autoFocus
                        value={editingName}
                        onChange={(event) => setEditingName(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') {
                            setEditingColumnId(null)
                            setEditingName('')
                          }
                          if (event.key === 'Enter') {
                            event.preventDefault()
                            const trimmed = editingName.trim()
                            if (!trimmed || trimmed === column.name) {
                              setEditingColumnId(null)
                              return
                            }
                            void onRenameColumn(column.id, { name: trimmed })
                            setEditingColumnId(null)
                            setEditingName('')
                          }
                        }}
                      />
                      <div className="flex gap-2 md:contents">
                        <Button
                          type="button"
                          size="sm"
                          className="flex-1 md:flex-none"
                          onClick={() => {
                            const trimmed = editingName.trim()
                            if (!trimmed || trimmed === column.name) {
                              setEditingColumnId(null)
                              return
                            }
                            void onRenameColumn(column.id, { name: trimmed })
                            setEditingColumnId(null)
                            setEditingName('')
                          }}
                          disabled={!editingName.trim() || isRenaming}
                        >
                          {isRenaming ? '...' : 'Guardar'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="flex-1 md:flex-none"
                          onClick={() => {
                            setEditingColumnId(null)
                            setEditingName('')
                          }}
                        >
                          Cancelar
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <p className="truncate text-sm font-medium text-slate-900">{column.name}</p>
                      <p className="text-xs text-muted-foreground">
                        Posición {column.position + 1}
                        <span className="md:hidden"> · {column.count ?? 0} OT</span>
                      </p>
                    </div>
                  )}
                </div>

                <div className="hidden justify-self-center md:block">
                  <span className="inline-flex min-w-8 items-center justify-center rounded-full border bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                    {column.count ?? 0}
                  </span>
                </div>

                <div className="justify-self-end">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" size="icon" variant="ghost" disabled={isRenaming || isDeleting}>
                        <MoreVertical className="h-4 w-4" />
                        <span className="sr-only">Acciones de columna</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onClick={() => {
                          setEditingColumnId(column.id)
                          setEditingName(column.name)
                        }}
                      >
                        <Pencil className="mr-2 h-4 w-4" />
                        Renombrar
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="text-destructive focus:text-destructive"
                        onClick={async () => {
                          const shouldDelete = await confirm({
                            tone: 'danger',
                            title: 'Eliminar columna',
                            description: `¿Eliminar la columna "${column.name}"?`,
                            confirmAction: { label: 'Eliminar', variant: 'destructive' },
                          })
                          if (!shouldDelete) return
                          void onDeleteColumn(column.id)
                        }}
                      >
                        <Trash2 className="mr-2 h-4 w-4" />
                        {isDeleting ? 'Eliminando...' : 'Eliminar'}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            )
          })}

          {orderedColumns.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">No hay columnas configuradas.</div>
          ) : null}
        </div>
      </section>

      {errorMessage ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {errorMessage}
        </div>
      ) : null}
    </div>
  )

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={handleOpenChange}>
        <DrawerContent>
          <DrawerHeader className="shrink-0">
            <DrawerTitle>Modificar columnas</DrawerTitle>
            <DrawerDescription>
              Añade, renombra o elimina columnas del workflow. El renombrado mantiene las OT vinculadas.
            </DrawerDescription>
          </DrawerHeader>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 [-webkit-overflow-scrolling:touch]">
            {body}
          </div>
          <DrawerFooter>
            <DrawerClose asChild>
              <Button type="button" variant="outline">Cerrar</Button>
            </DrawerClose>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-hidden p-0">
        <DialogHeader>
          <DialogTitle>Modificar columnas</DialogTitle>
          <DialogDescription>
            Añade, renombra o elimina columnas del workflow. El renombrado mantiene las OT vinculadas.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[calc(90vh-150px)] overflow-y-auto px-6 py-5">{body}</div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
            Cerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
