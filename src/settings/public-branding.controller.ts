import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SettingsService } from './settings.service';

/**
 * Public, read-only brand metadata used to theme the login screen and browser
 * before a staff member has authenticated.
 */
@ApiTags('Public')
@Controller('public')
export class PublicBrandingController {
  constructor(private readonly settings: SettingsService) {}

  @Get('branding')
  @ApiOperation({ summary: 'Get public business name, logo and theme colours' })
  getBranding() {
    return this.settings.getPublicBranding();
  }
}
