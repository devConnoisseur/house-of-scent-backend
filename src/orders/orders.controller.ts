import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Request } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { AdminJwtPayload, JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { OrdersActor, OrdersService } from './orders.service';
import { OrdersQueryDto } from './dto/orders-query.dto';
type AuthenticatedRequest = Request & { user: AdminJwtPayload };
@ApiTags('Admin orders') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Controller('admin/orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}
  @Get() @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF)
  @ApiOperation({ summary: 'List incoming orders with status and channel filters' })
  list(@Query() q: OrdersQueryDto, @Req() req: AuthenticatedRequest) { return this.orders.list(q, req.user as OrdersActor); }
}
