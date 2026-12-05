import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
export class CreateCategoryDto {
  @ApiProperty({ example: 'Room Fragrances' }) @IsString() @MinLength(2) @MaxLength(80) name!: string;
  @ApiPropertyOptional({ example: 'room-fragrances' }) @IsOptional() @IsString() @MaxLength(100) slug?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) description?: string;
}
