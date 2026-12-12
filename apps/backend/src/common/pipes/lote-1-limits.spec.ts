import { BadRequestException } from '@nestjs/common';
import { createValidationPipe } from './validation.pipe';
import { CreateVehicleDto } from '../../vehicles/dto/create-vehicle.dto';
import { UpdateVehicleDto } from '../../vehicles/dto/update-vehicle.dto';
import { CreateWorkOrderServiceDto } from '../../work-order-services/dto/create-work-order-service.dto';
import { UpdateWorkOrderServiceDto } from '../../work-order-services/dto/update-work-order-service.dto';
import { CreateWorkOrderLaborDto } from '../../work-order-services/dto/create-work-order-labor.dto';
import { UpdateWorkOrderLaborDto } from '../../work-order-services/dto/update-work-order-labor.dto';
import { CreateWorkOrderServiceLaborDto } from '../../work-order-services/dto/create-work-order-service-labor.dto';
import { UpdateWorkOrderServiceLaborDto } from '../../work-order-services/dto/update-work-order-service-labor.dto';
import { CreateWorkOrderPartDto } from '../../work-order-parts/dto/create-work-order-part.dto';
import { UpdateWorkOrderPartDto } from '../../work-order-parts/dto/update-work-order-part.dto';
import { StartOwnEntryDto } from '../../time-entries/dto/start-own-entry.dto';
import { AdminCreateEntryDto } from '../../time-entries/dto/admin-create-entry.dto';
import { UpdateEntryDto } from '../../time-entries/dto/update-entry.dto';
import { CreateWorkOrderDto } from '../../work-orders/dto/create-work-order.dto';
import { UpdateWorkOrderDto } from '../../work-orders/dto/update-work-order.dto';
import { ConvertAppointmentToWorkOrderDto } from '../../appointments/dto/convert-to-work-order.dto';

const UUID = '3f2b8c1e-5d4a-4c7b-9e1f-2a6b7c8d9e0f';

type Case = {
  name: string;
  cls: new () => object;
  base: Record<string, unknown>;
  limits: Record<string, number>;
};

const LABOR = { name: 200, description: 2000 };
const WO_LIMITS = {
  customerContactName: 200,
  customerContactPhone: 50,
  vehiclePlateText: 20,
  notes: 2000,
};
const PART = {
  nameSnapshot: 200,
  placeholderLabel: 200,
  referenceSnapshot: 60,
  unit: 60,
  placeholderCategory: 60,
};
const VEHICLE = {
  plate: 20,
  brand: 60,
  model: 60,
  vin: 40,
  color: 40,
  engineType: 60,
  notes: 2000,
};

const CASES: Case[] = [
  {
    name: 'CreateVehicleDto',
    cls: CreateVehicleDto,
    base: { customerId: 'c1', plate: '1234ABC' },
    limits: VEHICLE,
  },
  {
    name: 'UpdateVehicleDto',
    cls: UpdateVehicleDto,
    base: {},
    limits: VEHICLE,
  },
  {
    name: 'CreateWorkOrderServiceDto',
    cls: CreateWorkOrderServiceDto,
    base: { name: 'Servicio' },
    limits: { name: 200, description: 2000, note: 2000 },
  },
  {
    name: 'UpdateWorkOrderServiceDto',
    cls: UpdateWorkOrderServiceDto,
    base: {},
    limits: { name: 200, description: 2000, note: 2000 },
  },
  {
    name: 'CreateWorkOrderLaborDto',
    cls: CreateWorkOrderLaborDto,
    base: {},
    limits: LABOR,
  },
  {
    name: 'UpdateWorkOrderLaborDto',
    cls: UpdateWorkOrderLaborDto,
    base: {},
    limits: LABOR,
  },
  {
    name: 'CreateWorkOrderServiceLaborDto',
    cls: CreateWorkOrderServiceLaborDto,
    base: {},
    limits: LABOR,
  },
  {
    name: 'UpdateWorkOrderServiceLaborDto',
    cls: UpdateWorkOrderServiceLaborDto,
    base: {},
    limits: LABOR,
  },
  {
    name: 'CreateWorkOrderPartDto',
    cls: CreateWorkOrderPartDto,
    base: { quantity: '1', isPlaceholder: true, placeholderLabel: 'x' },
    limits: PART,
  },
  {
    name: 'UpdateWorkOrderPartDto',
    cls: UpdateWorkOrderPartDto,
    base: { isPlaceholder: true, placeholderLabel: 'x' },
    limits: PART,
  },
  {
    name: 'StartOwnEntryDto',
    cls: StartOwnEntryDto,
    base: { workOrderId: UUID },
    limits: { notes: 2000 },
  },
  {
    name: 'AdminCreateEntryDto',
    cls: AdminCreateEntryDto,
    base: {
      userId: UUID,
      workOrderId: UUID,
      startedAt: '2026-01-01T10:00:00Z',
    },
    limits: { notes: 2000 },
  },
  {
    name: 'UpdateEntryDto',
    cls: UpdateEntryDto,
    base: {},
    limits: { notes: 2000 },
  },
  {
    name: 'CreateWorkOrderDto',
    cls: CreateWorkOrderDto,
    base: {},
    limits: WO_LIMITS,
  },
  {
    name: 'UpdateWorkOrderDto',
    cls: UpdateWorkOrderDto,
    base: {},
    limits: WO_LIMITS,
  },
  {
    name: 'ConvertAppointmentToWorkOrderDto',
    cls: ConvertAppointmentToWorkOrderDto,
    base: {},
    limits: { notes: 2000 },
  },
];

const pipe = createValidationPipe();

async function errorsOf(cls: new () => object, body: object) {
  try {
    await pipe.transform(body, { type: 'body', metatype: cls });
    return [];
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    const res = (e as BadRequestException).getResponse() as {
      errors: { field: string; constraint: string; message: string }[];
    };
    return res.errors;
  }
}

describe.each(CASES)('$name límites de longitud', ({ cls, base, limits }) => {
  it.each(Object.entries(limits))(
    '%s: acepta el límite exacto (%i)',
    async (field, max) => {
      expect(
        await errorsOf(cls, { ...base, [field]: 'a'.repeat(max) }),
      ).toEqual([]);
    },
  );

  it.each(Object.entries(limits))(
    '%s: rechaza límite+1 (%i)',
    async (field, max) => {
      const errors = await errorsOf(cls, {
        ...base,
        [field]: 'a'.repeat(max + 1),
      });
      expect(errors).toHaveLength(1);
      expect(errors[0].field).toBe(field);
      expect(errors[0].constraint).toBe('maxLength');
      expect(errors[0].message).toBe(`Máximo ${max} caracteres`);
    },
  );
});

describe('Casos especiales de longitud', () => {
  it('UpdateEntryDto: notes null sigue pasando', async () => {
    expect(await errorsOf(UpdateEntryDto, { notes: null })).toEqual([]);
  });

  it('CreateWorkOrderDto: services.0.name de 201 caracteres falla con campo anidado', async () => {
    const errors = await errorsOf(CreateWorkOrderDto, {
      services: [{ name: 'a'.repeat(201), estimatedMinutes: 30 }],
    });
    expect(errors.map((e) => e.field)).toEqual(['services.0.name']);
  });

  it('CreateVehicleDto: plate sigue exigiendo mínimo 4', async () => {
    const errors = await errorsOf(CreateVehicleDto, {
      customerId: 'c1',
      plate: 'abc',
    });
    expect(errors[0].field).toBe('plate');
    expect(errors[0].constraint).toBe('minLength');
  });
});
