import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { OrdersService } from './orders.service';

describe('OrdersService', () => {
  const prisma: any = { order: { count: jest.fn(), findMany: jest.fn(), findUnique: jest.fn() } };
  const service = new OrdersService(prisma);

  beforeEach(() => jest.clearAllMocks());

  it('scopes cashier order queries to their branch and their own orders', async () => {
    prisma.order.count.mockResolvedValue(0);
    prisma.order.findMany.mockResolvedValue([]);
    await service.list(
      { page: 1, limit: 25 },
      { id: 'cashier-1', role: UserRole.STAFF, branchId: 'branch-a' },
    );
    expect(prisma.order.count).toHaveBeenCalledWith({
      where: { branchId: 'branch-a', createdById: 'cashier-1' },
    });
    expect(prisma.order.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { branchId: 'branch-a', createdById: 'cashier-1' },
    }));
  });

  it('keeps manager order queries scoped to their branch', async () => {
    prisma.order.count.mockResolvedValue(0);
    prisma.order.findMany.mockResolvedValue([]);
    await service.list(
      { page: 1, limit: 25 },
      { id: 'manager-1', role: UserRole.MANAGER, branchId: 'branch-a' },
    );
    expect(prisma.order.count).toHaveBeenCalledWith({ where: { branchId: 'branch-a' } });
  });

  it('rejects access to a different branch', async () => {
    await expect(service.list(
      { page: 1, limit: 25, branchId: 'branch-b' },
      { id: 'cashier-1', role: UserRole.STAFF, branchId: 'branch-a' },
    )).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects a cashier from opening another cashier order in the same branch', async () => {
    prisma.order.findUnique.mockResolvedValue({
      id: 'order-1',
      branchId: 'branch-a',
      createdById: 'cashier-2',
    });
    await expect(service.get(
      'order-1',
      { id: 'cashier-1', role: UserRole.STAFF, branchId: 'branch-a' },
    )).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects owner sales creation, payment confirmation and cancellation', async () => {
    const owner = { id: 'owner-1', role: UserRole.OWNER, branchId: null };
    await expect(service.create({} as any, owner)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.confirmPayment('order-1', {} as any, owner)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.cancel('order-1', 'reason', owner)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
