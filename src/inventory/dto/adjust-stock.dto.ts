import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
export class AdjustStockDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() productId!: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() branchId!: string;
  @ApiProperty({ example: -2 }) @Type(() => Number) @IsInt() @Min(-1000000) @Max(1000000) quantityChange!: number;
  @ApiProperty({ example: 'Physical stock count correction' }) @IsString() @MinLength(3) @MaxLength(500) note!: string;
}
