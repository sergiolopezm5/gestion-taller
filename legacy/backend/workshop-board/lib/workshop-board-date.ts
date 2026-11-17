import { BadRequestException } from '@nestjs/common';

export function parseDateOnly(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new BadRequestException('date must use YYYY-MM-DD');
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new BadRequestException('Invalid calendar date');
  }
  return date;
}

export function utcRangeForLocalDate(value: string, timeZone: string) {
  parseDateOnly(value);
  const start = zonedDateTimeToUtc(`${value}T00:00:00`, timeZone);
  const nextDate = new Date(`${value}T00:00:00.000Z`);
  nextDate.setUTCDate(nextDate.getUTCDate() + 1);
  const end = zonedDateTimeToUtc(
    `${nextDate.toISOString().slice(0, 10)}T00:00:00`,
    timeZone,
  );
  return { start, end };
}

function zonedDateTimeToUtc(localIso: string, timeZone: string) {
  const [datePart, timePart] = localIso.split('T');
  const [year, month, day] = datePart.split('-').map(Number);
  const [hour, minute, second] = timePart.split(':').map(Number);
  let guess = Date.UTC(year, month - 1, day, hour, minute, second);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  try {
    for (let iteration = 0; iteration < 2; iteration += 1) {
      const parts = Object.fromEntries(
        formatter.formatToParts(new Date(guess)).map((part) => [part.type, part.value]),
      );
      const rendered = Date.UTC(
        Number(parts.year),
        Number(parts.month) - 1,
        Number(parts.day),
        Number(parts.hour),
        Number(parts.minute),
        Number(parts.second),
      );
      guess += Date.UTC(year, month - 1, day, hour, minute, second) - rendered;
    }
  } catch {
    throw new BadRequestException('Invalid tenant time zone');
  }
  return new Date(guess);
}
