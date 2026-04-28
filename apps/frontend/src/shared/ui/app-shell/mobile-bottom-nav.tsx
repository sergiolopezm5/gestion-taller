import { useLocation, useNavigate } from "react-router-dom";
import {
  CalendarDays,
  ClipboardList,
  LayoutDashboard,
  Menu,
  Users,
} from "lucide-react";
import type { UserRole } from "@/features/auth/model/types";
import { hasRequiredRole } from "@/features/auth/lib/permissions";
import { cn } from "@/lib/utils";

type BottomNavItem = {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  requiredRoles?: UserRole[];
  /** Instead of navigating, fires onMore */
  isMore?: boolean;
};

const BOTTOM_NAV_ITEMS: BottomNavItem[] = [
  { to: "/dashboard", label: "Inicio", icon: LayoutDashboard },
  {
    to: "/workflow",
    label: "Workflow",
    icon: ClipboardList,
    requiredRoles: ["SUPERADMIN", "ADMIN", "MECHANIC"],
  },
  {
    to: "/schedule",
    label: "Agenda",
    icon: CalendarDays,
    requiredRoles: ["SUPERADMIN", "ADMIN"],
  },
  {
    to: "/customers",
    label: "Clientes",
    icon: Users,
    requiredRoles: ["SUPERADMIN", "ADMIN", "MECHANIC"],
  },
  { to: "", label: "Más", icon: Menu, isMore: true },
];

export function MobileBottomNav({
  userRole,
  onOpenMenu,
}: {
  userRole?: UserRole;
  onOpenMenu: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();

  const items = BOTTOM_NAV_ITEMS.filter(
    (item) =>
      !item.requiredRoles || hasRequiredRole(userRole, item.requiredRoles),
  );

  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 backdrop-blur safe-bottom md:hidden">
      <div className="flex h-14 items-stretch">
        {items.map((item) => {
          const isActive =
            !item.isMore && location.pathname.startsWith(item.to);
          const Icon = item.icon;

          return (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                if (item.isMore) {
                  onOpenMenu();
                } else {
                  navigate(item.to);
                }
              }}
              className={cn(
                "flex flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors",
                isActive ? "text-primary" : "text-muted-foreground",
              )}
            >
              <Icon className={cn("h-5 w-5", isActive && "text-primary")} />
              {item.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
