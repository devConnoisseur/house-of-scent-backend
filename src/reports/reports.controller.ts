import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Request } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard, AdminJwtPayload } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ReportsService } from './reports.service';
import { SalesReportQueryDto } from './dto/sales-report-query.dto';
type AuthenticatedRequest = Request & { user: AdminJwtPayload };
@ApiTags('Sales reports') @ApiBearerAuth() @UseGuards(JwtAuthGuard,RolesGuard) @Controller('admin/reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}
  @Get('sales') @Roles(UserRole.OWNER,UserRole.ADMIN,UserRole.MANAGER,UserRole.STAFF)
  sales(@Query() q:SalesReportQueryDto,@Req() req:AuthenticatedRequest){
    return this.reports.sales(q,{role:req.user.role as UserRole,branchId:req.user.branchId});
  }
}
