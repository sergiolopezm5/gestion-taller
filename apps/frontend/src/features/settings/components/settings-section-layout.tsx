import { SettingsSubnav } from '@/features/settings/components/settings-subnav'
import { SectionWithSubnavLayout } from '@/shared/ui/section-with-subnav-layout'
import type { ReactNode } from 'react'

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
    <SectionWithSubnavLayout title={title} description={description} subnav={<SettingsSubnav />}>
      {children}
    </SectionWithSubnavLayout>
  )
}
