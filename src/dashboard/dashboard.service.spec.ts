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

  it('returns a business-wide summary for the owner and includes branch and cashier on recent orders', async () => {
    await service.summary({
      id: 'owner-1',
      role: UserRole.OWNER,
      branchId: null,
    });

    expect(prisma.inventory.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: {} }),
    );
    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {},
        include: expect.objectContaining({
          branch: { select: { id: true, name: true, code: true } },
          createdBy: { select: { id: true, name: true } },
        }),
      }),
    );
  });

  it('scopes manager summaries to the assigned branch', async () => {
    await service.summary({
      id: 'manager-1',
      role: UserRole.MANAGER,
      branchId: 'branch-1',
    });

    expect(prisma.inventory.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { branchId: 'branch-1' } }),
    );
    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { branchId: 'branch-1' } }),
    );
  });
});
