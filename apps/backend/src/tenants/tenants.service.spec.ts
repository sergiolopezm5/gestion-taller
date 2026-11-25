import { TenantsService } from './tenants.service';
import * as lib from './lib/create-tenant-with-owner';

describe('TenantsService', () => {
  it('createTenantWithOwner delega en la función compartida con el PrismaService', async () => {
    const prisma = { $transaction: jest.fn() };
    const spy = jest
      .spyOn(lib, 'createTenantWithOwner')
      .mockResolvedValue({ tenant: { id: 't' }, user: { id: 'u' } } as any);
    const service = new TenantsService(prisma as any);
    const input = { workshopName: 'T', email: 'a@b.com', passwordHash: 'h' };

    const result = await service.createTenantWithOwner(input);

    expect(spy).toHaveBeenCalledWith(prisma, input);
    expect(result).toEqual({ tenant: { id: 't' }, user: { id: 'u' } });
    spy.mockRestore();
  });

  it('ya no expone createTenant (alta sin propietario)', () => {
    expect((TenantsService.prototype as any).createTenant).toBeUndefined();
  });
});
