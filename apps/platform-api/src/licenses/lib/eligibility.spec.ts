import { instanceIneligibility, tenantIneligibility } from './eligibility';

const saas = { type: 'SAAS', status: 'ACTIVE' };
const dedicated = { type: 'DEDICATED', status: 'ACTIVE' };

describe('instanceIneligibility (licencia de INSTANCE)', () => {
  it('solo dedicadas no borradas', () => {
    expect(instanceIneligibility(dedicated)).toBeNull();
    expect(
      instanceIneligibility({
        type: 'DEDICATED',
        status: 'PENDING_REGISTRATION',
      }),
    ).toBeNull();
    expect(
      instanceIneligibility({ type: 'DEDICATED', status: 'SUSPENDED' }),
    ).toBeNull();
    expect(instanceIneligibility(saas)).toMatch(/SaaS/);
    expect(
      instanceIneligibility({ type: 'DEDICATED', status: 'DELETED' }),
    ).toMatch(/baja/);
  });
});

describe('tenantIneligibility (licencia de TENANT)', () => {
  it.each(['PENDING', 'ACTIVE', 'SUSPENDED'])(
    'taller %s de la SaaS con cliente: puede',
    (status) => {
      expect(tenantIneligibility(saas, { status, clientId: 'c' })).toBeNull();
    },
  );

  it('SaaS suspendida sigue siendo elegible, borrada no', () => {
    expect(
      tenantIneligibility(
        { type: 'SAAS', status: 'SUSPENDED' },
        { status: 'ACTIVE', clientId: 'c' },
      ),
    ).toBeNull();
    expect(
      tenantIneligibility(
        { type: 'SAAS', status: 'DELETED' },
        { status: 'ACTIVE', clientId: 'c' },
      ),
    ).toMatch(/baja/);
  });

  it('un taller de una dedicada usa la licencia de la instancia', () => {
    expect(
      tenantIneligibility(dedicated, { status: 'ACTIVE', clientId: 'c' }),
    ).toMatch(/licencia de la instancia/);
  });

  it('ADOPTED, sin cliente y DELETED no pueden', () => {
    expect(
      tenantIneligibility(saas, { status: 'ADOPTED', clientId: null }),
    ).toMatch(/Asigna primero/);
    expect(
      tenantIneligibility(saas, { status: 'ADOPTED', clientId: 'c' }),
    ).toMatch(/Asigna primero/);
    expect(
      tenantIneligibility(saas, { status: 'ACTIVE', clientId: null }),
    ).toMatch(/Asigna primero/);
    expect(
      tenantIneligibility(saas, { status: 'DELETED', clientId: 'c' }),
    ).toMatch(/baja/);
  });
});
