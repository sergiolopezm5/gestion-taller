export type WorkOrderDetailTab = 'services' | 'inspections' | 'materials' | 'labors' | 'procurement' | 'tiempo'

export type WorkOrderPanelMode =
  | 'work-order'
  | 'customer'
  | 'vehicle'
  | 'service'
  | 'labor'
  | 'part'

export type WorkOrderPanelSelection =
  | { mode: 'work-order' }
  | { mode: 'customer' }
  | { mode: 'vehicle' }
  | { mode: 'service'; serviceId?: string | null }
  | { mode: 'labor'; serviceId?: string | null; laborId?: string | null }
  | { mode: 'part'; partId?: string | null; presetServiceId?: string | null; presetLaborId?: string | null }

export type MobilePanelDetent = 'peek' | 'expanded'
