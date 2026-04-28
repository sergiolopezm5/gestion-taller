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
    <PageContainer className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </header>

      <div className="grid gap-5 xl:grid-cols-[240px_minmax(0,1fr)] xl:items-start">
        <aside className="scrollbar-hide -mx-1 overflow-x-auto rounded-2xl border bg-card p-3 shadow-sm xl:mx-0 xl:overflow-x-visible xl:sticky xl:top-4">{subnav}</aside>
        <section className="min-w-0">{children ?? <Outlet />}</section>
      </div>
    </PageContainer>
  )
}
