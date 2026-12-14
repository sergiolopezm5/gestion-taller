import type {
  FluidComponent,
  FluidProfileSource,
  FluidVariant,
  SavedFluidProfile,
} from '@/features/vehicleFluids/model/types'

export function component(over: Partial<FluidComponent> & Pick<FluidComponent, 'kind'>): FluidComponent {
  return {
    label: over.kind,
    capacityText: '',
    notes: [],
    products: [],
    ...over,
  }
}

export function profile(
  source: FluidProfileSource,
  components: FluidComponent[],
  over: Partial<SavedFluidProfile> = {},
): SavedFluidProfile {
  return {
    source,
    sourceVehicleId: `${source}-1`,
    vehicleLabel: `Seat León 1.6 (${source})`,
    fetchedAt: '2026-12-10T10:00:00.000Z',
    components,
    ...over,
  }
}

export const oil = component({
  kind: 'ENGINE_OIL',
  label: 'Aceite de motor',
  capacityText: '4,3 L',
  capacityL: 4.3,
  filterCapacityL: 0.4,
  interval: '15.000 km o 1 año',
  notes: ['Con filtro incluido'],
  products: [
    { name: 'Castrol EDGE 5W-30 LL', note: 'Recomendado' },
    { name: 'Castrol MAGNATEC 5W-30' },
  ],
})

export const coolant = component({ kind: 'COOLANT', label: 'Refrigerante', capacityText: '6,0 L', capacityL: 6 })
export const manual = component({ kind: 'MANUAL_GEARBOX', label: 'Caja manual', capacityText: '1,9 L' })
export const auto = component({ kind: 'AUTO_GEARBOX', label: 'Caja automática', capacityText: '7,0 L' })
export const brake = component({ kind: 'BRAKE', label: 'Frenos', capacityText: '0,9 L' })
export const steering = component({ kind: 'POWER_STEERING', label: 'Dirección', capacityText: '1,1 L' })
export const grease = component({ kind: 'GREASE', label: 'Grasa de rótulas', capacityText: '50 g' })
export const ac = component({ kind: 'AC', label: 'Aire acondicionado', capacityText: '450 g' })

export const castrolProfile = profile('CASTROL', [oil, coolant])
export const iadaProfile = profile('IADA', [
  component({ kind: 'ENGINE_OIL', label: 'Aceite motor', capacityText: '4,5 L', capacityL: 4.5, products: [{ name: 'IADA 5W-30' }] }),
])

export const variants: FluidVariant[] = [
  { sourceVehicleId: 'v1', make: 'SEAT', model: 'León', type: '1.6 TDI', label: 'SEAT León 1.6 TDI 105 CV' },
  { sourceVehicleId: 'v2', make: 'SEAT', model: 'León', type: '2.0 TDI', label: 'SEAT León 2.0 TDI 150 CV' },
]
