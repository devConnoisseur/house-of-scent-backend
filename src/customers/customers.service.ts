import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeCustomerPhone } from './normalize-customer-phone';

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async lookupByPhone(phone: string) {
    const phoneNormalized = normalizeCustomerPhone(phone);
    if (!phoneNormalized) {
      throw new BadRequestException('Enter a valid customer phone number.');
    }

    const customer = await this.prisma.customer.findFirst({
      where: { phoneNormalized },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, fullName: true, phone: true },
    });

    return customer
      ? { found: true, customer }
      : { found: false, customer: null };
  }
}
