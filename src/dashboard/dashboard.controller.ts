import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Request } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { AdminJwtPayload, JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { DashboardActor, DashboardService } from './dashboard.service';
type AuthenticatedRequest = Request & { user: AdminJwtPayload };
@ApiTags('Admin dashboard') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Controller('admin/dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}
  @Get('summary') @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF)
  @ApiOperation({ summary: 'Inventory, low-stock, order and confirmed-payment dashboard summary' })
  summary(@Req() req: AuthenticatedRequest) { return this.dashboard.summary({ id: req.user.sub, role: req.user.role as UserRole, branchId: req.user.branchId }); }
}
