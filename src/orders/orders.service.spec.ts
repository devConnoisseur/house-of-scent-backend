import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { OrdersService } from './orders.service';
describe('OrdersService', () => {
  const prisma: any = { order: { count: jest.fn(), findMany: jest.fn() } };
  const service = new OrdersService(prisma);
  beforeEach(() => jest.clearAllMocks());
  it('scopes staff order queries to their branch', async () => {
    prisma.order.count.mockResolvedValue(0); prisma.order.findMany.mockResolvedValue([]);
    await service.list({ page: 1, limit: 25 }, { id: 'staff', role: UserRole.STAFF, branchId: 'branch-a' });
    expect(prisma.order.count).toHaveBeenCalledWith({ where: { branchId: 'branch-a' } });
  });
  it('rejects access to a different branch', async () => {
    await expect(service.list({ page: 1, limit: 25, branchId: 'branch-b' }, { id: 'staff', role: UserRole.STAFF, branchId: 'branch-a' })).rejects.toBeInstanceOf(ForbiddenException);
  });
});
