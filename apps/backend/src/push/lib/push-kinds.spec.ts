import { PushKind, Role } from '@prisma/client';
import { deriveDeviceLabel } from './device-label';
import { buildPushText, isValidPushDate, kindsForUser } from './push-kinds';

const UUID = '1f0c2b4e-9a3d-4c1e-8b7a-0d5e6f7a8b9c';

describe('kindsForUser (§6.3)', () => {
  it('ADMIN y SUPERADMIN: por aprobar, resultado y alerta', () => {
    for (const role of [Role.ADMIN, Role.SUPERADMIN])
      expect(kindsForUser({ role })).toEqual([
        PushKind.ASSISTANT_APPROVAL_PENDING,
        PushKind.ASSISTANT_RESULT,
        PushKind.STATUS_TIME_ALERT,
      ]);
  });

  it('RECEPTIONIST: resultado y alerta', () => {
    expect(kindsForUser({ role: Role.RECEPTIONIST })).toEqual([
      PushKind.ASSISTANT_RESULT,
      PushKind.STATUS_TIME_ALERT,
    ]);
  });

  it('MECHANIC y planificables: asignación; ADMINISTRATION: solo resultado', () => {
    expect(kindsForUser({ role: Role.MECHANIC })).toEqual([
      PushKind.ASSISTANT_RESULT,
      PushKind.MECHANIC_ASSIGNMENT,
    ]);
    expect(
      kindsForUser({ role: Role.ADMINISTRATION, isSchedulable: true }),
    ).toContain(PushKind.MECHANIC_ASSIGNMENT);
    expect(kindsForUser({ role: Role.ADMINISTRATION })).toEqual([
      PushKind.ASSISTANT_RESULT,
    ]);
  });
});

describe('buildPushText (§4.4, D-244)', () => {
  it('asignación: OT, cita sin OT y varios', () => {
    expect(
      buildPushText('MECHANIC_ASSIGNMENT', 1, [{ workOrderId: UUID }]),
    ).toEqual({
      title: 'Trabajo asignado',
      body: 'Tienes un trabajo nuevo asignado',
      url: `/work-orders/${UUID}`,
    });
    expect(
      buildPushText('MECHANIC_ASSIGNMENT', 1, [{ date: '2026-12-05' }]),
    ).toMatchObject({
      body: 'Tienes una cita nueva asignada',
      url: '/schedule?date=2026-12-05',
    });
    expect(
      buildPushText('MECHANIC_ASSIGNMENT', 3, [{ workOrderId: UUID }]),
    ).toMatchObject({
      body: 'Tienes 3 trabajos nuevos asignados',
      url: '/workflow?view=today',
    });
  });

  it('la url no copia lo que no es un UUID o una fecha válidos', () => {
    const evil = buildPushText('MECHANIC_ASSIGNMENT', 1, [
      { workOrderId: '../../x?y=1', date: '2026-13-45' },
    ]);
    expect(evil.url).toBe('/workflow?view=today');
    expect(isValidPushDate('2026-02-30')).toBe(false);
    expect(isValidPushDate('2026-12-05')).toBe(true);
  });

  it('por aprobar, resultado y alerta, en singular y plural', () => {
    expect(buildPushText('ASSISTANT_APPROVAL_PENDING', 1, [])).toMatchObject({
      body: 'Hay un borrador del asistente por aprobar',
      url: '/asistente/por-aprobar',
    });
    expect(buildPushText('ASSISTANT_APPROVAL_PENDING', 2, []).body).toBe(
      'Hay 2 borradores del asistente por aprobar',
    );
    expect(
      buildPushText('ASSISTANT_RESULT', 1, [{ outcome: 'APPROVED' }]).body,
    ).toBe('Tu borrador del asistente se ha aprobado');
    expect(
      buildPushText('ASSISTANT_RESULT', 1, [{ outcome: 'REJECTED' }]).body,
    ).toBe('Tu borrador del asistente se ha rechazado');
    expect(
      buildPushText('STATUS_TIME_ALERT', 1, [{ workOrderId: UUID }]),
    ).toMatchObject({
      body: 'Una OT ha superado su tiempo en estado',
      url: `/work-orders/${UUID}`,
    });
    expect(buildPushText('STATUS_TIME_ALERT', 4, [])).toMatchObject({
      body: '4 OT han superado su tiempo en estado',
      url: '/dashboard',
    });
    expect(buildPushText('TEST', 1, [])).toEqual({
      title: 'Gestión Taller',
      body: 'Aviso de prueba: los avisos funcionan',
      url: '/cuenta/app',
    });
  });
});

describe('deriveDeviceLabel', () => {
  it.each([
    [
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36',
      'Android · Chrome',
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1',
      'iPhone/iPad · Safari',
    ],
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36 Edg/126.0',
      'Windows · Edge',
    ],
    [
      'Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0',
      'Linux · Firefox',
    ],
    [undefined, 'Dispositivo'],
    ['', 'Dispositivo'],
  ])('%s', (ua, label) => {
    expect(deriveDeviceLabel(ua as string)).toBe(label);
  });
});
