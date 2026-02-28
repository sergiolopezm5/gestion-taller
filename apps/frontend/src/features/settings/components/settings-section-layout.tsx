import type { ReactNode } from 'react'
import { Outlet } from 'react-router-dom'
import { PageContainer } from '@/shared/ui/page-container'
import { SettingsSubnav } from '@/features/settings/components/settings-subnav'

export function SettingsSectionLayout({
  children,
  title = 'Settings del taller',
  description = 'Configura agenda, inventario y plantillas reutilizables del taller.',
}: {
  children?: ReactNode
  title?: string
  description?: string
}) {
  return (
    <PageContainer className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </header>

      <div className="grid gap-5 xl:grid-cols-[240px_minmax(0,1fr)] xl:items-start">
        <aside className="rounded-2xl border bg-white p-3 shadow-sm xl:sticky xl:top-4">
          <SettingsSubnav />
        </aside>
        <section className="min-w-0">
          {children ?? <Outlet />}
        </section>
      </div>
    </PageContainer>
  )
}
