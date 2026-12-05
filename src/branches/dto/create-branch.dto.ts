import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateBranchDto {
  @ApiProperty({ example: 'Lagos Flagship Store' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @ApiProperty({ example: 'LOS-001' })
  @IsString()
  @MinLength(2)
  @MaxLength(20)
  code!: string;

  @ApiPropertyOptional({ example: 'Lekki Phase 1, Lagos' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;
}
