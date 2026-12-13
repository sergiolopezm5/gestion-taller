import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { requireDecimal } from '../../common/utils/decimal.util';

const ZERO = new Prisma.Decimal(0);
const HUNDRED = new Prisma.Decimal(100);

export function assertPercentRange(
  value: Prisma.Decimal | string | number | null | undefined,
  field: string,
) {
  if (value === null || value === undefined) return;
  const decimal = requireDecimal(value, field);
  if (decimal.lessThan(ZERO) || decimal.greaterThan(HUNDRED)) {
    throw new BadRequestException(`${field} must be between 0 and 100`);
  }
}

export function assertNonNegativeAmount(
  value: Prisma.Decimal | string | number | null | undefined,
  field: string,
) {
  if (value === null || value === undefined) return;
  const decimal = requireDecimal(value, field);
  if (decimal.lessThan(ZERO)) {
    throw new BadRequestException(`${field} cannot be negative`);
  }
}

export function assertXorValues(
  left: unknown,
  right: unknown,
  leftField: string,
  rightField: string,
) {
  if (
    left !== null &&
    left !== undefined &&
    right !== null &&
    right !== undefined
  ) {
    throw new BadRequestException(
      `${leftField} and ${rightField} are mutually exclusive`,
    );
  }
}

export function calculateWeightedAverageCost(params: {
  currentOnHand: Prisma.Decimal | string | number | null | undefined;
  currentAverageCost: Prisma.Decimal | string | number | null | undefined;
  inboundQuantity: Prisma.Decimal | string | number;
  inboundUnitCost: Prisma.Decimal | string | number;
}) {
  const currentQty = params.currentOnHand
    ? requireDecimal(params.currentOnHand, 'currentOnHand')
    : ZERO;
  const currentAvg = params.currentAverageCost
    ? requireDecimal(params.currentAverageCost, 'currentAverageCost')
    : ZERO;
  const inboundQty = requireDecimal(params.inboundQuantity, 'inboundQuantity');
  const inboundCost = requireDecimal(params.inboundUnitCost, 'inboundUnitCost');

  if (inboundQty.lessThanOrEqualTo(ZERO)) {
    throw new BadRequestException('inboundQuantity must be greater than zero');
  }

  const nextQty = currentQty.plus(inboundQty);
  if (nextQty.lessThanOrEqualTo(ZERO)) {
    return inboundCost;
  }

  if (currentQty.lessThanOrEqualTo(ZERO)) {
    return inboundCost;
  }

  return currentQty
    .mul(currentAvg)
    .plus(inboundQty.mul(inboundCost))
    .div(nextQty);
}
