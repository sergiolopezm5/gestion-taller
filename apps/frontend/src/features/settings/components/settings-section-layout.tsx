import type { ReactNode } from 'react'
import { SettingsShellLayout } from '@/features/settings/components/settings-shell-layout'

export function SettingsSectionLayout({
  children,
}: {
  children?: ReactNode
}) {
  return <SettingsShellLayout>{children}</SettingsShellLayout>
}
