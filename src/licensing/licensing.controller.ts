import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ActivateLicenseDto } from './dto/activate-license.dto';
import { LicensingService } from './licensing.service';

@ApiTags('Local licensing')
@Controller('admin/licensing')
export class LicensingController {
  constructor(private readonly licensing: LicensingService) {}

  @Get('status')
  @ApiOperation({ summary: 'Get the local installation ID and license status' })
  status() {
    return this.licensing.getStatus();
  }

  @Post('activate')
  @ApiOperation({ summary: 'Activate this installation with a signed offline license key' })
  activate(@Body() dto: ActivateLicenseDto) {
    return this.licensing.activate(dto.licenseKey);
  }
}
