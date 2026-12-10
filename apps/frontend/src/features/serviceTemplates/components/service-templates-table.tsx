import { EllipsisVertical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { formatCurrency, formatMinutes } from '@/shared/lib/format'
import {
  calculateTemplateEstimatedMinutes,
  calculateTemplateEstimatedTotal,
} from '@/features/serviceTemplates/lib/template-calculations'
import type { ServiceTemplate } from '@/features/serviceTemplates/model/types'

export function ServiceTemplatesTable({
  templates,
  onEdit,
  onDuplicate,
  onArchiveToggle,
  onDelete,
}: {
  templates: ServiceTemplate[]
  onEdit: (template: ServiceTemplate) => void
  onDuplicate: (template: ServiceTemplate) => void
  onArchiveToggle: (template: ServiceTemplate) => void
  onDelete: (template: ServiceTemplate) => void
}) {
  return (
    <div className="overflow-hidden rounded-2xl border bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y">
          <thead className="bg-slate-50">
            <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="px-4 py-3 font-medium">Nombre</th>
              <th className="px-4 py-3 font-medium">Items</th>
              <th className="px-4 py-3 font-medium">Tiempo</th>
              <th className="px-4 py-3 font-medium">Total</th>
              <th className="px-4 py-3 font-medium">Estado</th>
              <th className="px-4 py-3 font-medium text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {templates.map((template) => {
              const itemCount = (template.labors?.length ?? 0) + (template.parts?.length ?? 0)
              const minutes = calculateTemplateEstimatedMinutes(template)
              const total = calculateTemplateEstimatedTotal(template)

              return (
                <tr key={template.id}>
                  <td className="px-4 py-3 align-top">
                    <p className="text-sm font-semibold text-slate-900">{template.name}</p>
                    <p className="mt-1 max-w-[420px] truncate text-xs text-muted-foreground">
                      {template.description || 'Sin descripción'}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-700">{itemCount}</td>
                  <td className="px-4 py-3 text-sm text-slate-700">
                    {minutes > 0 ? formatMinutes(minutes) : '-'}
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-700">
                    {total == null ? 'Sin precio' : formatCurrency(total)}
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
                      {template.isArchived ? 'Archivado' : 'Activo'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon">
                          <EllipsisVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => onEdit(template)}>Editar</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => onDuplicate(template)}>Duplicar</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => onArchiveToggle(template)}>
                          {template.isArchived ? 'Desarchivar' : 'Archivar'}
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => onDelete(template)} className="text-red-600">
                          Eliminar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
