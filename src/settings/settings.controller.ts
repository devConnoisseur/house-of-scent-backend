import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UpdateShopSettingsDto } from './dto/update-shop-settings.dto';
import { SettingsService } from './settings.service';
@ApiTags('Business settings') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Controller('admin/settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}
  @Get('receipt-branding') @Roles(UserRole.OWNER,UserRole.ADMIN,UserRole.MANAGER,UserRole.STAFF)
  receiptBranding() { return this.settings.getReceiptBranding(); }
  @Get() @Roles(UserRole.OWNER,UserRole.ADMIN,UserRole.MANAGER)
  get() { return this.settings.get(); }
  @Patch() @Roles(UserRole.OWNER,UserRole.ADMIN)
  update(@Body() dto: UpdateShopSettingsDto) { return this.settings.update(dto); }
}
