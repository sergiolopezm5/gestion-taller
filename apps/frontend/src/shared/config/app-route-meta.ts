import type { CreateIntent } from '@/shared/config/create-actions'

type RouteMeta = {
  match: (pathname: string) => boolean
  title: string
  createIntent?: CreateIntent
  isDetail?: boolean
  detailFallback?: string
}

export type ResolvedRouteMeta = {
  title: string
  section?: string
  createIntent?: CreateIntent
  isDetail?: boolean
  detailFallback?: string
}

const exact = (path: string) => (pathname: string) => pathname === path
const startsWith = (path: string) => (pathname: string) => pathname.startsWith(path)

const ROUTE_META: RouteMeta[] = [
  {
    match: startsWith('/work-orders/'),
    title: 'Orden',
    isDetail: true,
    detailFallback: '/workflow',
  },
  { match: exact('/cuenta/app'), title: 'App y avisos' },
  { match: exact('/asistente'), title: 'Asistente' },
  { match: exact('/asistente/por-aprobar'), title: 'Por aprobar' },
  { match: exact('/workflow'), title: 'Workflow', createIntent: 'work-order' },
  { match: exact('/schedule'), title: 'Agenda', createIntent: 'appointment' },
  { match: exact('/time-tracking'), title: 'Fichajes', createIntent: 'time-entry' },
  { match: exact('/customers'), title: 'Clientes', createIntent: 'customer' },
  {
    match: startsWith('/customers/'),
    title: 'Cliente',
    isDetail: true,
    detailFallback: '/customers',
  },
  { match: exact('/vehicles'), title: 'Vehículos', createIntent: 'vehicle' },
  {
    match: startsWith('/vehicles/'),
    title: 'Vehículo',
    isDetail: true,
    detailFallback: '/vehicles',
  },
  { match: exact('/documents/quotes'), title: 'Presupuestos' },
  { match: exact('/documents/repair-orders'), title: 'Órdenes de reparación' },
  { match: exact('/documents/invoices'), title: 'Facturas' },
  { match: exact('/documents/rectifications'), title: 'Rectificativas' },
  { match: startsWith('/documents'), title: 'Documentos' },
  { match: exact('/inventory/materials'), title: 'Materiales', createIntent: 'material' },
  {
    match: startsWith('/inventory/materials/'),
    title: 'Material',
    isDetail: true,
    detailFallback: '/inventory/materials',
  },
  { match: exact('/inventory/tires'), title: 'Neumáticos', createIntent: 'tire' },
  {
    match: startsWith('/inventory/tires/'),
    title: 'Neumático',
    isDetail: true,
    detailFallback: '/inventory/tires',
  },
  { match: exact('/inventory/low-stock'), title: 'Stock bajo' },
  { match: exact('/suppliers/list'), title: 'Proveedores', createIntent: 'supplier' },
  {
    match: exact('/suppliers/purchase-requests'),
    title: 'Solicitudes de compra',
    createIntent: 'purchase-request',
  },
  {
    match: startsWith('/suppliers/purchase-requests/'),
    title: 'Solicitud',
    isDetail: true,
    detailFallback: '/suppliers/purchase-requests',
  },
  {
    match: exact('/suppliers/purchase-orders'),
    title: 'Pedidos',
    createIntent: 'purchase-order',
  },
  {
    match: startsWith('/suppliers/purchase-orders/'),
    title: 'Pedido',
    isDetail: true,
    detailFallback: '/suppliers/purchase-orders',
  },
  {
    match: exact('/suppliers/goods-receipts'),
    title: 'Albaranes',
    createIntent: 'goods-receipt',
  },
  {
    match: startsWith('/suppliers/goods-receipts/'),
    title: 'Albarán',
    isDetail: true,
    detailFallback: '/suppliers/goods-receipts',
  },
  {
    match: exact('/suppliers/invoices'),
    title: 'Facturas',
    createIntent: 'supplier-invoice',
  },
  {
    match: startsWith('/suppliers/invoices/'),
    title: 'Factura',
    isDetail: true,
    detailFallback: '/suppliers/invoices',
  },
  {
    match: exact('/suppliers/returns'),
    title: 'Devoluciones',
    createIntent: 'supplier-return',
  },
  {
    match: exact('/suppliers/rectifications'),
    title: 'Facturas rectificativas',
    createIntent: 'rectification-invoice',
  },
  { match: exact('/settings/empresa'), title: 'Datos de empresa' },
  { match: exact('/settings/apariencia'), title: 'Apariencia' },
  { match: exact('/settings/agenda'), title: 'Planificación' },
  { match: exact('/settings/estanterias'), title: 'Estanterías' },
  { match: exact('/settings/pantallas'), title: 'Pantallas TV' },
  { match: exact('/settings/ia'), title: 'Estimación con IA' },
  { match: exact('/settings/asistente'), title: 'Asistente de voz' },
  {
    match: exact('/settings/inspection-templates'),
    title: 'Plantillas de inspección',
    createIntent: 'inspection-template',
  },
  {
    match: exact('/settings/service-templates'),
    title: 'Servicios predeterminados',
    createIntent: 'service-template',
  },
  { match: exact('/settings/inventory-categories'), title: 'Categorías de inventario' },
  { match: exact('/settings/inventory-configuration'), title: 'Configuración de inventario' },
  { match: exact('/settings/integraciones'), title: 'Integraciones' },
  { match: exact('/settings/users'), title: 'Usuarios', createIntent: 'tenant-user' },
  { match: startsWith('/settings'), title: 'Ajustes' },
  { match: exact('/dashboard'), title: 'Inicio' },
]

export function getRouteMeta(
  pathname: string,
): ResolvedRouteMeta {
  const route = ROUTE_META.find((candidate) => candidate.match(pathname))
  const section = pathname.startsWith('/inventory/')
    ? 'Inventario'
    : pathname.startsWith('/suppliers/')
      ? 'Proveedores'
      : pathname.startsWith('/settings/')
        ? 'Ajustes'
        : pathname.startsWith('/documents/')
          ? 'Documentos'
          : undefined

  return route
    ? {
        title: route.title,
        section: section === route.title ? undefined : section,
        createIntent: route.createIntent,
        isDetail: route.isDetail,
        detailFallback: route.detailFallback,
      }
    : { title: 'Gestión Taller' }
}
