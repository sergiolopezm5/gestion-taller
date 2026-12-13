import { BadRequestException } from '@nestjs/common';
import {
  appointmentTiming,
  assertDayOnlyInput,
  scheduledDateString,
  slotTiming,
} from './slot-timing';

describe('slot-timing', () => {
  it('distingue visita con hora, de solo día y sin fecha', () => {
    expect(slotTiming({ startAt: new Date(), scheduledDate: null })).toBe(
      'TIMED',
    );
    expect(
      slotTiming({
        startAt: null,
        scheduledDate: new Date('2026-12-07T00:00:00Z'),
      }),
    ).toBe('DAY_ONLY');
    expect(slotTiming({ startAt: null, scheduledDate: null })).toBe(
      'UNSCHEDULED',
    );
    expect(slotTiming({ startAt: null })).toBe('UNSCHEDULED');
  });

  it('una cita es TIMED salvo que lleve scheduledDate', () => {
    expect(appointmentTiming({ scheduledDate: null })).toBe('TIMED');
    expect(
      appointmentTiming({ scheduledDate: new Date('2026-12-07T00:00:00Z') }),
    ).toBe('DAY_ONLY');
  });

  it('serializa el día como AAAA-MM-DD', () => {
    expect(
      scheduledDateString({ scheduledDate: new Date('2026-12-07T00:00:00Z') }),
    ).toBe('2026-12-07');
    expect(scheduledDateString({ scheduledDate: null })).toBeNull();
  });

  describe('appointmentTiming con visitas', () => {
    const day = new Date('2026-12-09T00:00:00Z');
    it('una cita con día guardado pero sin visitas fechadas está sin organizar (bug T-0030)', () => {
      expect(
        appointmentTiming({ scheduledDate: day }, [
          { status: 'UNSCHEDULED', startAt: null, scheduledDate: null },
        ]),
      ).toBe('UNSCHEDULED');
    });
    it('con una visita sin hora viva es DAY_ONLY', () => {
      expect(
        appointmentTiming({ scheduledDate: day }, [
          { status: 'PLANNED', startAt: null, scheduledDate: day },
        ]),
      ).toBe('DAY_ONLY');
    });
    it('anulada (todas las visitas anuladas) usa lo guardado', () => {
      expect(
        appointmentTiming({ scheduledDate: day }, [
          { status: 'CANCELLED', startAt: null, scheduledDate: day },
        ]),
      ).toBe('DAY_ONLY');
      expect(
        appointmentTiming({ scheduledDate: null }, [
          { status: 'CANCELLED', startAt: new Date(), scheduledDate: null },
        ]),
      ).toBe('TIMED');
    });
  });

  describe('assertDayOnlyInput', () => {
    it('devuelve null si no hay día', () => {
      expect(
        assertDayOnlyInput({ startAt: '2026-12-07T09:00:00Z', bayId: 'b1' }),
      ).toBeNull();
    });

    it('devuelve el día cuando solo hay día (el mecánico sí vale)', () => {
      expect(assertDayOnlyInput({ scheduledDate: '2026-12-07' })).toBe(
        '2026-12-07',
      );
    });

    it.each([
      [
        'hora',
        { scheduledDate: '2026-12-07', startAt: '2026-12-07T09:00:00Z' },
      ],
      [
        'colocación automática',
        { scheduledDate: '2026-12-07', autoPlace: true },
      ],
      ['elevador', { scheduledDate: '2026-12-07', bayId: 'b1' }],
    ])('rechaza el día junto con %s', (_name, input) => {
      expect(() => assertDayOnlyInput(input)).toThrow(BadRequestException);
    });

    it('rechaza una fecha inventada', () => {
      expect(() => assertDayOnlyInput({ scheduledDate: '2026-02-31' })).toThrow(
        BadRequestException,
      );
    });
  });
});
