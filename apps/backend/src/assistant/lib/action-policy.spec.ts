import { Role } from '@prisma/client';
import { IMPLEMENTED_ACTIONS, policyFor, rolePolicyFor } from './action-policy';
import { AssistantActionType } from './assistant.types';

const ALL_IMPLEMENTED = new Set<AssistantActionType>([
  'CLOCK_START',
  'CLOCK_STOP',
  'ADD_LABOR',
  'ADD_MATERIAL',
  'CREATE_WORK_ORDER',
]);

type Expected = 'TAP' | 'APPROVAL' | 'BLOCKED';
const ROLES: Role[] = [
  'MECHANIC',
  'RECEPTIONIST',
  'ADMINISTRATION',
  'ADMIN',
  'SUPERADMIN',
];

// Matriz del spec: M, R, AD, A, SA
const MATRIX: Record<AssistantActionType, Expected[]> = {
  CLOCK_START: ['TAP', 'BLOCKED', 'BLOCKED', 'TAP', 'TAP'],
  CLOCK_STOP: ['TAP', 'TAP', 'TAP', 'TAP', 'TAP'],
  ADD_LABOR: ['APPROVAL', 'APPROVAL', 'APPROVAL', 'TAP', 'TAP'],
  ADD_MATERIAL: ['APPROVAL', 'APPROVAL', 'APPROVAL', 'TAP', 'TAP'],
  CREATE_WORK_ORDER: ['BLOCKED', 'TAP', 'BLOCKED', 'TAP', 'TAP'],
};

describe('action-policy', () => {
  describe.each(Object.entries(MATRIX))('%s', (type, expected) => {
    it.each(ROLES.map((role, i) => [role, expected[i]] as const))(
      '%s → %s',
      (role, mode) => {
        expect(
          policyFor(type as AssistantActionType, role, ALL_IMPLEMENTED).mode,
        ).toBe(mode);
      },
    );
  });

  it('los bloqueos por rol llevan motivo', () => {
    expect(rolePolicyFor('CLOCK_START', 'RECEPTIONIST').reason).toBe(
      'Tu rol no ficha',
    );
    expect(rolePolicyFor('CLOCK_START', 'ADMINISTRATION').reason).toBe(
      'Tu rol no ficha',
    );
    expect(rolePolicyFor('CREATE_WORK_ORDER', 'MECHANIC').reason).toEqual(
      expect.any(String),
    );
    expect(rolePolicyFor('CLOCK_STOP', 'MECHANIC').reason).toBeNull();
  });

  it('hoy solo están implementados los fichajes; el resto sale "Disponible próximamente"', () => {
    expect([...IMPLEMENTED_ACTIONS].sort()).toEqual([
      'CLOCK_START',
      'CLOCK_STOP',
    ]);
    for (const role of ROLES) {
      for (const type of [
        'ADD_LABOR',
        'ADD_MATERIAL',
        'CREATE_WORK_ORDER',
      ] as const) {
        expect(policyFor(type, role)).toEqual({
          mode: 'BLOCKED',
          reason: 'Disponible próximamente',
        });
      }
    }
  });

  it('SUPERADMIN se comporta como ADMIN', () => {
    for (const type of Object.keys(MATRIX) as AssistantActionType[]) {
      expect(rolePolicyFor(type, 'SUPERADMIN')).toEqual(
        rolePolicyFor(type, 'ADMIN'),
      );
    }
  });
});
