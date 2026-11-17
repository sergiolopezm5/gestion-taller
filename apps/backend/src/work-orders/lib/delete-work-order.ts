import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TenantPrisma } from '../../prisma/tenant-prisma';

/**
 * Borra una OT con todo lo que cuelga de ella (servicios, tiempos, materiales,
 * inspecciones, visitas…) y devuelve al stock lo que consumió.
 *
 * No comprueba si está facturada ni si tiene documentos de compra: eso lo
 * decide quien llama. Los documentos de compra que sigan existiendo pierden el
 * vínculo con la OT (la base de datos pone su `workOrderId` a NULL).
 */
export async function deleteWorkOrderTx(
  tx: Prisma.TransactionClient,
  tenantId: string,
  workOrder: { id: string; internalNumber: string },
) {
  const id = workOrder.id;
  const consumedParts = await tx.workOrderPart.findMany({
    where: TenantPrisma.where(tenantId, {
      workOrderId: id,
      stockEffect: 'CONSUME',
      inventoryMovementId: { not: null },
      inventoryItemId: { not: null },
    }),
    select: { id: true, inventoryItemId: true, quantity: true },
  });

  for (const part of consumedParts) {
    if (!part.inventoryItemId) continue;
    const inventoryItem = await tx.inventoryItem.findFirst({
      where: TenantPrisma.where(tenantId, { id: part.inventoryItemId }),
      select: { id: true, materialId: true },
    });
    if (!inventoryItem) {
      throw new ConflictException('No se pudo revertir el stock de la orden');
    }
    await tx.inventoryItem.update({
      where: { id: inventoryItem.id },
      data: { onHand: { increment: part.quantity } },
    });
    await tx.inventoryMovement.create({
      data: TenantPrisma.createData(tenantId, {
        materialId: inventoryItem.materialId,
        inventoryItemId: inventoryItem.id,
        reason: 'WORKORDER_REVERT',
        deltaOnHand: part.quantity,
        deltaReserved: new Prisma.Decimal(0),
        note: `WO ${workOrder.internalNumber} delete part ${part.id}`,
      }),
    });
  }

  await tx.appointment.updateMany({
    where: TenantPrisma.where(tenantId, { workOrderId: id }),
    data: { workOrderId: null },
  });
  await tx.timeEntry.deleteMany({
    where: TenantPrisma.where(tenantId, { workOrderId: id }),
  });
  await tx.workOrderInspection.deleteMany({
    where: TenantPrisma.where(tenantId, { workOrderId: id }),
  });
  await tx.workOrderPart.deleteMany({
    where: TenantPrisma.where(tenantId, { workOrderId: id }),
  });
  await tx.workOrderServiceLabor.deleteMany({
    where: TenantPrisma.where(tenantId, { workOrderId: id }),
  });
  await tx.workOrderService.deleteMany({
    where: TenantPrisma.where(tenantId, { workOrderId: id }),
  });
  await tx.workOrderConsent.deleteMany({
    where: TenantPrisma.where(tenantId, { workOrderId: id }),
  });

  const result = await tx.workOrder.deleteMany({
    where: TenantPrisma.where(tenantId, { id }),
  });
  if (result.count === 0) throw new NotFoundException('Work order not found');
}
