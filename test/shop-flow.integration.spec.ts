import { BadRequestException } from '@nestjs/common';
import { OrderStatus, PaymentMethod, PrismaClient, UserRole } from '@prisma/client';
import { OrdersService } from '../src/orders/orders.service';
import { ReportsService } from '../src/reports/reports.service';
import { SalesReportPeriod } from '../src/reports/dto/sales-report-query.dto';
import { PrismaService } from '../src/prisma/prisma.service';

const databaseSuite = process.env.RUN_DB_INTEGRATION === '1' ? describe : describe.skip;
databaseSuite('House of Scent local shop sales flow (PostgreSQL)', () => {
  const prisma = new PrismaClient();
  const orders = new OrdersService(prisma as unknown as PrismaService);
  const reports = new ReportsService(prisma as unknown as PrismaService);
  let branchId = '';
  let productId = '';
  let userId = '';
  let savedSettings: { shopName: string; address: string; city: string; phone: string; logoUrl: string; footerText: string } | null = null;
  const staff = () => ({ id: userId, role: UserRole.STAFF, branchId });
  const unique = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  beforeAll(async () => {
    await prisma.$connect();
    const settings = await prisma.shopSettings.findUnique({ where: { id: 'main' } });
    if (settings) savedSettings = { shopName: settings.shopName, address: settings.address, city: settings.city, phone: settings.phone, logoUrl: settings.logoUrl, footerText: settings.footerText };
    const branch = await prisma.branch.create({ data: { name: 'CI Test Shop ' + unique, code: 'CI-' + unique } });
    branchId = branch.id;
    const user = await prisma.user.create({ data: {
      name: 'CI Cashier', email: 'shop-ci-' + unique + '@example.invalid',
      passwordHash: 'not-a-real-password', role: UserRole.STAFF, branchId,
    } });
    userId = user.id;
    const product = await prisma.product.create({ data: {
      sku: 'CI-VOGUE-' + unique, name: 'CI Vogue Party',
      sellingPrice: 18000, costPrice: 12000, currency: 'NGN',
    } });
    productId = product.id;
    await prisma.inventory.create({ data: { branchId, productId, quantityOnHand: 50, reorderLevel: 10 } });
  });
  afterAll(async () => {
    if (branchId) {
      if (savedSettings) await prisma.shopSettings.update({ where: { id: 'main' }, data: savedSettings });
      await prisma.payment.deleteMany({ where: { order: { branchId } } });
      await prisma.orderItem.deleteMany({ where: { order: { branchId } } });
      await prisma.stockMovement.deleteMany({ where: { branchId } });
      await prisma.lowStockAlert.deleteMany({ where: { branchId } });
      await prisma.order.deleteMany({ where: { branchId } });
      await prisma.inventory.deleteMany({ where: { branchId } });
      await prisma.product.delete({ where: { id: productId } });
      await prisma.user.delete({ where: { id: userId } });
      await prisma.branch.delete({ where: { id: branchId } });
    }
    await prisma.$disconnect();
  });

  it('applies cashier special pricing without modifying the catalogue, reserves stock, pays once, prints a branded receipt and reports the sale', async () => {
    const created = await orders.create({
      branchId, items: [{ productId, quantity: 12, unitPrice: 16000, priceAdjustmentReason: 'Loyal walk-in client' }],
      discount: 1000, discountReason: 'One-time manager promotion',
    }, staff());
    expect(created.status).toBe(OrderStatus.PENDING_PAYMENT);
    expect(Number(created.subtotal)).toBe(216000);
    expect(Number(created.discount)).toBe(25000);
    expect(Number(created.total)).toBe(191000);
    const reserved = await prisma.inventory.findUniqueOrThrow({ where: { productId_branchId: { productId, branchId } } });
    expect(reserved.quantityOnHand).toBe(50);
    expect(reserved.quantityReserved).toBe(12);
    const baseProduct = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
    expect(Number(baseProduct.sellingPrice)).toBe(18000);

    const paid = await orders.confirmPayment(created.id, { method: PaymentMethod.CASH }, staff());
    expect(paid.status).toBe(OrderStatus.PAID);
    expect(paid.receiptNumber).toMatch(/^RCP-/);
    expect(paid.receiptBrand).toBeTruthy();
    const afterPayment = await prisma.inventory.findUniqueOrThrow({ where: { productId_branchId: { productId, branchId } } });
    expect(afterPayment.quantityOnHand).toBe(38);
    expect(afterPayment.quantityReserved).toBe(0);
    const paidAgain = await orders.confirmPayment(created.id, { method: PaymentMethod.CASH }, staff());
    expect('alreadyPaid' in paidAgain && paidAgain.alreadyPaid).toBe(true);
    expect(await prisma.payment.count({ where: { orderId: created.id } })).toBe(1);
    expect(await prisma.stockMovement.count({ where: { referenceId: created.id, type: 'SALE' } })).toBe(1);

    const oldReceipt = await orders.receipt(created.id, staff());
    const originalBrand = JSON.stringify(oldReceipt.receiptBrand);
    await prisma.shopSettings.update({ where: { id: 'main' }, data: { shopName: 'CHANGED AFTER PAYMENT' } });
    const sameReceipt = await orders.receipt(created.id, staff());
    expect(JSON.stringify(sameReceipt.receiptBrand)).toBe(originalBrand);

    const today = new Date(Date.now() + 3600000).toISOString().slice(0, 10);
    const sales = await reports.sales({ period: SalesReportPeriod.DAILY, date: today }, { role: UserRole.OWNER, branchId: null });
    expect(sales.totals.paidOrders).toBeGreaterThanOrEqual(1);
    expect(sales.byCashier.some(c => c.cashierId === userId)).toBe(true);
  });

  it('serializes simultaneous checkout reservations from different cashier laptops', async () => {
    const attempts = await Promise.allSettled([
      orders.create({ branchId, items: [{ productId, quantity: 25 }] }, staff()),
      orders.create({ branchId, items: [{ productId, quantity: 25 }] }, staff()),
    ]);
    const saved = attempts.filter(x => x.status === 'fulfilled');
    const rejected = attempts.filter(x => x.status === 'rejected');
    expect(saved).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    if (saved[0].status === 'fulfilled') {
      await orders.cancel(saved[0].value.id, 'Concurrent checkout test cleanup', staff());
    }
    const stock = await prisma.inventory.findUniqueOrThrow({ where: { productId_branchId: { productId, branchId } } });
    expect(stock.quantityReserved).toBe(0);
    expect(stock.quantityOnHand).toBe(38);
  });

  it('raises low-stock alerts on pending reservation, clears them on cancellation and rejects overselling', async () => {
    const pending = await orders.create({
      branchId, items: [{ productId, quantity: 30 }],
    }, staff());
    const alert = await prisma.lowStockAlert.findFirst({ where: { branchId, productId, isActive: true } });
    expect(alert?.quantityAvailable).toBe(8);
    await orders.cancel(pending.id, 'Customer changed their mind', staff());
    expect(await prisma.lowStockAlert.count({ where: { branchId, productId, isActive: true } })).toBe(0);
    expect(await prisma.lowStockAlert.count({ where: { branchId, productId, isActive: false } })).toBe(1);
    const stock = await prisma.inventory.findUniqueOrThrow({ where: { productId_branchId: { productId, branchId } } });
    expect(stock.quantityOnHand).toBe(38);
    expect(stock.quantityReserved).toBe(0);
    await expect(orders.create({ branchId, items: [{ productId, quantity: 40 }] }, staff())).rejects.toBeInstanceOf(BadRequestException);
  });
});
