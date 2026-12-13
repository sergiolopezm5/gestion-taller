import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu'
import type { MoveTarget } from '@/features/workOrderServices/lib/service-labels'

/** Entradas del ⋮ de una línea (vista agrupada): Editar, Mover a… y Eliminar. */
export function LineMenuItems({
  targets,
  onEdit,
  onMove,
  onDelete,
}: {
  targets: MoveTarget[]
  onEdit: () => void
  onMove: (serviceId: string | null) => void
  onDelete: () => void
}) {
  return (
    <>
      <DropdownMenuItem onSelect={onEdit}>Editar</DropdownMenuItem>
      {targets.length > 0 ? (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Mover a…</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {targets.map((target) => (
              <DropdownMenuItem key={target.id ?? 'general'} onSelect={() => onMove(target.id)}>
                {target.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      ) : null}
      <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={onDelete}>
        Eliminar…
      </DropdownMenuItem>
    </>
  )
}
