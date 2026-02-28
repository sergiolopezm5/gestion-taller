import { Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'

export function ServiceListToolbar({
  search,
  onSearchChange,
  onCreateEmpty,
  onOpenTemplatePicker,
  canUseTemplates = true,
}: {
  search: string
  onSearchChange: (value: string) => void
  onCreateEmpty: () => void
  onOpenTemplatePicker: () => void
  canUseTemplates?: boolean
}) {
  return (
    <div className="rounded-2xl border bg-white p-3 shadow-sm">
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Buscar servicios..."
            className="pl-9"
          />
        </div>
        {canUseTemplates ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button>
                <Plus className="h-4 w-4" />
                Nuevo servicio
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
          <Button onClick={onCreateEmpty}>
            <Plus className="h-4 w-4" />
            Nuevo servicio
          </Button>
        )}
      </div>
    </div>
  )
}
