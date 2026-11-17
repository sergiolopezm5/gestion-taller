import { Search } from 'lucide-react'
import { ListPageHeader } from '@/shared/ui/list-page-header'
import { EmptyState } from '@/shared/ui/states'

export function DocumentPlaceholder({
  title,
  description,
}: {
  title: string
  description: string
}) {
  return (
    <div className="space-y-4">
      <ListPageHeader title={title} description={description} />
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 md:max-w-xs md:flex-none">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              disabled
              placeholder="Buscar..."
              className="h-11 w-full cursor-not-allowed rounded-control border bg-muted/40 pl-8 pr-3 text-base lg:h-[30px] lg:text-sm"
            />
          </div>
        </div>
        <EmptyState
          title="Próximamente"
          subtitle={`${title} estará disponible en una próxima versión.`}
        />
      </div>
    </div>
  )
}
