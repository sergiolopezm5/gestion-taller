import {
  ChevronDown,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Wrench,
} from "lucide-react";
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import BadgeNumber from "@/components/ui/badge-number";
import { AssistantSidebarButton } from "@/features/assistant/components/assistant-mic-button";
import {
  useAssistantEnabled,
  usePendingApprovalCount,
} from "@/features/assistant/hooks/use-assistant";
import { hasRequiredRole, isAdminLike } from "@/features/auth/lib/permissions";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/features/auth/model/types";
import { useTenantBranding } from "@/features/settings/hooks/use-tenant-branding";
import { RunningTimerIcon } from "@/features/timeEntries/components/running-timer-icon";
import {
  APP_NAV_ITEMS,
  SETTINGS_NAV_ITEM,
  type SidebarNavChild,
  type SidebarNavItem,
} from "@/shared/ui/app-shell/navigation";

function Brand({ collapsed }: { collapsed: boolean }) {
  const { logoUrl } = useTenantBranding();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  // Si el logo no carga (p. ej. bloqueado en desarrollo), se vuelve al icono de siempre.
  const visibleLogoUrl = logoUrl && logoUrl !== failedUrl ? logoUrl : null;

  return (
    <div
      className={cn(
        "flex h-[62px] shrink-0 items-center border-b px-3",
        collapsed ? "justify-center px-0" : "justify-start",
      )}
    >
      {visibleLogoUrl ? (
        <img
          src={visibleLogoUrl}
          alt=""
          className="h-9 w-9 shrink-0 object-contain"
          onError={() => setFailedUrl(visibleLogoUrl)}
        />
      ) : (
        <div className="grid h-9 w-9 place-items-center rounded-control bg-brand text-brand-foreground shadow-control">
          <Wrench className="h-5 w-5" />
        </div>
      )}
      {!collapsed ? (
        <span className="ml-3 text-sm font-semibold tracking-tight">
          Gestión Taller
        </span>
      ) : null}
    </div>
  );
}

function NavItems({
  collapsed,
  onNavigate,
  userRole,
  hasActiveTimer,
}: {
  collapsed: boolean;
  onNavigate?: () => void;
  userRole?: UserRole;
  hasActiveTimer?: boolean;
}) {
  const { pathname } = useLocation();
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(
    {},
  );
  const assistantEnabled = useAssistantEnabled();
  // Contador de órdenes por aprobar: solo ADMIN y SUPERADMIN, y con el asistente activo.
  const pendingApprovals =
    usePendingApprovalCount(assistantEnabled && isAdminLike(userRole)).data ?? 0;

  const toggleGroup = (item: SidebarNavItem) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [item.to]: !prev[item.to],
    }));
  };

  const renderChildLink = (item: SidebarNavChild, parentTo: string) => {
    const childIsActive =
      pathname === item.to || pathname.startsWith(`${item.to}/`);

    return (
      <Link
        key={item.to}
        to={item.to}
        onClick={() => {
          setExpandedGroups((prev) => ({ ...prev, [parentTo]: true }));
          onNavigate?.();
        }}
        className={cn(
          "flex min-h-11 items-center rounded-control px-3 py-2 text-sm transition-colors lg:min-h-[30px]",
          childIsActive
            ? "bg-muted font-medium text-foreground"
            : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
        )}
      >
        {item.label}
      </Link>
    );
  };

  return (
    <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
      {APP_NAV_ITEMS.filter(
        (item) =>
          (!item.requiresAssistant || assistantEnabled) &&
          (!item.requiredRoles || hasRequiredRole(userRole, item.requiredRoles)),
      ).map((item) => {
        const Icon = item.icon;
        const showRunningTimer =
          item.to === "/time-tracking" && hasActiveTimer;
        const pendingCount = item.to === "/asistente" ? pendingApprovals : 0;
        const hasChildren = Boolean(item.children?.length);
        const isActive =
          pathname === item.to || pathname.startsWith(`${item.to}/`);
        const hasManualExpandedState = expandedGroups[item.to] != null;
        const isExpanded = collapsed
          ? false
          : hasChildren
            ? hasManualExpandedState
              ? expandedGroups[item.to]
              : isActive
            : false;

        return (
          <div key={item.to} className="space-y-1">
            <div
              className={cn(
                "group flex min-h-11 items-center rounded-control text-sm font-medium transition-colors lg:min-h-[38px]",
                isActive
                  ? "bg-muted text-foreground"
                  : "text-foreground/80 hover:bg-muted/70",
              )}
            >
              <Link
                to={item.to}
                onClick={() => {
                  if (hasChildren) {
                    setExpandedGroups((prev) => ({ ...prev, [item.to]: true }));
                  }
                  onNavigate?.();
                }}
                className={cn(
                  "flex min-w-0 flex-1 items-center",
                  collapsed ? "justify-center px-0" : "gap-3 px-3",
                )}
                title={collapsed ? item.label : undefined}
              >
                {showRunningTimer ? (
                  <RunningTimerIcon
                    className="h-4 w-4 shrink-0"
                    monochrome={isActive}
                  />
                ) : (
                  <span className="relative shrink-0">
                    <Icon className="h-4 w-4" />
                    {collapsed && pendingCount > 0 ? (
                      <span
                        className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-cta"
                        aria-hidden="true"
                      />
                    ) : null}
                  </span>
                )}
                {!collapsed ? (
                  <span className="truncate">{item.label}</span>
                ) : null}
                {!collapsed && pendingCount > 0 ? (
                  <span
                    className="ml-auto"
                    aria-label={`${pendingCount} por aprobar`}
                  >
                    {BadgeNumber(pendingCount)}
                  </span>
                ) : null}
              </Link>

              {!collapsed && hasChildren ? (
                <button
                  type="button"
                  onClick={() => toggleGroup(item)}
                  className={cn(
                    "mr-1 grid h-9 w-9 shrink-0 place-items-center rounded-control transition-colors hover:bg-background/80 lg:h-[30px] lg:w-[30px]",
                  )}
                  aria-label={
                    isExpanded
                      ? `Colapsar ${item.label}`
                      : `Expandir ${item.label}`
                  }
                  aria-expanded={isExpanded}
                >
                  {isExpanded ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                </button>
              ) : null}
            </div>

            {!collapsed && hasChildren && isExpanded ? (
              <div className="ml-5 border-l border-border pl-3">
                {item.children
                  ?.filter(
                    (child) =>
                      !child.requiredRoles ||
                      hasRequiredRole(userRole, child.requiredRoles),
                  )
                  .map((child) => renderChildLink(child, item.to))}
              </div>
            ) : null}
          </div>
        );
      })}
    </nav>
  );
}

