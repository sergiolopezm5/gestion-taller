import { Prisma } from '@prisma/client';
import {
  calculateSuggestedSaleUnitPrice,
  calculateSuggestedSaleUnitPriceNet,
} from './inventory-pricing.util';

describe('inventory pricing', () => {
  const params = {
    costBase: new Prisma.Decimal(100),
    marginPercent: new Prisma.Decimal(20),
    discountPercent: new Prisma.Decimal(10),
    taxPercent: new Prisma.Decimal(21),
  };

  it('returns the net suggested sale price before tax', () => {
    expect(calculateSuggestedSaleUnitPriceNet(params)?.toString()).toBe('108');
  });

  it('keeps the compatible suggested price including tax', () => {
    expect(calculateSuggestedSaleUnitPrice(params)?.toString()).toBe('130.68');
  });
});
