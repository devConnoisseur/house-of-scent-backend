import { Prisma } from '@prisma/client';

export async function reconcileLowStock(
  tx: Prisma.TransactionClient, productId: string, branchId: string,
  quantityAvailable: number, reorderLevel: number,
): Promise<void> {
  const existing = await tx.lowStockAlert.findFirst({
    where: { productId, branchId, isActive: true },
  });
  const low = quantityAvailable <= reorderLevel;
  if (low && !existing) {
    await tx.lowStockAlert.create({
      data: { productId, branchId, quantityAvailable, reorderLevel, isActive: true },
    });
  } else if (low && existing) {
    await tx.lowStockAlert.update({ where: { id: existing.id },
      data: { quantityAvailable, reorderLevel } });
  } else if (!low && existing) {
    await tx.lowStockAlert.update({ where: { id: existing.id },
      data: { isActive: false, quantityAvailable, reorderLevel, resolvedAt: new Date() } });
  }
}
