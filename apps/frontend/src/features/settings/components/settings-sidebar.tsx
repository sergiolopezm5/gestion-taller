import { SettingsSubnav } from '@/features/settings/components/settings-subnav'
import { cn } from '@/lib/utils'

export function SettingsSidebar({
  className,
}: {
  className?: string
}) {
  return (
    <aside className={cn('bg-white', className)}>
      <SettingsSubnav />
    </aside>
  )
}
