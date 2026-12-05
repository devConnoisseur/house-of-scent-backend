import { ForbiddenException, Injectable } from '@nestjs/common';
import { OrderStatus, PaymentStatus, Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
export interface DashboardActor { id: string; role: UserRole; branchId: string | null; }
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}
  async summary(actor: DashboardActor) {
    const scoped = actor.role !== UserRole.OWNER && actor.role !== UserRole.ADMIN;
    if (scoped && !actor.branchId) throw new ForbiddenException('This account is not assigned to a branch');
    const branchId = scoped ? actor.branchId! : undefined;
    const orderWhere: Prisma.OrderWhereInput = branchId ? { branchId } : {};
    const inventoryWhere: Prisma.InventoryWhereInput = branchId ? { branchId } : {};
    const [products, categories, stockRows, pending, fulfilled, payments, recentOrders] = await Promise.all([
      this.prisma.product.count({ where: { isActive: true } }),
      this.prisma.productCategory.count({ where: { isActive: true } }),
      this.prisma.inventory.findMany({ where: inventoryWhere, include: { product: { select: { id: true, name: true, sku: true, costPrice: true, isActive: true } }, branch: { select: { name: true } } } }),
      this.prisma.order.count({ where: { ...orderWhere, status: OrderStatus.PENDING_PAYMENT } }),
      this.prisma.order.count({ where: { ...orderWhere, status: { in: [OrderStatus.PAID, OrderStatus.PROCESSING, OrderStatus.DISPATCHED, OrderStatus.DELIVERED] } } }),
      this.prisma.payment.aggregate({ where: { status: PaymentStatus.CONFIRMED, order: orderWhere }, _sum: { amount: true } }),
      this.prisma.order.findMany({ where: orderWhere, include: { customer: { select: { fullName: true, phone: true } }, items: true, branch: { select: { id: true, name: true, code: true } }, createdBy: { select: { id: true, name: true } } }, orderBy: { createdAt: 'desc' }, take: 10 }),
    ]);
    const activeStock = stockRows.filter(r => r.product.isActive);
    const low = activeStock.filter(r => r.quantityOnHand - r.quantityReserved <= r.reorderLevel);
    const stockUnits = activeStock.reduce((sum, r) => sum + r.quantityOnHand, 0);
    const stockValueAtCost = activeStock.reduce((sum, r) => sum + (r.product.costPrice ? Number(r.product.costPrice) * r.quantityOnHand : 0), 0);
    return {
      products: { active: products, categories },
      inventory: { stockUnits, stockValueAtCost: Number(stockValueAtCost.toFixed(2)), lowStockItems: low.length },
      orders: { pendingPayment: pending, paidOrFulfilled: fulfilled },
      sales: { confirmedPayments: Number(payments._sum.amount ?? 0) },
      lowStock: low.slice(0, 10).map(r => ({ productId: r.product.id, name: r.product.name, sku: r.product.sku, branch: r.branch.name, available: r.quantityOnHand - r.quantityReserved, reorderLevel: r.reorderLevel })),
      recentOrders,
      generatedAt: new Date().toISOString(),
    };
  }
}
