import { useEffect, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/features/auth/model/auth-store'
import { DesktopSidebar, MobileSidebar } from '@/shared/ui/app-shell/sidebar'
import { MobileBottomNav } from '@/shared/ui/app-shell/mobile-bottom-nav'
import { MobileCreateActionsProvider } from '@/shared/ui/app-shell/mobile-create-actions'
import { MobileDetailTopbarProvider } from '@/shared/ui/app-shell/mobile-detail-topbar'
import { Topbar } from '@/shared/ui/app-shell/topbar'
import { cn } from '@/lib/utils'
import { useCreateIntentGuard } from '@/shared/hooks/use-create-intent'
import { useMyActiveTimeEntry } from '@/features/timeEntries/hooks/use-my-active-time-entry'

export function PrivateLayout() {
  useCreateIntentGuard()
  const location = useLocation()
  const { token, user, logout } = useAuth()
  const { activeEntry } = useMyActiveTimeEntry()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const scrollContainerRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' })
  }, [location.pathname, location.search])

  return (
    <MobileCreateActionsProvider>
      <MobileDetailTopbarProvider>
        <div className="min-h-dvh bg-app text-foreground md:h-dvh md:overflow-hidden">
          <DesktopSidebar
            collapsed={collapsed}
            onToggle={() => setCollapsed((prev) => !prev)}
            userRole={user?.role}
            hasActiveTimer={Boolean(activeEntry)}
          />
          <MobileSidebar
            open={mobileOpen}
            onOpenChange={setMobileOpen}
            userRole={user?.role}
            hasActiveTimer={Boolean(activeEntry)}
          />

          <div
            className={cn(
              'flex min-h-dvh min-w-0 flex-col transition-[margin] duration-300 ease-in-out md:h-dvh md:overflow-hidden',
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

            <main
              ref={scrollContainerRef}
              className="mobile-app-content flex-1 min-h-0 min-w-0 overflow-y-auto md:pb-0"
            >
              <Outlet />
            </main>
          </div>

          <MobileBottomNav
            userRole={user?.role}
            onOpenMenu={() => setMobileOpen(true)}
            hasActiveTimer={Boolean(activeEntry)}
          />
        </div>
      </MobileDetailTopbarProvider>
    </MobileCreateActionsProvider>
  )
}
