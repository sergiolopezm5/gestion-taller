import { Prisma } from '@prisma/client';

export function calculateSuggestedSaleUnitPrice(params: {
  costBase: Prisma.Decimal | null;
  marginPercent: Prisma.Decimal | null;
  taxPercent: Prisma.Decimal | null;
  discountPercent: Prisma.Decimal | null;
}) {
  const net = calculateSuggestedSaleUnitPriceNet(params);
  if (!net) return null;

  const hundred = new Prisma.Decimal(100);
  const taxMultiplier = new Prisma.Decimal(1).plus(
    (params.taxPercent ?? new Prisma.Decimal(0)).div(hundred),
  );

  return net.mul(taxMultiplier);
}

export function calculateSuggestedSaleUnitPriceNet(params: {
  costBase: Prisma.Decimal | null;
  marginPercent: Prisma.Decimal | null;
  taxPercent: Prisma.Decimal | null;
  discountPercent: Prisma.Decimal | null;
}) {
  if (!params.costBase) return null;

  const hundred = new Prisma.Decimal(100);
  const marginMultiplier = new Prisma.Decimal(1).plus(
    (params.marginPercent ?? new Prisma.Decimal(0)).div(hundred),
  );
  const discountMultiplier = new Prisma.Decimal(1).minus(
    (params.discountPercent ?? new Prisma.Decimal(0)).div(hundred),
  );

  return params.costBase.mul(marginMultiplier).mul(discountMultiplier);
}
