import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { InventoryService } from './inventory.service';
describe('InventoryService', () => {
  const prisma: any = { product: {}, branch: {}, inventory: {}, stockMovement: {}, $transaction: jest.fn() };
  let service: InventoryService;
  beforeEach(() => { jest.clearAllMocks(); service = new InventoryService(prisma); });
  const dto = { productId: 'product-1', branchId: 'branch-1', quantity: 2 };
  const owner = { id: 'owner-1', role: UserRole.OWNER, branchId: null };
  it('records stock-in and movement atomically', async () => {
    prisma.$transaction.mockImplementation(async (cb: any) => cb({
      product: { findUnique: jest.fn().mockResolvedValue({ isActive: true }) },
      branch: { findUnique: jest.fn().mockResolvedValue({ isActive: true }) },
      $queryRaw: jest.fn().mockResolvedValue([{ quantity_on_hand: 4, quantity_reserved: 1 }]),
      lowStockAlert: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn() },
      inventory: { upsert: jest.fn(), update: jest.fn().mockResolvedValue({ quantityOnHand: 6, quantityReserved: 1 }) },
      stockMovement: { create: jest.fn().mockResolvedValue({ id: 'movement-1' }) },
    }));
    const result = await service.stockIn(dto, owner);
    expect(result.inventory.quantityAvailable).toBe(5);
    expect(result.movement.id).toBe('movement-1');
  });
  it('rejects stock-out below reserved quantity', async () => {
    prisma.$transaction.mockImplementation(async (cb: any) => cb({
      product: { findUnique: jest.fn().mockResolvedValue({ isActive: true }) },
      branch: { findUnique: jest.fn().mockResolvedValue({ isActive: true }) },
      $queryRaw: jest.fn().mockResolvedValue([{ quantity_on_hand: 4, quantity_reserved: 3 }]),
      lowStockAlert: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn() },
      inventory: { upsert: jest.fn() },
    }));
    await expect(service.stockOut(dto, owner)).rejects.toBeInstanceOf(BadRequestException);
  });
  it('blocks staff from another branch', async () => {
    await expect(service.stockIn(dto, { id: 'staff', role: UserRole.STAFF, branchId: 'branch-2' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
