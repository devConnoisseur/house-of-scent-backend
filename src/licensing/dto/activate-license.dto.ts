import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class ActivateLicenseDto {
  @ApiProperty({ description: 'Signed House of Scent offline license key' })
  @IsString()
  @MinLength(30)
  @MaxLength(4096)
  licenseKey!: string;
}