function SettingsNavItem({
  collapsed,
  onNavigate,
}: {
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const { pathname } = useLocation();
  const Icon = SETTINGS_NAV_ITEM.icon;
  const isActive =
    pathname === SETTINGS_NAV_ITEM.to ||
    pathname.startsWith(`${SETTINGS_NAV_ITEM.to}/`);

  return (
    <Link
      to={SETTINGS_NAV_ITEM.to}
      onClick={onNavigate}
      className={cn(
        "group flex min-h-11 items-center rounded-control px-3 text-sm font-medium transition-colors lg:min-h-[38px]",
        collapsed ? "justify-center px-0" : "gap-3",
        isActive
          ? "bg-muted text-foreground"
          : "text-foreground/80 hover:bg-muted/70",
      )}
      title={collapsed ? SETTINGS_NAV_ITEM.label : undefined}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!collapsed ? (
        <span className="truncate">{SETTINGS_NAV_ITEM.label}</span>
      ) : null}
    </Link>
  );
}

export function DesktopSidebar({
  collapsed,
  onToggle,
  userRole,
  hasActiveTimer,
}: {
  collapsed: boolean;
  onToggle: () => void;
  userRole?: UserRole;
  hasActiveTimer?: boolean;
}) {
  const canSeeSettings = Boolean(
    !SETTINGS_NAV_ITEM.requiredRoles ||
    hasRequiredRole(userRole, SETTINGS_NAV_ITEM.requiredRoles),
  );

  return (
    <aside
      className={cn(
        "relative z-30 hidden shrink-0 border-r bg-sidebar lg:flex lg:flex-col",
        "transition-[width] duration-300 ease-in-out",
        collapsed ? "w-[62px]" : "w-[260px]",
      )}
    >
      <Brand collapsed={collapsed} />
      <div className="px-2 pt-2">
        <AssistantSidebarButton collapsed={collapsed} className="mb-0" />
      </div>
      <NavItems
        collapsed={collapsed}
        userRole={userRole}
        hasActiveTimer={hasActiveTimer}
      />
      <div
        className={cn(
          "border-t p-2 space-y-1",
          collapsed ? "flex flex-col items-center" : "",
        )}
      >
        {canSeeSettings ? <SettingsNavItem collapsed={collapsed} /> : null}
        <Button
          variant="ghost"
          size={collapsed ? "icon" : "sm"}
          onClick={onToggle}
          className={cn(collapsed ? "" : "w-full justify-start gap-3")}
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
          {!collapsed ? "Colapsar menú" : null}
        </Button>
      </div>
    </aside>
  );
}

export function MobileSidebar({
  open,
  onOpenChange,
  userRole,
  hasActiveTimer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userRole?: UserRole;
  hasActiveTimer?: boolean;
}) {
  const canSeeSettings = Boolean(
    !SETTINGS_NAV_ITEM.requiredRoles ||
    hasRequiredRole(userRole, SETTINGS_NAV_ITEM.requiredRoles),
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" closeOnOutside className="w-[min(86vw,260px)] bg-sidebar p-0 lg:hidden">
        <SheetHeader className="sr-only">
          <SheetTitle>Navegación principal</SheetTitle>
          <SheetDescription>
            Selecciona una sección del sistema.
          </SheetDescription>
        </SheetHeader>
        <div className="flex h-full flex-col">
          <Brand collapsed={false} />
          {/* Entre md y lg no hay barra inferior ni sidebar fijo: el micrófono vive aquí. En móvil lo da la barra. */}
          <div className="hidden px-2 pt-2 md:block">
            <AssistantSidebarButton collapsed={false} className="mb-0" onOpened={() => onOpenChange(false)} />
          </div>
          <NavItems
            collapsed={false}
            onNavigate={() => onOpenChange(false)}
            userRole={userRole}
            hasActiveTimer={hasActiveTimer}
          />
          <div className="border-t p-2">
            {canSeeSettings ? (
              <SettingsNavItem
                collapsed={false}
                onNavigate={() => onOpenChange(false)}
              />
            ) : null}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
