import { useAuth } from "@/features/auth/model/auth-store";
import { hasRequiredRole } from "@/features/auth/lib/permissions";
import { NavLink } from "react-router-dom";
import { SETTINGS_NAV_GROUPS } from "@/shared/ui/app-shell/navigation";
import { cn } from "@/lib/utils";

export function SettingsSubnav() {
  const { user } = useAuth();
  const visibleGroups = SETTINGS_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) =>
        !item.requiredRoles ||
        hasRequiredRole(user?.role, item.requiredRoles),
    ),
  })).filter((group) => group.items.length > 0);

  return (
    <>
      <nav className="scrollbar-hide flex gap-2 overflow-x-auto px-3 py-2 md:hidden">
        {visibleGroups.flatMap((group) => group.items).map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              cn(
                "flex min-h-11 shrink-0 touch-manipulation items-center rounded-lg px-3 text-sm font-medium",
                isActive
                  ? "bg-slate-100 text-slate-900"
                  : "text-slate-700 active:bg-slate-50",
              )
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>

      <nav className="hidden space-y-6 p-5 md:block">
        {visibleGroups.map((group) => (
          <section key={group.title} className="space-y-2">
            <p className="px-3 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              {group.title}
            </p>
            <div className="space-y-1">
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      "block rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-slate-100 text-slate-900"
                        : "text-slate-700 hover:bg-slate-50",
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </div>
          </section>
        ))}
      </nav>
    </>
  );
}
