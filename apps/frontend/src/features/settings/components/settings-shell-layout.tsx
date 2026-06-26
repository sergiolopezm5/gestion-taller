import type { ReactNode } from 'react'
import { Outlet } from 'react-router-dom'
import { SettingsSidebar } from '@/features/settings/components/settings-sidebar'
import { PageContainer } from '@/shared/ui/page-container'

export function SettingsShellLayout({
  children,
}: {
  children?: ReactNode
}) {
  return (
    <div className="min-h-full md:grid md:grid-cols-[260px_minmax(0,1fr)]">
      <SettingsSidebar className="border-b md:sticky md:top-0 md:h-[calc(100dvh-4rem)] md:overflow-y-auto md:border-b-0 md:border-r" />

      <div className="min-w-0">
        <PageContainer className="space-y-5">
          <header className="hidden space-y-1 md:block">
            <h1 className="text-2xl font-semibold">Settings del taller</h1>
            <p className="text-sm text-muted-foreground">
              Configura agenda, inventario y plantillas reutilizables del taller.
            </p>
          </header>
          <section className="min-w-0">{children ?? <Outlet />}</section>
        </PageContainer>
      </div>
    </div>
  )
}
