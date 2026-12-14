import {
  buildStableState,
  DesiredLicense,
  DesiredTenant,
  signedLicense,
  stateHash,
} from './desired-state';

const complete: DesiredLicense = {
  planCode: 'COMPLETO',
  planFeatures: ['plateLookup', 'aiEstimation'],
  featureOverrides: {},
};
const base: DesiredLicense = {
  planCode: 'BASE',
  planFeatures: [],
  featureOverrides: {},
};

const tenant = (license?: DesiredLicense | null): DesiredTenant => ({
  platformRef: '7a90c6a4-8f3e-4c6e-9f43-2b1d0f6a1c11',
  name: 'Taller',
  status: 'ACTIVE',
  ownerEmail: null,
  ownerActivated: true,
  activationCodeHash: null,
  activationCodeExpiresAt: null,
  license,
});

const build = (
  type: 'SAAS' | 'DEDICATED',
  instanceLicense: DesiredLicense | null,
  tenants: DesiredTenant[],
) =>
  buildStableState({
    kid: 'k',
    instance: { id: 'i', type, status: 'ACTIVE' },
    tenants,
    instanceLicense,
    rotateKeyPending: false,
  });

describe('license en el estado deseado', () => {
  it('signedLicense: plan = código y todas las claves; sin licencia, null', () => {
    expect(signedLicense(null)).toBeNull();
    expect(signedLicense(undefined)).toBeNull();
    expect(signedLicense(base)).toEqual({
      plan: 'BASE',
      features: {
        plateLookup: false,
        aiEstimation: false,
        voiceAi: false,
        fluidsLookup: false,
      },
    });
    expect(
      signedLicense({ ...base, featureOverrides: { aiEstimation: true } }),
    ).toEqual({
      plan: 'BASE',
      features: {
        plateLookup: false,
        aiEstimation: true,
        voiceAi: false,
        fluidsLookup: false,
      },
    });
  });

  it('dedicada: license arriba y tenants[].license siempre null', () => {
    const state = build('DEDICATED', complete, [tenant(base)]);
    expect(state.license).toEqual({
      plan: 'COMPLETO',
      features: {
        plateLookup: true,
        aiEstimation: true,
        voiceAi: false,
        fluidsLookup: false,
      },
    });
    expect(state.tenants[0].license).toBeNull();
  });

  it('SaaS: license arriba null y la de cada taller dentro', () => {
    const state = build('SAAS', complete, [tenant(base), tenant(null)]);
    expect(state.license).toBeNull();
    expect(state.tenants[0].license).toEqual({
      plan: 'BASE',
      features: {
        plateLookup: false,
        aiEstimation: false,
        voiceAi: false,
        fluidsLookup: false,
      },
    });
    expect(state.tenants[1].license).toBeNull();
  });

  it('sin licencia: license null en las dos formas (clave siempre presente)', () => {
    const dedicated = build('DEDICATED', null, [tenant()]);
    expect(dedicated).toHaveProperty('license', null);
    expect(dedicated.tenants[0]).toHaveProperty('license', null);
  });

  describe('hash del estado', () => {
    const hash = (...args: Parameters<typeof build>) =>
      stateHash(build(...args));

    it('es estable con la misma licencia', () => {
      expect(hash('DEDICATED', complete, [])).toBe(
        hash('DEDICATED', { ...complete }, []),
      );
    });

    it('cambia al pasar de sin licencia a con licencia', () => {
      expect(hash('DEDICATED', null, [])).not.toBe(hash('DEDICATED', base, []));
      expect(hash('SAAS', null, [tenant(null)])).not.toBe(
        hash('SAAS', null, [tenant(base)]),
      );
    });

    it('cambia con el plan, las features o una sobrescritura efectiva', () => {
      const a = hash('DEDICATED', complete, []);
      expect(hash('DEDICATED', base, [])).not.toBe(a);
      expect(
        hash(
          'DEDICATED',
          { ...complete, featureOverrides: { aiEstimation: false } },
          [],
        ),
      ).not.toBe(a);
      expect(
        hash('SAAS', null, [
          tenant({ ...base, featureOverrides: { plateLookup: true } }),
        ]),
      ).not.toBe(hash('SAAS', null, [tenant(base)]));
    });

    it('no cambia si la sobrescritura no altera el resultado firmado', () => {
      // Ya activa en el plan y sobrescrita al mismo valor: lo firmado es idéntico.
      expect(
        hash(
          'DEDICATED',
          { ...complete, featureOverrides: { plateLookup: true } },
          [],
        ),
      ).toBe(hash('DEDICATED', complete, []));
    });

    it('la licencia de un taller de una dedicada no cuenta', () => {
      expect(hash('DEDICATED', complete, [tenant(base)])).toBe(
        hash('DEDICATED', complete, [tenant(null)]),
      );
    });
  });
});
