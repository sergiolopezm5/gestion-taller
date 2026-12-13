import { toWorkSlotView, WorkSlotWithRelations } from './work-slot-view';

function slot(parts: Record<string, unknown>): WorkSlotWithRelations {
  return {
    id: 's1',
    startAt: null,
    endAt: null,
    durationMinutes: 60,
    status: 'UNSCHEDULED',
    mechanic: null,
    bay: null,
    appointment: null,
    workOrder: null,
    workOrderServices: [],
    appointmentJobs: [],
    ...parts,
  } as unknown as WorkSlotWithRelations;
}

const wo = (extra: Record<string, unknown>) => ({
  id: 'wo-1',
  internalNumber: 'OT-1',
  vehiclePlateText: '9999ZZZ',
  vehicleBrandText: null,
  vehicleModelText: null,
  customer: null,
  vehicle: null,
  customerContactName: null,
  customerContactPhone: null,
  _count: { workOrderServices: 0 },
  ...extra,
});

describe('toWorkSlotView · vehículo temporal', () => {
  it('sin vehículo registrado, la etiqueta es la marca y modelo temporales de la orden', () => {
    const view = toWorkSlotView(
      slot({
        workOrder: wo({ vehicleBrandText: 'Seat', vehicleModelText: 'Ibiza' }),
      }),
    );
    expect(view.vehicle).toEqual({ plate: '9999ZZZ', label: 'Seat Ibiza' });
  });

  it('en una cita sin orden usa los de la cita', () => {
    const view = toWorkSlotView(
      slot({
        appointment: {
          id: 'a1',
          vehiclePlateText: '8888YYY',
          vehicleBrandText: 'Ford',
          vehicleModelText: null,
          customer: null,
          vehicle: null,
          jobs: [],
        },
      }),
    );
    expect(view.vehicle).toEqual({ plate: '8888YYY', label: 'Ford' });
  });

  it('con vehículo registrado manda el de la ficha y sin datos temporales no hay etiqueta', () => {
    const real = toWorkSlotView(
      slot({
        workOrder: wo({
          vehicle: {
            id: 'v1',
            plate: '1234BCD',
            brand: 'Renault',
            model: 'Clio',
          },
          vehicleBrandText: 'Seat',
        }),
      }),
    );
    expect(real.vehicle).toEqual({ plate: '1234BCD', label: 'Renault Clio' });
    expect(
      toWorkSlotView(slot({ workOrder: wo({}) })).vehicle.label,
    ).toBeNull();
  });
});
