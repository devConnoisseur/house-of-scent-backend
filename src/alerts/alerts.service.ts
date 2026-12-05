import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
export interface AlertsActor { role: UserRole; branchId: string | null; }
@Injectable()
export class AlertsService {
  constructor(private readonly prisma: PrismaService) {}
  async list(actor: AlertsActor, history: boolean) {
    const where: Prisma.LowStockAlertWhereInput = { ...(history ? {} : { isActive: true }) };
    if (actor.role !== UserRole.OWNER && actor.role !== UserRole.ADMIN) {
      if (!actor.branchId) throw new ForbiddenException('Account has no assigned branch');
      where.branchId = actor.branchId;
    }
    return this.prisma.lowStockAlert.findMany({
      where, include: {
        product: { select: { id: true, name: true, sku: true, imageUrl: true } },
        branch: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: history ? 250 : 100,
    });
  }
}
