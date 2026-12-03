import { Role } from '@prisma/client';
import { APPROVAL_TYPES, policyFor, rolePolicyFor } from './action-policy';
import { AssistantActionType } from './assistant.types';

const ALL_IMPLEMENTED = new Set<AssistantActionType>([
  'CLOCK_START',
  'CLOCK_STOP',
  'ADD_LABOR',
  'ADD_MATERIAL',
  'CREATE_WORK_ORDER',
  'CREATE_APPOINTMENT',
  'RESCHEDULE_APPOINTMENT',
  'SET_APPOINTMENT_STATUS',
  'ADD_APPOINTMENT_JOBS',
  'ASSIGN_APPOINTMENT_MECHANIC',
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
  CREATE_APPOINTMENT: ['BLOCKED', 'TAP', 'TAP', 'TAP', 'TAP'],
  RESCHEDULE_APPOINTMENT: ['BLOCKED', 'TAP', 'TAP', 'TAP', 'TAP'],
  SET_APPOINTMENT_STATUS: ['BLOCKED', 'TAP', 'TAP', 'TAP', 'TAP'],
  ADD_APPOINTMENT_JOBS: ['BLOCKED', 'TAP', 'TAP', 'TAP', 'TAP'],
  ASSIGN_APPOINTMENT_MECHANIC: ['BLOCKED', 'TAP', 'TAP', 'TAP', 'TAP'],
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
    for (const type of [
      'CREATE_APPOINTMENT',
      'RESCHEDULE_APPOINTMENT',
      'SET_APPOINTMENT_STATUS',
      'ADD_APPOINTMENT_JOBS',
      'ASSIGN_APPOINTMENT_MECHANIC',
    ] as const)
      expect(rolePolicyFor(type, 'MECHANIC').reason).toBe(
        'Tu rol no gestiona citas',
      );
  });

  it('una acción sin applier registrado sale "Disponible próximamente" para todos los roles', () => {
    const onlyClocks = new Set<AssistantActionType>([
      'CLOCK_START',
      'CLOCK_STOP',
    ]);
    for (const role of ROLES) {
      for (const type of [
        'ADD_LABOR',
        'ADD_MATERIAL',
        'CREATE_WORK_ORDER',
        'CREATE_APPOINTMENT',
        'RESCHEDULE_APPOINTMENT',
        'SET_APPOINTMENT_STATUS',
        'ADD_APPOINTMENT_JOBS',
        'ASSIGN_APPOINTMENT_MECHANIC',
      ] as const) {
        expect(policyFor(type, role, onlyClocks)).toEqual({
          mode: 'BLOCKED',
          reason: 'Disponible próximamente',
        });
      }
    }
  });

  it('solo MO y material requieren aprobación', () => {
    expect([...APPROVAL_TYPES].sort()).toEqual(['ADD_LABOR', 'ADD_MATERIAL']);
  });

  it('SUPERADMIN se comporta como ADMIN', () => {
    for (const type of Object.keys(MATRIX) as AssistantActionType[]) {
      expect(rolePolicyFor(type, 'SUPERADMIN')).toEqual(
        rolePolicyFor(type, 'ADMIN'),
      );
    }
  });
});
