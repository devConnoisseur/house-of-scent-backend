import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { OrdersQueryDto } from './dto/orders-query.dto';
export interface OrdersActor { id: string; role: UserRole; branchId: string | null; }
@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}
  async list(q: OrdersQueryDto, actor: OrdersActor) {
    const where: Prisma.OrderWhereInput = {};
    if (actor.role !== UserRole.OWNER && actor.role !== UserRole.ADMIN) {
      if (!actor.branchId) throw new ForbiddenException('This account is not assigned to a branch');
      if (q.branchId && q.branchId !== actor.branchId) throw new ForbiddenException('You can only view orders for your assigned branch');
      where.branchId = actor.branchId;
    } else if (q.branchId) where.branchId = q.branchId;
    if (q.status) where.status = q.status;
    if (q.channel) where.channel = q.channel;
    if (q.from || q.to) where.createdAt = { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) };
    const [total, data] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({ where, include: { customer: { select: { id: true, fullName: true, email: true, phone: true } }, branch: { select: { id: true, name: true, code: true } }, items: true, payments: { orderBy: { createdAt: 'desc' } }, createdBy: { select: { id: true, name: true, email: true } } }, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit }),
    ]);
    return { data, pagination: { page: q.page, limit: q.limit, total, pages: Math.ceil(total / q.limit) } };
  }
}
