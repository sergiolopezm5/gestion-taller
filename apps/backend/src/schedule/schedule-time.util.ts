import { BadRequestException } from '@nestjs/common';

export const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export type AppointmentPreference = 'AM' | 'PM' | 'ANY';

export function assertDateOnly(value: string, field = 'date') {
  if (!DATE_ONLY_REGEX.test(value)) {
    throw new BadRequestException(`${field} must be in YYYY-MM-DD format`);
  }
}

export function assertHHMM(value: string, field = 'time') {
  if (!HHMM_REGEX.test(value)) {
    throw new BadRequestException(`${field} must be in HH:MM format`);
  }
}

export function toMinutes(value: string) {
  assertHHMM(value);
  const [hh, mm] = value.split(':').map(Number);
  return hh * 60 + mm;
}

export function minutesToHHMM(totalMinutes: number) {
  if (
    !Number.isInteger(totalMinutes) ||
    totalMinutes < 0 ||
    totalMinutes > 24 * 60
  ) {
    throw new BadRequestException('Invalid time range');
  }
  const hh = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function parseDateOnlyUtc(value: string) {
  assertDateOnly(value);
  return new Date(`${value}T00:00:00.000Z`);
}

export function formatDateOnlyUtc(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function compareDateOnly(a: string, b: string) {
  return a.localeCompare(b);
}

export function getIsoWeekday(dateOnly: string) {
  const day = parseDateOnlyUtc(dateOnly).getUTCDay(); // 0..6, Sun..Sat
  return day === 0 ? 7 : day;
}

export function eachDateInRange(from: string, to: string) {
  assertDateOnly(from, 'from');
  assertDateOnly(to, 'to');
  if (compareDateOnly(from, to) > 0) {
    throw new BadRequestException('from must be earlier than or equal to to');
  }

  const out: string[] = [];
  let current = parseDateOnlyUtc(from);
  const end = parseDateOnlyUtc(to);
  while (current.getTime() <= end.getTime()) {
    out.push(formatDateOnlyUtc(current));
    current = new Date(current.getTime() + 24 * 60 * 60 * 1000);
  }
  return out;
}

export function overlapMinutes(
  startA: number,
  endA: number,
  startB: number,
  endB: number,
) {
  const start = Math.max(startA, startB);
  const end = Math.min(endA, endB);
  return Math.max(0, end - start);
}

export function getPreferenceBucket(startTime: string): 'AM' | 'PM' {
  return toMinutes(startTime) < 12 * 60 ? 'AM' : 'PM';
}

export function sortCandidateStarts(
  starts: string[],
  preference: AppointmentPreference,
) {
  const sorted = [...new Set(starts)].sort(
    (a, b) => toMinutes(a) - toMinutes(b),
  );
  if (preference === 'ANY') return sorted;

  const preferred = sorted.filter((s) =>
    preference === 'AM' ? toMinutes(s) < 12 * 60 : toMinutes(s) >= 12 * 60,
  );
  const others = sorted.filter((s) => !preferred.includes(s));
  return [...preferred, ...others];
}
