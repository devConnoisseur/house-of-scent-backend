import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

export class OrderLineDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() productId!: string;
  @ApiProperty({ example: 12 }) @Type(() => Number) @IsInt() @Min(1) @Max(100000) quantity!: number;
  @ApiPropertyOptional({ example: 16000, description: 'One-time special price per unit. Does not change catalog price.' })
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) unitPrice?: number;
  @ApiPropertyOptional({ example: 'Loyal customer' }) @IsOptional() @IsString() @MaxLength(300) priceAdjustmentReason?: string;
}
export class CreateOrderDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() branchId!: string;
  @ApiProperty({ type: [OrderLineDto] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100)
  @ValidateNested({ each: true }) @Type(() => OrderLineDto) items!: OrderLineDto[];
  @ApiPropertyOptional({ example: 1000 }) @IsOptional() @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) discount?: number;
  @ApiPropertyOptional({ example: 'Walk-in customer promotion' }) @IsOptional() @IsString() @MaxLength(300) discountReason?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(100) customerName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) customerPhone?: string;
}
