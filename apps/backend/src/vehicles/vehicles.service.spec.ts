import { ConflictException, NotFoundException } from '@nestjs/common';
import {
  buildCustomersVehiclesPrisma,
  TENANT_A,
} from '../testing/fake-customers-vehicles-prisma';
import { VehiclesService } from './vehicles.service';

describe('VehiclesService (Prisma simulado con dos talleres)', () => {
  let service: VehiclesService;
  let db: ReturnType<typeof buildCustomersVehiclesPrisma>;

  beforeEach(() => {
    db = buildCustomersVehiclesPrisma();
    service = new VehiclesService(db.prisma);
  });

  describe('list', () => {
    it('consulta con el tenantId recibido y no devuelve vehículos de otro taller', async () => {
      const res = await service.list(TENANT_A);
      expect(res.map((v) => v.id)).toEqual(['v-a']);
      expect(db.vehicle.findMany.mock.calls[0][0].where).toMatchObject({
        tenantId: TENANT_A,
      });
    });

    it('con customerId y búsqueda sigue filtrando por tenant', async () => {
      await service.list(TENANT_A, 'c-b', '1234');
      const { where } = db.vehicle.findMany.mock.calls[0][0] as {
        where: Record<string, unknown>;
      };
      expect(where).toMatchObject({ tenantId: TENANT_A, customerId: 'c-b' });
      expect(where.OR).toEqual(
        expect.arrayContaining([
          { plate: { contains: '1234', mode: 'insensitive' } },
        ]),
      );
    });
  });

  describe('un id de otro taller es 404 y no se toca', () => {
    it('findOne', async () => {
      await expect(service.findOne(TENANT_A, 'v-b')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(db.vehicle.findFirst.mock.calls[0][0].where).toMatchObject({
        id: 'v-b',
        tenantId: TENANT_A,
      });
    });

    it('update', async () => {
      await expect(
        service.update(TENANT_A, 'v-b', { plate: 'hack' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(db.vehicle.updateMany.mock.calls[0][0].where).toMatchObject({
        id: 'v-b',
        tenantId: TENANT_A,
      });
    });

    it('remove', async () => {
      await expect(service.remove(TENANT_A, 'v-b')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(db.workOrder.count.mock.calls[0]).toEqual([
        { where: { vehicleId: 'v-b', tenantId: TENANT_A } },
      ]);
      expect(db.vehicle.deleteMany.mock.calls[0][0].where).toMatchObject({
        id: 'v-b',
        tenantId: TENANT_A,
      });
    });
  });

  it('create con un cliente de otro taller: 404 y no crea nada', async () => {
    await expect(
      service.create(TENANT_A, { customerId: 'c-b', plate: '9999ZZZ' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(db.customer.findFirst.mock.calls[0][0].where).toMatchObject({
      id: 'c-b',
      tenantId: TENANT_A,
    });
    expect(db.vehicle.create).not.toHaveBeenCalled();
  });

  it('create con un cliente propio guarda el tenantId recibido y la matrícula en mayúsculas', async () => {
    await service.create(TENANT_A, { customerId: 'c-a', plate: ' 9999zzz ' });
    expect(db.vehicle.create.mock.calls[0][0].data).toMatchObject({
      tenantId: TENANT_A,
      customerId: 'c-a',
      plate: '9999ZZZ',
    });
  });

  it('remove de un vehículo con órdenes de trabajo: 409 y no borra', async () => {
    db = buildCustomersVehiclesPrisma(2);
    service = new VehiclesService(db.prisma);
    await expect(service.remove(TENANT_A, 'v-a')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(db.vehicle.deleteMany).not.toHaveBeenCalled();
  });

  it('remove del propio vehículo sin órdenes: ok', async () => {
    await expect(service.remove(TENANT_A, 'v-a')).resolves.toEqual({
      success: true,
    });
  });
});
