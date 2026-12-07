import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { OrderChannel, OrderStatus, PaymentMethod, PaymentStatus, Prisma, StockMovementType, UserRole } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { reconcileLowStock } from '../inventory/low-stock.helper';
import { DEFAULT_SHOP_SETTINGS } from '../settings/settings.service';
import { normalizeCustomerPhone } from '../customers/normalize-customer-phone';
import { OrdersQueryDto } from './dto/orders-query.dto';
import { CreateOrderDto } from './dto/create-order.dto';
import { ConfirmPaymentDto } from './dto/confirm-payment.dto';
export interface OrdersActor { id: string; role: UserRole; branchId: string | null; }
const money = (value: Prisma.Decimal | number | string) => Math.round(Number(value) * 100);
const fromKobo = (amount: number) => new Prisma.Decimal(amount).div(100);
const MAX_KOBO = 999999999999;

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}
  private assertBranch(actor: OrdersActor, branchId: string) {
    if (actor.role !== UserRole.OWNER && actor.role !== UserRole.ADMIN && actor.branchId !== branchId) {
      throw new ForbiddenException('Only orders at your assigned branch are accessible');
    }
  }
  private assertOrderAccess<T extends { branchId: string | null; createdById: string | null }>(
    actor: OrdersActor,
    order: T,
  ): asserts order is T & { branchId: string } {
    if (!order.branchId) throw new BadRequestException('Order does not have a branch');
    this.assertBranch(actor, order.branchId);
    if (actor.role === UserRole.STAFF && order.createdById !== actor.id) {
      throw new ForbiddenException('You can only access orders you created');
    }
  }

  private assertSalesOperator(actor: OrdersActor) {
    if (actor.role === UserRole.OWNER) {
      throw new ForbiddenException('Owner accounts are read-only for sales operations');
    }
  }

  private async findScoped(id: string, actor: OrdersActor) {
    const order = await this.prisma.order.findUnique({ where: { id }, include: {
      customer: true, branch: true,
      items: true, payments: { orderBy: { createdAt: 'desc' } },
      createdBy: { select: { id: true, name: true } },
    } });
    if (!order) throw new NotFoundException('Order not found');
    this.assertOrderAccess(actor, order);
    return order;
  }
  async list(q: OrdersQueryDto, actor: OrdersActor) {
    const where: Prisma.OrderWhereInput = {};
    if (actor.role !== UserRole.OWNER && actor.role !== UserRole.ADMIN) {
      if (!actor.branchId) throw new ForbiddenException('This account is not assigned to a branch');
      if (q.branchId && q.branchId !== actor.branchId) throw new ForbiddenException('You can only view orders for your assigned branch');
      where.branchId = actor.branchId;
      if (actor.role === UserRole.STAFF) where.createdById = actor.id;
    } else if (q.branchId) where.branchId = q.branchId;
    if (q.status) where.status = q.status;
    if (q.channel) where.channel = q.channel;
    if (q.from || q.to) where.createdAt = { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) };
    const [total, data] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({ where, include: {
        customer: { select: { id: true, fullName: true, email: true, phone: true } },
        branch: { select: { id: true, name: true, code: true } }, items: true,
        payments: { orderBy: { createdAt: 'desc' } }, createdBy: { select: { id: true, name: true, email: true } },
      }, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit }),
    ]);
    return { data, pagination: { page: q.page, limit: q.limit, total, pages: Math.ceil(total / q.limit) } };
  }
  get(id: string, actor: OrdersActor) { return this.findScoped(id, actor); }

  async create(dto: CreateOrderDto, actor: OrdersActor) {
    this.assertSalesOperator(actor);
    this.assertBranch(actor, dto.branchId);
    const ids = dto.items.map(row => row.productId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('A product must appear only once per order; increase its quantity instead');
    }
    if ((dto.discount ?? 0) > 0 && !dto.discountReason?.trim()) {
      throw new BadRequestException('A discount reason is required');
    }
    return this.prisma.$transaction(async tx => {
      const branch = await tx.branch.findUnique({ where: { id: dto.branchId } });
      if (!branch?.isActive) throw new NotFoundException('Active shop branch not found');
      const products = await tx.product.findMany({ where: { id: { in: ids } } });
      const byId = new Map(products.map(p => [p.id, p]));
      const sorted = [...dto.items].sort((a, b) => a.productId.localeCompare(b.productId));
      const lines: Array<{
        productId: string; productName: string; sku: string; quantity: number;
        unitPrice: Prisma.Decimal; listedUnitPrice: Prisma.Decimal; lineTotal: Prisma.Decimal;
        discountAmount: Prisma.Decimal; priceAdjustmentReason: string | null;
      }> = [];
      let subtotalKobo = 0;
      let discountsKobo = 0;
      for (const row of sorted) {
        const product = byId.get(row.productId);
        if (!product?.isActive) throw new NotFoundException('Active product not found for order item');
        const listKobo = money(product.sellingPrice);
        const actualKobo = row.unitPrice === undefined ? listKobo : money(row.unitPrice);
        if (actualKobo < 1 || actualKobo > listKobo) {
          throw new BadRequestException('Special price must be positive and cannot exceed catalog price');
        }
        if (actualKobo !== listKobo && !row.priceAdjustmentReason?.trim()) {
          throw new BadRequestException('A reason is required for every special price');
        }
        const listTotal = listKobo * row.quantity;
        const actualTotal = actualKobo * row.quantity;
        if (listTotal > MAX_KOBO || actualTotal > MAX_KOBO) throw new BadRequestException('Order amount is too large');
        subtotalKobo += listTotal;
        discountsKobo += listTotal - actualTotal;
        if (subtotalKobo > MAX_KOBO) throw new BadRequestException('Order amount is too large');
        const stock = await tx.$queryRaw<Array<{ quantity_on_hand: number; quantity_reserved: number; reorder_level: number }>>`
          SELECT quantity_on_hand, quantity_reserved, reorder_level FROM inventory
          WHERE product_id = ${row.productId}::uuid AND branch_id = ${dto.branchId}::uuid FOR UPDATE
        `;
        if (!stock[0] || stock[0].quantity_on_hand - stock[0].quantity_reserved < row.quantity) {
          throw new BadRequestException('Insufficient available stock for ' + product.name);
        }
        lines.push({
          productId: product.id, productName: product.name, sku: product.sku, quantity: row.quantity,
          listedUnitPrice: fromKobo(listKobo), unitPrice: fromKobo(actualKobo),
          lineTotal: fromKobo(actualTotal), discountAmount: fromKobo(listTotal - actualTotal),
          priceAdjustmentReason: actualKobo === listKobo ? null : row.priceAdjustmentReason?.trim() ?? null,
        });
      }
      const fixedDiscountKobo = money(dto.discount ?? 0);
      const discountKobo = discountsKobo + fixedDiscountKobo;
      const totalKobo = subtotalKobo - discountKobo;
      if (totalKobo < 1) throw new BadRequestException('Discount cannot reduce the order total to zero or below');
      let customerId: string | undefined;
      const customerPhone = dto.customerPhone?.trim() || null;
      const normalizedPhone = normalizeCustomerPhone(customerPhone);
      if (customerPhone && !normalizedPhone) {
        throw new BadRequestException('Enter a valid customer phone number.');
      }
      if (normalizedPhone) {
        const existingCustomer = await tx.customer.findFirst({
          where: { phoneNormalized: normalizedPhone },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        });
        if (existingCustomer) {
          const customer = await tx.customer.update({
            where: { id: existingCustomer.id },
            data: {
              fullName: dto.customerName?.trim() || existingCustomer.fullName,
              phone: customerPhone,
              phoneNormalized: normalizedPhone,
            },
          });
          customerId = customer.id;
        } else {
          if (!dto.customerName?.trim()) {
            throw new BadRequestException('Enter the customer name for a new phone number.');
          }
          const customer = await tx.customer.create({
            data: {
              fullName: dto.customerName.trim(),
              phone: customerPhone,
              phoneNormalized: normalizedPhone,
            },
          });
          customerId = customer.id;
        }
      } else if (dto.customerName?.trim()) {
        const customer = await tx.customer.create({
          data: { fullName: dto.customerName.trim(), phone: null, phoneNormalized: null },
        });
        customerId = customer.id;
      }
      const id = randomUUID();
      const order = await tx.order.create({ data: {
        id, orderNumber: 'ORD-' + id.replace(/-/g, '').slice(0, 16).toUpperCase(),
        channel: OrderChannel.IN_STORE, status: OrderStatus.PENDING_PAYMENT, branchId: dto.branchId,
        createdById: actor.id, customerId, subtotal: fromKobo(subtotalKobo), discount: fromKobo(discountKobo),
        discountReason: fixedDiscountKobo ? dto.discountReason?.trim() : null,
        total: fromKobo(totalKobo), shippingFee: 0,
        items: { create: lines },
      }, include: { items: true, customer: true, createdBy: { select: { id: true, name: true } } } });
      for (const row of sorted) {
        const stock = await tx.inventory.update({
          where: { productId_branchId: { productId: row.productId, branchId: dto.branchId } },
          data: { quantityReserved: { increment: row.quantity } },
        });
        await tx.stockMovement.create({ data: {
          productId: row.productId, branchId: dto.branchId, type: StockMovementType.RESERVATION,
          quantityReservedChange: row.quantity, quantityOnHandAfter: stock.quantityOnHand,
          quantityReservedAfter: stock.quantityReserved, referenceType: 'ORDER', referenceId: order.id,
          createdById: actor.id, note: 'Pending order reservation',
        } });
        await reconcileLowStock(tx, row.productId, dto.branchId, stock.quantityOnHand - stock.quantityReserved, stock.reorderLevel);
      }
      return order;
    }, { timeout: 15000 });
  }

  async confirmPayment(id: string, dto: ConfirmPaymentDto, actor: OrdersActor) {
    this.assertSalesOperator(actor);
    if (dto.method === PaymentMethod.ONLINE_GATEWAY) {
      throw new BadRequestException('Online payment must be verified by a payment gateway');
    }
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
      const order = await tx.order.findUnique({ where: { id }, include: {
        items: true, customer: true, branch: true,
        payments: { orderBy: { createdAt: 'desc' } },
        createdBy: { select: { id: true, name: true } },
      } });
      if (!order) throw new NotFoundException('Order not found');
      this.assertOrderAccess(actor, order);
      if (order.status !== OrderStatus.PENDING_PAYMENT) {
        if (order.status === OrderStatus.PAID && order.receiptNumber) {
          return { ...order, alreadyPaid: true };
        }
        throw new ConflictException('Only pending orders can be paid');
      }
      if (order.channel !== OrderChannel.IN_STORE) throw new BadRequestException('Not a shop checkout order');
      const sorted = [...order.items].sort((a, b) => a.productId.localeCompare(b.productId));
      for (const row of sorted) {
        const stock = await tx.$queryRaw<Array<{ quantity_on_hand: number; quantity_reserved: number; reorder_level: number }>>`
          SELECT quantity_on_hand, quantity_reserved, reorder_level FROM inventory
          WHERE product_id = ${row.productId}::uuid AND branch_id = ${order.branchId}::uuid FOR UPDATE
        `;
        if (!stock[0] || stock[0].quantity_reserved < 0) {
          throw new BadRequestException('Inventory record unavailable');
        }
        if (stock[0].quantity_reserved < row.quantity || stock[0].quantity_on_hand < row.quantity) {
          throw new BadRequestException('Reserved stock is inconsistent, payment cannot be confirmed');
        }
      }
      for (const row of sorted) {
        const stock = await tx.inventory.update({
          where: { productId_branchId: { productId: row.productId, branchId: order.branchId } },
          data: { quantityOnHand: { decrement: row.quantity }, quantityReserved: { decrement: row.quantity } },
        });
        await tx.stockMovement.create({ data: {
          productId: row.productId, branchId: order.branchId, type: StockMovementType.SALE,
          quantityChange: -row.quantity, quantityReservedChange: -row.quantity,
          quantityOnHandAfter: stock.quantityOnHand, quantityReservedAfter: stock.quantityReserved,
          referenceType: 'ORDER', referenceId: order.id, createdById: actor.id,
          note: 'Paid shop order',
        } });
        await reconcileLowStock(tx, row.productId, order.branchId,
          stock.quantityOnHand - stock.quantityReserved, stock.reorderLevel);
      }
      const setting = await tx.shopSettings.findUnique({ where: { id: 'main' } });
      const brand = setting ? {
        shopName: setting.shopName, address: setting.address, city: setting.city,
        phone: setting.phone, logoUrl: setting.logoUrl, footerText: setting.footerText,
      } : DEFAULT_SHOP_SETTINGS;
      const receiptNumber = 'RCP-' + new Date().getUTCFullYear() + '-' + order.id.replace(/-/g, '').slice(0, 16).toUpperCase();
      const now = new Date();
      await tx.payment.create({ data: {
        orderId: order.id, method: dto.method, status: PaymentStatus.CONFIRMED,
        amount: order.total, reference: dto.reference?.trim() || null,
        confirmedAt: now, confirmedById: actor.id,
      } });
      return tx.order.update({ where: { id: order.id }, data: {
        status: OrderStatus.PAID, paidAt: now, receiptIssuedAt: now,
        receiptNumber, receiptBrand: brand,
      }, include: {
        items: true, customer: true, branch: true,
        payments: { orderBy: { createdAt: 'desc' } },
        createdBy: { select: { id: true, name: true } },
      } });
    }, { timeout: 15000 });
  }

  async cancel(id: string, reason: string, actor: OrdersActor) {
    this.assertSalesOperator(actor);
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
      const order = await tx.order.findUnique({ where: { id }, include: { items: true } });
      if (!order) throw new NotFoundException('Order not found');
      this.assertOrderAccess(actor, order);
      if (order.status !== OrderStatus.PENDING_PAYMENT) throw new ConflictException('Only pending orders can be cancelled');
      const sorted = [...order.items].sort((a,b) => a.productId.localeCompare(b.productId));
      for (const item of sorted) {
        const stock = await tx.$queryRaw<Array<{ quantity_reserved: number }>>`
          SELECT quantity_reserved FROM inventory
          WHERE product_id = ${item.productId}::uuid AND branch_id = ${order.branchId}::uuid FOR UPDATE
        `;
        if (!stock[0] || stock[0].quantity_reserved < item.quantity) throw new BadRequestException('Cannot release an invalid reservation');
      }
      for (const item of sorted) {
        const stock = await tx.inventory.update({
          where: { productId_branchId: { productId: item.productId, branchId: order.branchId } },
          data: { quantityReserved: { decrement: item.quantity } },
        });
        await tx.stockMovement.create({ data: {
          productId: item.productId, branchId: order.branchId, type: StockMovementType.RESERVATION_RELEASE,
          quantityReservedChange: -item.quantity, quantityOnHandAfter: stock.quantityOnHand,
          quantityReservedAfter: stock.quantityReserved, referenceType: 'ORDER', referenceId: order.id,
          createdById: actor.id, note: reason.trim(),
        } });
        await reconcileLowStock(tx, item.productId, order.branchId,
          stock.quantityOnHand - stock.quantityReserved, stock.reorderLevel);
      }
      return tx.order.update({ where: { id: order.id }, data: { status: OrderStatus.CANCELLED, cancellationReason: reason.trim() } });
    }, { timeout: 15000 });
  }

  async receipt(id: string, actor: OrdersActor) {
    const order = await this.findScoped(id, actor);
    if (!order.receiptNumber || !order.paidAt) throw new BadRequestException('A receipt is available only for paid orders');
    return { ...order, receiptBrand: order.receiptBrand ?? DEFAULT_SHOP_SETTINGS };
  }
}
