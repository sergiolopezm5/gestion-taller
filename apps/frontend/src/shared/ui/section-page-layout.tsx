import { Outlet } from 'react-router-dom'
import { PageContainer } from '@/shared/ui/page-container'

export function SectionPageLayout() {
  return (
    <PageContainer className="space-y-5">
      <section className="min-w-0">
        <Outlet />
      </section>
    </PageContainer>
  )
}
