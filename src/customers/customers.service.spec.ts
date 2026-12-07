import { BadRequestException } from '@nestjs/common';
import { CustomersService } from './customers.service';

describe('CustomersService', () => {
  const prisma: any = { customer: { findFirst: jest.fn() } };
  const service = new CustomersService(prisma);

  beforeEach(() => jest.clearAllMocks());

  it('finds an existing customer using a normalized Nigerian phone number', async () => {
    const customer = { id: 'customer-1', fullName: 'Peter', phone: '08157742598' };
    prisma.customer.findFirst.mockResolvedValue(customer);

    await expect(service.lookupByPhone('+234 815 774 2598')).resolves.toEqual({
      found: true,
      customer,
    });
    expect(prisma.customer.findFirst).toHaveBeenCalledWith({
      where: { phoneNormalized: '2348157742598' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, fullName: true, phone: true },
    });
  });

  it('returns a not-found result for a new phone number', async () => {
    prisma.customer.findFirst.mockResolvedValue(null);
    await expect(service.lookupByPhone('08157742598')).resolves.toEqual({
      found: false,
      customer: null,
    });
  });

  it('rejects an invalid phone number', async () => {
    await expect(service.lookupByPhone('123')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.customer.findFirst).not.toHaveBeenCalled();
  });
});
