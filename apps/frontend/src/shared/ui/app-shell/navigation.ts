import type { LucideIcon } from "lucide-react";
import {
  Boxes,
  CalendarDays,
  Car,
  ClipboardList,
  FileText,
  LayoutDashboard,
  Mic,
  Settings,
  Timer,
  Users,
  Warehouse,
} from "lucide-react";
import type { UserRole } from "@/features/auth/model/types";

export type SidebarNavChild = {
  to: string;
  label: string;
  requiredRoles?: UserRole[];
};

export type SidebarNavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  requiredRoles?: UserRole[];
  /** Solo se muestra si el asistente de voz está activo en el taller. */
  requiresAssistant?: boolean;
  children?: SidebarNavChild[];
};

export type SettingsNavGroup = {
  title: string;
  items: SidebarNavChild[];
};

export const INVENTORY_NAV_ITEMS: SidebarNavChild[] = [
  { to: "/inventory/materials", label: "Materiales" },
  { to: "/inventory/tires", label: "Neumáticos" },
  { to: "/inventory/low-stock", label: "Stock bajo" },
];

export const SUPPLIERS_NAV_ITEMS: SidebarNavChild[] = [
  { to: "/suppliers/list", label: "Proveedores" },
  { to: "/suppliers/purchase-requests", label: "Solicitudes de Compra" },
  { to: "/suppliers/purchase-orders", label: "Pedidos" },
  { to: "/suppliers/goods-receipts", label: "Albaranes" },
  { to: "/suppliers/invoices", label: "Facturas" },
  { to: "/suppliers/returns", label: "Devoluciones" },
  { to: "/suppliers/rectifications", label: "Facturas Rectificativas" },
];

export const DOCUMENTS_NAV_ITEMS: SidebarNavChild[] = [
  { to: "/documents/quotes", label: "Presupuestos" },
  { to: "/documents/repair-orders", label: "Órdenes de reparación" },
  { to: "/documents/invoices", label: "Facturas" },
  { to: "/documents/rectifications", label: "Facturas rectificativas" },
];

export const SETTINGS_NAV_GROUPS: SettingsNavGroup[] = [
  {
    title: "Empresa",
    items: [
      { to: "/settings/empresa", label: "Datos de empresa" },
      { to: "/settings/apariencia", label: "Apariencia" },
    ],
  },
  {
    title: "Operativa",
    items: [
      { to: "/settings/agenda", label: "Planificación" },
      { to: "/settings/estanterias", label: "Estanterías" },
      { to: "/settings/pantallas", label: "Pantallas TV" },
      { to: "/settings/ia", label: "Estimación con IA" },
      { to: "/settings/asistente", label: "Asistente de voz" },
      { to: "/settings/inspection-templates", label: "Inspecciones" },
      { to: "/settings/service-templates", label: "Servicios predeterminados" },
    ],
  },
  {
    title: "Inventario",
    items: [
      { to: "/settings/inventory-categories", label: "Categorías inventario" },
      {
        to: "/settings/inventory-configuration",
        label: "Configuración inventario",
      },
    ],
  },
  {
    title: "Integraciones",
    items: [
      { to: "/settings/integraciones", label: "Integraciones externas" },
    ],
  },
  {
    title: "Usuarios",
    items: [
      {
        to: "/settings/users",
        label: "Usuarios",
        requiredRoles: ["SUPERADMIN"],
      },
      {
        to: "/settings/limpieza",
        label: "Limpieza de datos",
        requiredRoles: ["SUPERADMIN"],
      },
    ],
  },
];

export const APP_NAV_ITEMS: SidebarNavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  {
    to: "/schedule",
    label: "Agenda",
    icon: CalendarDays,
    requiredRoles: ["SUPERADMIN", "ADMIN", "RECEPTIONIST", "ADMINISTRATION", "MECHANIC"],
  },
  {
    to: "/workflow",
    label: "Workflow",
    icon: ClipboardList,
    requiredRoles: ["SUPERADMIN", "ADMIN", "RECEPTIONIST", "ADMINISTRATION", "MECHANIC"],
  },
  {
    to: "/time-tracking",
    label: "Fichajes",
    icon: Timer,
    requiredRoles: ["SUPERADMIN", "ADMIN", "RECEPTIONIST", "ADMINISTRATION", "MECHANIC"],
  },
  {
    to: "/asistente",
    label: "Asistente",
    icon: Mic,
    requiresAssistant: true,
    requiredRoles: ["SUPERADMIN", "ADMIN", "RECEPTIONIST", "ADMINISTRATION", "MECHANIC"],
  },
  {
    to: "/vehicles",
    label: "Vehículos",
    icon: Car,
    requiredRoles: ["SUPERADMIN", "ADMIN", "MECHANIC"],
  },
  {
    to: "/customers",
    label: "Clientes",
    icon: Users,
    requiredRoles: ["SUPERADMIN", "ADMIN", "MECHANIC"],
  },
  {
    to: "/documents",
    label: "Documentos",
    icon: FileText,
    children: DOCUMENTS_NAV_ITEMS,
    requiredRoles: ["SUPERADMIN", "ADMIN", "MECHANIC"],
  },
  {
    to: "/inventory",
    label: "Inventario",
    icon: Boxes,
    children: INVENTORY_NAV_ITEMS,
    requiredRoles: ["SUPERADMIN", "ADMIN", "MECHANIC"],
  },
  {
    to: "/suppliers",
    label: "Proveedores",
    icon: Warehouse,
    children: SUPPLIERS_NAV_ITEMS,
    requiredRoles: ["SUPERADMIN", "ADMIN", "MECHANIC"],
  },
];

export const SETTINGS_NAV_ITEM: SidebarNavItem = {
  to: "/settings",
  label: "Ajustes",
  icon: Settings,
  requiredRoles: ["SUPERADMIN", "ADMIN"],
};
