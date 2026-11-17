import { EllipsisVertical, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export function InspectionItemActionsMenu({
  onReset,
  completedAt,
  completedBy,
  disabled,
}: {
  onReset: () => void
  completedAt?: string | null
  completedBy?: { id: string; name: string } | null
  disabled?: boolean
}) {
  const completedDate = completedAt
    ? new Date(completedAt).toLocaleString('es-ES', {
        dateStyle: 'short',
        timeStyle: 'short',
      })
    : null

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          disabled={disabled}
          className="h-11 w-11 lg:h-[30px] lg:w-[30px]"
        >
          <EllipsisVertical className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="max-w-64 whitespace-normal text-xs font-normal text-muted-foreground">
          {completedBy && completedDate ? (
            <span className="space-y-0.5">
              <span className="block">Completado por {completedBy.name}</span>
              <span className="block">{completedDate}</span>
            </span>
          ) : (
            'Sin completar'
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onReset}>
          <RotateCcw className="mr-2 h-4 w-4" />
          Reset
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
