import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { DashboardService } from './dashboard.service';

describe('DashboardService', () => {
  const prisma: any = {
    product: { count: jest.fn() },
    productCategory: { count: jest.fn() },
    inventory: { findMany: jest.fn() },
    order: { count: jest.fn(), findMany: jest.fn() },
    payment: { aggregate: jest.fn() },
  };
  const service = new DashboardService(prisma);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.product.count.mockResolvedValue(0);
    prisma.productCategory.count.mockResolvedValue(0);
    prisma.inventory.findMany.mockResolvedValue([]);
    prisma.order.count.mockResolvedValue(0);
    prisma.order.findMany.mockResolvedValue([]);
    prisma.payment.aggregate.mockResolvedValue({ _sum: { amount: null } });
  });

  it('rejects branch-scoped users without an assigned branch', async () => {
    await expect(service.summary({
      id: 'staff-1',
      role: UserRole.STAFF,
      branchId: null,
    })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('returns business-wide sales and order data to the owner only', async () => {
    const result = await service.summary({
      id: 'owner-1',
      role: UserRole.OWNER,
      branchId: null,
    });

    expect(prisma.inventory.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {} }));
    expect(prisma.order.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {} }));
    expect(result.sales).toEqual({ confirmedPayments: 0 });
    expect(result.orders).toHaveProperty('paidOrFulfilled', 0);
  });

  it('scopes cashier dashboard orders and pending counts to that cashier', async () => {
    const result = await service.summary({
      id: 'cashier-1',
      role: UserRole.STAFF,
      branchId: 'branch-1',
    });

    expect(prisma.order.count).toHaveBeenCalledWith({
      where: { branchId: 'branch-1', createdById: 'cashier-1', status: 'PENDING_PAYMENT' },
    });
    expect(prisma.order.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { branchId: 'branch-1', createdById: 'cashier-1' },
    }));
    expect(result).not.toHaveProperty('sales');
    expect(result.orders).not.toHaveProperty('paidOrFulfilled');
  });

  it('keeps manager inventory and orders scoped to the assigned branch without sales evaluations', async () => {
    const result = await service.summary({
      id: 'manager-1',
      role: UserRole.MANAGER,
      branchId: 'branch-1',
    });

    expect(prisma.inventory.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { branchId: 'branch-1' } }));
    expect(prisma.order.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { branchId: 'branch-1' } }));
    expect(result).not.toHaveProperty('sales');
  });
});
