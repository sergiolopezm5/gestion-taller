import type { ReactNode } from 'react'
import { Outlet } from 'react-router-dom'
import { PageContainer } from '@/shared/ui/page-container'

export function SectionWithSubnavLayout({
  title,
  description,
  subnav,
  children,
}: {
  title: string
  description: string
  subnav: ReactNode
  children?: ReactNode
}) {
  return (
    <PageContainer className="space-y-4">
      <span className="sr-only">{title}. {description}</span>
      <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)] lg:items-start">
        <aside className="scrollbar-hide sticky top-0 z-10 -mx-3 overflow-x-auto border-b bg-background/95 px-3 py-2 backdrop-blur lg:mx-0 lg:top-4 lg:overflow-x-visible lg:border-b-0 lg:border-r lg:bg-transparent lg:px-0 lg:py-1 lg:pr-4 lg:backdrop-blur-none">{subnav}</aside>
        <section className="min-w-0">{children ?? <Outlet />}</section>
      </div>
    </PageContainer>
  )
}
