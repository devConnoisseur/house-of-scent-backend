import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, StockMovementType, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { reconcileLowStock } from './low-stock.helper';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { InventoryQueryDto } from './dto/inventory-query.dto';
import { SetReorderLevelDto } from './dto/set-reorder-level.dto';
import { StockChangeDto } from './dto/stock-change.dto';
export interface InventoryActor { id: string; role: UserRole; branchId: string | null; }
@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}
  private assertBranch(actor: InventoryActor, branchId: string) {
    if (actor.role !== UserRole.OWNER && actor.role !== UserRole.ADMIN && actor.branchId !== branchId) {
      throw new ForbiddenException('You can only access inventory for your assigned branch');
    }
  }
  private scopedBranch(actor: InventoryActor, requested?: string) {
    if (actor.role === UserRole.OWNER || actor.role === UserRole.ADMIN) return requested;
    if (!actor.branchId) throw new ForbiddenException('This account is not assigned to a branch');
    if (requested && requested !== actor.branchId) throw new ForbiddenException('You can only access inventory for your assigned branch');
    return actor.branchId;
  }
  async list(q: InventoryQueryDto, actor: InventoryActor) {
    const branchId = this.scopedBranch(actor, q.branchId);
    const where: Prisma.InventoryWhereInput = { ...(branchId ? { branchId } : {}), ...(q.productId ? { productId: q.productId } : {}) };
    const [total, rows] = await Promise.all([
      this.prisma.inventory.count({ where }),
      this.prisma.inventory.findMany({ where, include: { product: { include: { category: true } }, branch: { select: { id: true, name: true, code: true } } }, orderBy: [{ quantityOnHand: 'asc' }, { updatedAt: 'desc' }], skip: (q.page - 1) * q.limit, take: q.limit }),
    ]);
    return { data: rows.map(r => ({ ...r, quantityAvailable: r.quantityOnHand - r.quantityReserved })), pagination: { page: q.page, limit: q.limit, total, pages: Math.ceil(total / q.limit) } };
  }
  stockIn(dto: StockChangeDto, actor: InventoryActor) { return this.changeStock(dto.productId, dto.branchId, dto.quantity, StockMovementType.RESTOCK, dto.note, actor); }
  stockOut(dto: StockChangeDto, actor: InventoryActor) { return this.changeStock(dto.productId, dto.branchId, -dto.quantity, StockMovementType.STOCK_OUT, dto.note, actor); }
  adjust(dto: AdjustStockDto, actor: InventoryActor) {
    if (!dto.quantityChange) throw new BadRequestException('Adjustment quantity cannot be zero');
    return this.changeStock(dto.productId, dto.branchId, dto.quantityChange, StockMovementType.ADJUSTMENT, dto.note, actor);
  }
  private async changeStock(productId: string, branchId: string, delta: number, type: StockMovementType, note: string | undefined, actor: InventoryActor) {
    this.assertBranch(actor, branchId);
    return this.prisma.$transaction(async tx => {
      const product = await tx.product.findUnique({ where: { id: productId }, select: { id: true, isActive: true } });
      if (!product?.isActive) throw new NotFoundException('Active product not found');
      const branch = await tx.branch.findUnique({ where: { id: branchId }, select: { id: true, isActive: true } });
      if (!branch?.isActive) throw new NotFoundException('Active branch not found');
      await tx.inventory.upsert({
        where: { productId_branchId: { productId, branchId } },
        create: { productId, branchId, quantityOnHand: 0, quantityReserved: 0 },
        update: {},
      });
      const rows = await tx.$queryRaw<Array<{ quantity_on_hand: number; quantity_reserved: number }>>`SELECT quantity_on_hand, quantity_reserved FROM inventory WHERE product_id = ${productId}::uuid AND branch_id = ${branchId}::uuid FOR UPDATE`;
      const current = rows[0];
      if (!current) throw new NotFoundException('Inventory record not found');
      const next = current.quantity_on_hand + delta;
      if (next < current.quantity_reserved) throw new BadRequestException('Stock change would reduce on-hand quantity below reserved stock');
      if (next < 0) throw new BadRequestException('Insufficient stock for this operation');
      const inventory = await tx.inventory.update({ where: { productId_branchId: { productId, branchId } }, data: { quantityOnHand: next } });
      await reconcileLowStock(tx, productId, branchId, inventory.quantityOnHand - inventory.quantityReserved, inventory.reorderLevel);
      const movement = await tx.stockMovement.create({ data: {
        productId, branchId, createdById: actor.id, type, quantityChange: delta,
        quantityOnHandAfter: inventory.quantityOnHand, quantityReservedAfter: inventory.quantityReserved,
        note: note?.trim() || null,
      } });
      return { inventory: { ...inventory, quantityAvailable: inventory.quantityOnHand - inventory.quantityReserved }, movement };
    });
  }
  async setReorderLevel(dto: SetReorderLevelDto, actor: InventoryActor) {
    this.assertBranch(actor, dto.branchId);
    return this.prisma.$transaction(async tx => {
      const branch = await tx.branch.findUnique({ where: { id: dto.branchId }, select: { id: true, isActive: true } });
      if (!branch?.isActive) throw new NotFoundException('Active branch not found');
      const product = await tx.product.findUnique({ where: { id: dto.productId }, select: { id: true, isActive: true } });
      if (!product?.isActive) throw new NotFoundException('Active product not found');
      await tx.inventory.upsert({
        where: { productId_branchId: { productId: dto.productId, branchId: dto.branchId } },
        create: { productId: dto.productId, branchId: dto.branchId },
        update: {},
      });
      await tx.$queryRaw`SELECT id FROM inventory WHERE product_id = ${dto.productId}::uuid AND branch_id = ${dto.branchId}::uuid FOR UPDATE`;
      const inventory = await tx.inventory.update({
        where: { productId_branchId: { productId: dto.productId, branchId: dto.branchId } },
        data: { reorderLevel: dto.reorderLevel },
      });
      await reconcileLowStock(tx, dto.productId, dto.branchId,
        inventory.quantityOnHand - inventory.quantityReserved, inventory.reorderLevel);
      return inventory;
    });
  }
  async lowStock(q: InventoryQueryDto, actor: InventoryActor) {
    const branchId = this.scopedBranch(actor, q.branchId);
    const rows = await this.prisma.inventory.findMany({ where: { ...(branchId ? { branchId } : {}) }, include: { product: { include: { category: true } }, branch: { select: { id: true, name: true, code: true } } }, orderBy: [{ branch: { name: 'asc' } }, { quantityOnHand: 'asc' }] });
    return rows.filter(r => r.quantityOnHand - r.quantityReserved <= r.reorderLevel).map(r => ({ ...r, quantityAvailable: r.quantityOnHand - r.quantityReserved }));
  }
  async movements(q: InventoryQueryDto, actor: InventoryActor) {
    const branchId = this.scopedBranch(actor, q.branchId);
    const where: Prisma.StockMovementWhereInput = {
      ...(branchId ? { branchId } : {}), ...(q.productId ? { productId: q.productId } : {}),
      ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) } } : {}),
    };
    const [total, data] = await Promise.all([
      this.prisma.stockMovement.count({ where }),
      this.prisma.stockMovement.findMany({ where, include: { product: { select: { id: true, name: true, sku: true } }, branch: { select: { id: true, name: true, code: true } }, createdBy: { select: { id: true, name: true, email: true } } }, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit }),
    ]);
    return { data, pagination: { page: q.page, limit: q.limit, total, pages: Math.ceil(total / q.limit) } };
  }
}
