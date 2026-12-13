import { NotFoundException } from '@nestjs/common';
import {
  buildCustomersVehiclesPrisma,
  TENANT_A,
  TENANT_B,
} from '../testing/fake-customers-vehicles-prisma';
import { CustomersService } from './customers.service';

describe('CustomersService (Prisma simulado con dos talleres)', () => {
  let service: CustomersService;
  let customer: ReturnType<typeof buildCustomersVehiclesPrisma>['customer'];

  beforeEach(() => {
    const built = buildCustomersVehiclesPrisma();
    customer = built.customer;
    service = new CustomersService(built.prisma);
  });

  describe('list', () => {
    it('consulta siempre con el tenantId recibido y solo activos por defecto', async () => {
      const res = await service.list(TENANT_A);
      expect(res.map((c) => c.id)).toEqual(['c-a']);
      const { where } = customer.findMany.mock.calls[0][0];
      expect(where).toMatchObject({ tenantId: TENANT_A, isActive: true });
    });

    it('con búsqueda y active=all sigue filtrando por tenant (la búsqueda no lo sustituye)', async () => {
      await service.list(TENANT_B, 'pepe', 'all');
      const { where } = customer.findMany.mock.calls[0][0] as {
        where: Record<string, unknown>;
      };
      expect(where.tenantId).toBe(TENANT_B);
      expect(where).not.toHaveProperty('isActive');
      expect(where.OR).toEqual(
        expect.arrayContaining([
          { name: { contains: 'pepe', mode: 'insensitive' } },
        ]),
      );
    });

    it('active=false lista los inactivos', async () => {
      await service.list(TENANT_A, undefined, 'false');
      expect(customer.findMany.mock.calls[0][0].where).toMatchObject({
        tenantId: TENANT_A,
        isActive: false,
      });
    });
  });

  describe('un id de otro taller es 404 y no se toca', () => {
    it('findOne', async () => {
      await expect(service.findOne(TENANT_A, 'c-b')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(customer.findFirst.mock.calls[0][0].where).toMatchObject({
        id: 'c-b',
        tenantId: TENANT_A,
      });
    });

    it('update', async () => {
      await expect(
        service.update(TENANT_A, 'c-b', { name: 'hack' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(customer.updateMany.mock.calls[0][0].where).toMatchObject({
        id: 'c-b',
        tenantId: TENANT_A,
      });
    });

    it('softDelete', async () => {
      await expect(service.softDelete(TENANT_A, 'c-b')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(customer.updateMany.mock.calls[0][0]).toMatchObject({
        where: { id: 'c-b', tenantId: TENANT_A },
        data: { isActive: false },
      });
    });
  });

  it('con el id propio: findOne lo devuelve y softDelete lo desactiva', async () => {
    await expect(service.findOne(TENANT_A, 'c-a')).resolves.toMatchObject({
      id: 'c-a',
    });
    await expect(service.softDelete(TENANT_A, 'c-a')).resolves.toEqual({
      success: true,
    });
  });

  it('create guarda el tenantId recibido y recorta los textos', async () => {
    await service.create(TENANT_A, {
      name: '  Ana  ',
      phone: ' 600 ',
    } as never);
    expect(customer.create.mock.calls[0][0].data).toMatchObject({
      tenantId: TENANT_A,
      name: 'Ana',
      phone: '600',
      isActive: true,
    });
  });
});
