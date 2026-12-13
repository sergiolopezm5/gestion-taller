import { Prisma } from '@prisma/client';
import { BadRequestException } from '@nestjs/common';

const DECIMAL_RE = /^-?\d+(\.\d+)?$/;

export function toDecimal(
  value: Prisma.Decimal | string | number | null | undefined,
) {
  if (value === null || value === undefined) return null;
  if (value instanceof Prisma.Decimal) return value;
  if (typeof value === 'number') return new Prisma.Decimal(value);
  const normalized = value.trim();
  if (!DECIMAL_RE.test(normalized)) {
    throw new BadRequestException(`Invalid decimal value: ${value}`);
  }
  return new Prisma.Decimal(normalized);
}

export function requireDecimal(
  value: Prisma.Decimal | string | number | null | undefined,
  fieldName: string,
) {
  const decimal = toDecimal(value);
  if (!decimal) throw new BadRequestException(`${fieldName} is required`);
  return decimal;
}

export function decimalMinZero(value: Prisma.Decimal) {
  const zero = new Prisma.Decimal(0);
  return value.lessThan(zero) ? zero : value;
}

export function decimalToNumber(value: Prisma.Decimal | null | undefined) {
  if (!value) return value ?? null;
  return Number(value.toString());
}

export function decimalIsZero(value: Prisma.Decimal) {
  return value.equals(new Prisma.Decimal(0));
}
