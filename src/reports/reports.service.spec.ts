import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ReportsService } from './reports.service';
import { SalesReportPeriod } from './dto/sales-report-query.dto';

describe('ReportsService', () => {
  const prisma: any = { order: { findMany: jest.fn(), count: jest.fn() } };
  const service = new ReportsService(prisma);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.order.findMany.mockResolvedValue([]);
    prisma.order.count.mockResolvedValue(0);
  });

  it('restricts company sales reports to the owner', async () => {
    await expect(service.sales(
      { period: SalesReportPeriod.DAILY },
      { role: UserRole.STAFF, branchId: 'branch-1' },
    )).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.sales(
      { period: SalesReportPeriod.DAILY },
      { role: UserRole.MANAGER, branchId: 'branch-1' },
    )).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.sales(
      { period: SalesReportPeriod.DAILY },
      { role: UserRole.ADMIN, branchId: null },
    )).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects invalid dates for owner reports', async () => {
    await expect(service.sales(
      { period: SalesReportPeriod.DAILY, date: '2026-02-30' },
      { role: UserRole.OWNER, branchId: null },
    )).rejects.toBeInstanceOf(BadRequestException);
  });

  it('returns daily totals for the owner in Lagos time', async () => {
    const result = await service.sales(
      { period: SalesReportPeriod.DAILY, date: '2026-12-05' },
      { role: UserRole.OWNER, branchId: null },
    );
    expect(result.totals.paidOrders).toBe(0);
    expect(result.timezone).toBe('Africa/Lagos');
    expect(result.from.toISOString()).toBe('2026-12-04T23:00:00.000Z');
  });

  it('returns only the signed-in cashier daily totals and their outstanding pending orders', async () => {
    prisma.order.findMany.mockResolvedValue([{
      total: 1200,
      discount: 100,
      payments: [{ status: 'CONFIRMED' }],
      items: [{ quantity: 2 }],
    }]);
    prisma.order.count.mockResolvedValue(3);

    const result = await service.myDailySales('cashier-1');

    expect(prisma.order.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        channel: 'IN_STORE',
        createdById: 'cashier-1',
        paidAt: expect.objectContaining({ gte: expect.any(Date), lt: expect.any(Date) }),
      }),
    }));
    expect(prisma.order.count).toHaveBeenCalledWith({
      where: { channel: 'IN_STORE', status: 'PENDING_PAYMENT', createdById: 'cashier-1' },
    });
    expect(result.totals).toEqual({
      paidOrders: 1,
      unitsSold: 2,
      discounts: 100,
      netSales: 1200,
      pendingOrders: 3,
    });
    expect(result.timezone).toBe('Africa/Lagos');
  });
});
