import { useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/features/auth/model/auth-store'
import { DesktopSidebar, MobileSidebar } from '@/shared/ui/app-shell/sidebar'
import { Topbar } from '@/shared/ui/app-shell/topbar'
import { cn } from '@/lib/utils'

export function PrivateLayout() {
  const location = useLocation()
  const { token, user, logout } = useAuth()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <div className="min-h-screen bg-app text-slate-900">
      <DesktopSidebar
        collapsed={collapsed}
        onToggle={() => setCollapsed((prev) => !prev)}
        userRole={user?.role}
      />
      <MobileSidebar open={mobileOpen} onOpenChange={setMobileOpen} userRole={user?.role} />

      <div
        className={cn(
          'min-h-screen transition-[margin] duration-300 ease-in-out',
          collapsed ? 'md:ml-[72px]' : 'md:ml-[248px]',
        )}
      >
        <Topbar
          pathname={location.pathname}
          token={token}
          user={user}
          onOpenMobileMenu={() => setMobileOpen(true)}
          onLogout={logout}
        />

        <main className="px-4 py-4 md:px-6 md:py-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
