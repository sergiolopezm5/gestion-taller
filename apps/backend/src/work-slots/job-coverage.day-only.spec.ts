import { WorkSlotStatus } from '@prisma/client';
import { isMissedVisit, visitState } from './job-coverage';

const dayStart = new Date('2026-12-03T23:00:00Z'); // 4-dic 00:00 en Madrid
const visit = (
  scheduledDate: string | Date | null,
  extra: Record<string, unknown> = {},
) => ({
  id: 'v1',
  status: WorkSlotStatus.PLANNED,
  startAt: null,
  endAt: null,
  scheduledDate,
  durationMinutes: 60,
  waitingReason: null,
  completedAt: null,
  ...extra,
});

describe('visita de solo día pasada', () => {
  it('un día anterior a hoy cuenta como no hecha', () => {
    expect(isMissedVisit(visit('2026-12-03'), dayStart, '2026-12-04')).toBe(
      true,
    );
    expect(
      visitState(
        visit(new Date('2026-12-03T00:00:00Z')),
        dayStart,
        '2026-12-04',
      ),
    ).toBe('MISSED');
  });

  it('hoy o un día futuro sigue planificada', () => {
    expect(isMissedVisit(visit('2026-12-04'), dayStart, '2026-12-04')).toBe(
      false,
    );
    expect(visitState(visit('2026-12-05'), dayStart, '2026-12-04')).toBe(
      'PLANNED',
    );
  });

  it('sin la fecha de hoy no se puede saber y no cuenta como pasada', () => {
    expect(isMissedVisit(visit('2026-12-01'), dayStart)).toBe(false);
  });

  it('una visita terminada nunca es MISSED', () => {
    expect(
      isMissedVisit(
        visit('2026-12-01', { status: WorkSlotStatus.DONE }),
        dayStart,
        '2026-12-04',
      ),
    ).toBe(false);
  });
});
