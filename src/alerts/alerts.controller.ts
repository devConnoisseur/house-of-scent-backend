import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Request } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { AdminJwtPayload, JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AlertsService } from './alerts.service';
type AuthenticatedRequest = Request & { user: AdminJwtPayload };
@ApiTags('Low stock alerts') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Controller('admin/alerts')
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}
  @Get() @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF)
  list(@Req() req: AuthenticatedRequest, @Query('history') history?: string) {
    return this.alerts.list({ role: req.user.role as UserRole, branchId: req.user.branchId }, history === 'true');
  }
}
