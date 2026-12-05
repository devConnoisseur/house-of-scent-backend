import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProductType } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsNumber, IsOptional, IsString, IsUrl, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
export class CreateProductDto {
  @ApiPropertyOptional({ example: 'HOS-VOGUE-PARTY-A82F19C4D5B6', description: 'Optional. Generated automatically when omitted.' }) @IsOptional() @IsString() @MinLength(2) @MaxLength(60) sku?: string;
  @ApiProperty({ example: 'Vogue Party Eau de Parfum' }) @IsString() @MinLength(2) @MaxLength(160) name!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) brand?: string;
  @ApiPropertyOptional({ example: 100 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10000) sizeMl?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) barcode?: string;
  @ApiPropertyOptional() @IsOptional() @IsUrl({ require_protocol: true }) @MaxLength(2048) imageUrl?: string;
  @ApiProperty({ enum: ProductType }) @IsOptional() @IsEnum(ProductType) type?: ProductType;
  @ApiPropertyOptional({ format: 'uuid', nullable: true }) @IsOptional() @IsUUID() categoryId?: string | null;
  @ApiPropertyOptional({ example: 12000 }) @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) costPrice?: number;
  @ApiProperty({ example: 18000 }) @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) sellingPrice!: number;
  @ApiPropertyOptional({ example: 'NGN' }) @IsOptional() @IsString() @MinLength(3) @MaxLength(3) currency?: string;
}
