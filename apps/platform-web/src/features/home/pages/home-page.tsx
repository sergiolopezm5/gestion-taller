import { PageContainer } from '@/shared/ui/page-container'
import { EmptyState } from '@/shared/ui/states'

export function HomePage() {
  return (
    <PageContainer>
      <h1 className="mb-4 text-xl font-semibold tracking-tight">Inicio</h1>
      <EmptyState title="Aún no hay datos" subtitle="Cuando haya talleres y actividad, aparecerán aquí." />
    </PageContainer>
  )
}
