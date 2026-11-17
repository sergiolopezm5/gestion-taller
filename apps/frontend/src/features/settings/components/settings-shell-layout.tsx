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
    <div className="min-h-full lg:grid lg:grid-cols-[220px_minmax(0,1fr)]">
      <SettingsSidebar className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur lg:h-[calc(100dvh-3.875rem)] lg:overflow-y-auto lg:border-b-0 lg:border-r lg:bg-background lg:backdrop-blur-none" />

      <div className="min-w-0">
        <PageContainer className="space-y-4">
          <section className="min-w-0">{children ?? <Outlet />}</section>
        </PageContainer>
      </div>
    </div>
  )
}
