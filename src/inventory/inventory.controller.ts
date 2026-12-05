import { Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Request } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { AdminJwtPayload, JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AdjustStockDto } from './dto/adjust-stock.dto';
import { InventoryQueryDto } from './dto/inventory-query.dto';
import { SetReorderLevelDto } from './dto/set-reorder-level.dto';
import { StockChangeDto } from './dto/stock-change.dto';
import { InventoryActor, InventoryService } from './inventory.service';
type AuthenticatedRequest = Request & { user: AdminJwtPayload };
@ApiTags('Admin inventory') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Controller('admin/inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}
  @Get() @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF)
  @ApiOperation({ summary: 'List stock on hand, reserved and available by branch' })
  list(@Query() q: InventoryQueryDto, @Req() req: AuthenticatedRequest) { return this.inventory.list(q, { id: req.user.sub, role: req.user.role as UserRole, branchId: req.user.branchId }); }
  @Get('low-stock') @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF)
  @ApiOperation({ summary: 'List products at or below their reorder level' })
  lowStock(@Query() q: InventoryQueryDto, @Req() req: AuthenticatedRequest) { return this.inventory.lowStock(q, { id: req.user.sub, role: req.user.role as UserRole, branchId: req.user.branchId }); }
  @Get('movements') @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF)
  @ApiOperation({ summary: 'View stock movement history' })
  movements(@Query() q: InventoryQueryDto, @Req() req: AuthenticatedRequest) { return this.inventory.movements(q, { id: req.user.sub, role: req.user.role as UserRole, branchId: req.user.branchId }); }
  @Post('stock-in') @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF)
  @ApiOperation({ summary: 'Receive stock into a branch' })
  stockIn(@Body() dto: StockChangeDto, @Req() req: AuthenticatedRequest) { return this.inventory.stockIn(dto, { id: req.user.sub, role: req.user.role as UserRole, branchId: req.user.branchId }); }
  @Post('stock-out') @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF)
  @ApiOperation({ summary: 'Remove stock from a branch with an audit record' })
  stockOut(@Body() dto: StockChangeDto, @Req() req: AuthenticatedRequest) { return this.inventory.stockOut(dto, { id: req.user.sub, role: req.user.role as UserRole, branchId: req.user.branchId }); }
  @Post('adjustments') @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'Correct stock after a physical count' })
  adjust(@Body() dto: AdjustStockDto, @Req() req: AuthenticatedRequest) { return this.inventory.adjust(dto, { id: req.user.sub, role: req.user.role as UserRole, branchId: req.user.branchId }); }
  @Post('reorder-level') @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'Set a product reorder threshold at a branch' })
  setReorderLevel(@Body() dto: SetReorderLevelDto, @Req() req: AuthenticatedRequest) { return this.inventory.setReorderLevel(dto, { id: req.user.sub, role: req.user.role as UserRole, branchId: req.user.branchId }); }
}
