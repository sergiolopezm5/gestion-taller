import { ConflictException } from '@nestjs/common';
import {
  assertTransition,
  canSystemTransition,
  canTransition,
  statesFrom,
  systemStatesFrom,
} from './transitions';

describe('transitions', () => {
  it('permite ACTIVE <-> SUSPENDED en instancia y taller', () => {
    for (const entity of ['instance', 'tenant'] as const) {
      expect(canTransition(entity, 'ACTIVE', 'SUSPENDED')).toBe(true);
      expect(canTransition(entity, 'SUSPENDED', 'ACTIVE')).toBe(true);
    }
  });

  it('cualquier estado no borrado puede pasar a DELETED', () => {
    expect(canTransition('client', 'ACTIVE', 'DELETED')).toBe(true);
    for (const s of ['PENDING_REGISTRATION', 'ACTIVE', 'SUSPENDED']) {
      expect(canTransition('instance', s, 'DELETED')).toBe(true);
    }
    for (const s of ['PENDING', 'ACTIVE', 'SUSPENDED', 'ADOPTED']) {
      expect(canTransition('tenant', s, 'DELETED')).toBe(true);
    }
  });

  it('DELETED es irreversible', () => {
    expect(canTransition('client', 'DELETED', 'ACTIVE')).toBe(false);
    expect(canTransition('instance', 'DELETED', 'ACTIVE')).toBe(false);
    expect(canTransition('tenant', 'DELETED', 'DELETED')).toBe(false);
  });

  it('no activa desde el panel lo pendiente (llega con T-0012)', () => {
    expect(canTransition('instance', 'PENDING_REGISTRATION', 'ACTIVE')).toBe(
      false,
    );
    expect(canTransition('tenant', 'PENDING', 'ACTIVE')).toBe(false);
    expect(canTransition('tenant', 'PENDING', 'SUSPENDED')).toBe(false);
  });

  it('estado o entidad desconocidos no son transitables', () => {
    expect(canTransition('tenant', 'XXX', 'DELETED')).toBe(false);
  });

  it('statesFrom devuelve los orígenes válidos', () => {
    expect(statesFrom('instance', 'SUSPENDED')).toEqual(['ACTIVE']);
    expect(statesFrom('tenant', 'DELETED').sort()).toEqual(
      ['ACTIVE', 'ADOPTED', 'PENDING', 'SUSPENDED'].sort(),
    );
  });

  it('assertTransition lanza 409 en español', () => {
    expect(() => assertTransition('instance', 'ACTIVE', 'ACTIVE')).toThrow(
      ConflictException,
    );
    expect(() => assertTransition('client', 'DELETED', 'DELETED')).toThrow(
      /dado de baja/,
    );
    expect(() =>
      assertTransition('tenant', 'ACTIVE', 'SUSPENDED'),
    ).not.toThrow();
  });
});

describe('transiciones de sistema (contrato /v1)', () => {
  it('solo el sistema pasa PENDING_REGISTRATION y PENDING a ACTIVE', () => {
    expect(
      canSystemTransition('instance', 'PENDING_REGISTRATION', 'ACTIVE'),
    ).toBe(true);
    expect(canSystemTransition('tenant', 'PENDING', 'ACTIVE')).toBe(true);
    expect(canSystemTransition('tenant', 'ADOPTED', 'ACTIVE')).toBe(false);
    expect(canSystemTransition('instance', 'SUSPENDED', 'ACTIVE')).toBe(false);
    expect(systemStatesFrom('instance', 'ACTIVE')).toEqual([
      'PENDING_REGISTRATION',
    ]);
    expect(systemStatesFrom('tenant', 'ACTIVE')).toEqual(['PENDING']);
  });

  it('el panel no puede usarlas', () => {
    expect(canTransition('instance', 'PENDING_REGISTRATION', 'ACTIVE')).toBe(
      false,
    );
    expect(canTransition('tenant', 'PENDING', 'ACTIVE')).toBe(false);
  });
});
