import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
export class UpdateShopSettingsDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(120) shopName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(4) @MaxLength(300) address?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(80) city?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(5) @MaxLength(40) phone?: string;
  @ApiPropertyOptional({ description: 'Use a locally hosted /assets/ logo or an uploaded PNG/JPEG/WebP data URI (max 500 KB).' })
  @IsOptional() @IsString() @MaxLength(720000) logoUrl?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(240) footerText?: string;
  @ApiPropertyOptional({ example: '#0B2A1E', description: 'Six-digit HEX colour used for the application sidebar and primary brand surfaces.' })
  @IsOptional() @IsString() @Matches(/^#[0-9A-Fa-f]{6}$/) primaryColor?: string;
  @ApiPropertyOptional({ example: '#0E3B2A', description: 'Six-digit HEX colour used for primary actions and supporting brand surfaces.' })
  @IsOptional() @IsString() @Matches(/^#[0-9A-Fa-f]{6}$/) secondaryColor?: string;
  @ApiPropertyOptional({ example: '#B8F35A', description: 'Six-digit HEX colour used for active navigation and accent highlights.' })
  @IsOptional() @IsString() @Matches(/^#[0-9A-Fa-f]{6}$/) accentColor?: string;
}
