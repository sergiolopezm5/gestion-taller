import { useEffect, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/features/auth/model/auth-store'
import { DesktopSidebar, MobileSidebar } from '@/shared/ui/app-shell/sidebar'
import { MobileBottomNav } from '@/shared/ui/app-shell/mobile-bottom-nav'
import { MobileCreateActionsProvider } from '@/shared/ui/app-shell/mobile-create-actions'
import { MobileDetailTopbarProvider } from '@/shared/ui/app-shell/mobile-detail-topbar'
import { AssistantProvider } from '@/features/assistant/components/assistant-provider'
import { ToastProvider } from '@/shared/ui/toast'
import { AppUpdateNotice } from '@/shared/ui/app-update-notice'
import { Topbar } from '@/shared/ui/app-shell/topbar'
import { useCreateIntentGuard } from '@/shared/hooks/use-create-intent'
import { useMyActiveTimeEntry } from '@/features/timeEntries/hooks/use-my-active-time-entry'
import { usePushResync } from '@/shared/pwa/use-push-resync'
import { useServiceWorkerNavigate } from '@/shared/pwa/use-sw-navigate'

export function PrivateLayout() {
  useCreateIntentGuard()
  const location = useLocation()
  const { token, user, logout } = useAuth()
  const { activeEntry } = useMyActiveTimeEntry()
  usePushResync(user?.userId)
  useServiceWorkerNavigate()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const scrollContainerRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' })
  }, [location.pathname, location.search])

  return (
    <ToastProvider>
      <AppUpdateNotice />
      <AssistantProvider>
        <MobileCreateActionsProvider>
          <MobileDetailTopbarProvider>
            <div className="flex h-dvh min-h-0 min-w-0 overflow-hidden bg-background text-foreground">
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

              <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                <Topbar
                  pathname={location.pathname}
                  token={token}
                  user={user}
                  onOpenMobileMenu={() => setMobileOpen(true)}
                  onLogout={() => void logout()}
                />

                <main
                  ref={scrollContainerRef}
                  className="mobile-app-content min-h-0 min-w-0 flex-1 overflow-y-auto md:pb-0"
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
      </AssistantProvider>
    </ToastProvider>
  )
}
