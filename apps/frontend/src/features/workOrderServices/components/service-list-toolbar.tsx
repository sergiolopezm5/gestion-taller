import type { ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { WorkOrderTabToolbar } from '@/features/workOrders/components/work-order-tab-toolbar'

export function ServiceListToolbar({
  search,
  onSearchChange,
  onCreateEmpty,
  onOpenTemplatePicker,
  canUseTemplates = true,
  showSearch = true,
  footer,
}: {
  search: string
  onSearchChange: (value: string) => void
  onCreateEmpty: () => void
  onOpenTemplatePicker: () => void
  canUseTemplates?: boolean
  /** El buscador solo se ofrece con 2 o más servicios. */
  showSearch?: boolean
  footer?: ReactNode
}) {
  const action = canUseTemplates ? (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button className="h-11 w-11 shrink-0 px-0 lg:h-[30px] lg:w-auto lg:px-3">
          <Plus className="h-4 w-4" />
          <span className="hidden md:inline">Nuevo servicio</span>
          <span className="sr-only md:hidden">Nuevo servicio</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={onCreateEmpty}>Nuevo servicio</DropdownMenuItem>
        <DropdownMenuItem onClick={onOpenTemplatePicker}>
          Añadir servicio predeterminado
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ) : (
    <Button
      onClick={onCreateEmpty}
      className="h-11 w-11 shrink-0 px-0 lg:h-[30px] lg:w-auto lg:px-3"
    >
      <Plus className="h-4 w-4" />
      <span className="hidden md:inline">Nuevo servicio</span>
      <span className="sr-only md:hidden">Nuevo servicio</span>
    </Button>
  )

  return (
    <WorkOrderTabToolbar
      search={search}
      onSearchChange={onSearchChange}
      placeholder="Buscar servicios..."
      action={action}
      showSearch={showSearch}
      footer={footer}
    />
  )
}
