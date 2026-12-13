import { Injectable } from '@nestjs/common';
import { DocumentType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type DbClient = Prisma.TransactionClient | PrismaService;

const DOCUMENT_PREFIX: Record<DocumentType, string> = {
  WORK_ORDER: 'RO',
  PURCHASE_REQUEST: 'PR',
  PURCHASE_ORDER: 'PO',
  GOODS_RECEIPT: 'GR',
  SUPPLIER_INVOICE: 'SI',
  SUPPLIER_RETURN: 'SR',
  SUPPLIER_RECTIFICATION_INVOICE: 'RI',
  INVOICE: 'FA',
};

@Injectable()
export class DocumentSequenceService {
  constructor(private readonly prisma: PrismaService) {}

  async next(
    db: DbClient,
    tenantId: string,
    documentType: DocumentType,
    date = new Date(),
  ) {
    const year = date.getUTCFullYear();
    const nextValue = await this.allocate(db, tenantId, documentType, year);
    const prefix = DOCUMENT_PREFIX[documentType];
    const sequence = String(nextValue).padStart(6, '0');

    if (documentType === DocumentType.WORK_ORDER) {
      return `${prefix}${String(year).slice(-2)}-${sequence}`;
    }

    return `${prefix}-${year}-${sequence}`;
  }

  async nextFromRoot(
    tenantId: string,
    documentType: DocumentType,
    date = new Date(),
  ) {
    return this.prisma.$transaction((tx) =>
      this.next(tx, tenantId, documentType, date),
    );
  }

  private async allocate(
    db: DbClient,
    tenantId: string,
    documentType: DocumentType,
    year: number,
  ): Promise<number> {
    const updated = await db.$queryRaw<{ nextNumber: number }[]>`
      UPDATE "DocumentSequence"
      SET "nextNumber" = "nextNumber" + 1, "updatedAt" = NOW()
      WHERE "tenantId" = ${tenantId}
        AND "documentType" = ${documentType}::"DocumentType"
        AND "year" = ${year}
      RETURNING "nextNumber"
    `;

    if (updated.length > 0) {
      return updated[0].nextNumber - 1;
    }

    try {
      await db.documentSequence.create({
        data: {
          tenantId,
          documentType,
          year,
          nextNumber: 2,
        },
      });
      return 1;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const retried = await db.$queryRaw<{ nextNumber: number }[]>`
          UPDATE "DocumentSequence"
          SET "nextNumber" = "nextNumber" + 1, "updatedAt" = NOW()
          WHERE "tenantId" = ${tenantId}
            AND "documentType" = ${documentType}::"DocumentType"
            AND "year" = ${year}
          RETURNING "nextNumber"
        `;
        if (retried.length > 0) {
          return retried[0].nextNumber - 1;
        }
      }
      throw error;
    }
  }
}
