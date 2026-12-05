import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Request } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { AdminJwtPayload, JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { OrdersService } from './orders.service';
import { OrdersQueryDto } from './dto/orders-query.dto';
import { CreateOrderDto } from './dto/create-order.dto';
import { ConfirmPaymentDto } from './dto/confirm-payment.dto';
import { CancelOrderDto } from './dto/cancel-order.dto';
type AuthenticatedRequest = Request & { user: AdminJwtPayload };
const actor = (req: AuthenticatedRequest) => ({ id: req.user.sub, role: req.user.role as UserRole, branchId: req.user.branchId });
@ApiTags('Admin orders') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Controller('admin/orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}
  @Get() @Roles(UserRole.OWNER,UserRole.ADMIN,UserRole.MANAGER,UserRole.STAFF)
  list(@Query() q: OrdersQueryDto, @Req() req: AuthenticatedRequest) { return this.orders.list(q, actor(req)); }
  @Post() @Roles(UserRole.OWNER,UserRole.ADMIN,UserRole.MANAGER,UserRole.STAFF)
  @ApiOperation({summary:'Create shop order, calculate quantity/discount and reserve stock'})
  create(@Body() dto: CreateOrderDto, @Req() req: AuthenticatedRequest) { return this.orders.create(dto, actor(req)); }
  @Get(':id') @Roles(UserRole.OWNER,UserRole.ADMIN,UserRole.MANAGER,UserRole.STAFF)
  get(@Param('id',ParseUUIDPipe) id:string,@Req() req:AuthenticatedRequest){return this.orders.get(id,actor(req));}
  @Get(':id/receipt') @Roles(UserRole.OWNER,UserRole.ADMIN,UserRole.MANAGER,UserRole.STAFF)
  receipt(@Param('id',ParseUUIDPipe) id:string,@Req() req:AuthenticatedRequest){return this.orders.receipt(id,actor(req));}
  @Post(':id/mark-paid') @Roles(UserRole.OWNER,UserRole.ADMIN,UserRole.MANAGER,UserRole.STAFF)
  @ApiOperation({summary:'Manually confirm shop payment, deduct reserved stock once, generate branded receipt'})
  paid(@Param('id',ParseUUIDPipe) id:string,@Body() dto:ConfirmPaymentDto,@Req() req:AuthenticatedRequest){return this.orders.confirmPayment(id,dto,actor(req));}
  @Post(':id/cancel') @Roles(UserRole.OWNER,UserRole.ADMIN,UserRole.MANAGER,UserRole.STAFF)
  @ApiOperation({summary:'Cancel unpaid shop order and release reserved stock'})
  cancel(@Param('id',ParseUUIDPipe) id:string,@Body() dto:CancelOrderDto,@Req() req:AuthenticatedRequest){return this.orders.cancel(id,dto.reason,actor(req));}
}
