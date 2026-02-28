import { useEffect, useRef, useState } from 'react'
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
  const scrollContainerRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' })
  }, [location.pathname, location.search])

  return (
    <div className="min-h-screen h-dvh overflow-hidden bg-app text-slate-900">
      <DesktopSidebar
        collapsed={collapsed}
        onToggle={() => setCollapsed((prev) => !prev)}
        userRole={user?.role}
      />
      <MobileSidebar open={mobileOpen} onOpenChange={setMobileOpen} userRole={user?.role} />

      <div
        className={cn(
          'min-h-screen h-dvh min-w-0 overflow-hidden transition-[margin] duration-300 ease-in-out md:flex md:flex-col',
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

        <main ref={scrollContainerRef} className="flex-1 min-h-0 min-w-0 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
