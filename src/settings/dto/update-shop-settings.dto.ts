import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
export class UpdateShopSettingsDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(120) shopName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(4) @MaxLength(300) address?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(80) city?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(5) @MaxLength(40) phone?: string;
  @ApiPropertyOptional({ description: 'Use a locally hosted /assets/ logo or an uploaded PNG/JPEG/WebP data URI (max 500 KB).' })
  @IsOptional() @IsString() @MaxLength(720000) logoUrl?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(240) footerText?: string;
}
