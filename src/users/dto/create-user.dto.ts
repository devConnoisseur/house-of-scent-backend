import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { IsEmail, IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CreateUserDto {
  @ApiProperty({ example: 'Jane Staff' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @ApiProperty({ example: 'jane@houseofscent.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ enum: [UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF] })
  @IsEnum(UserRole)
  role!: UserRole;

  @ApiProperty({ example: 'Temporary-password-123' })
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  password!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  branchId?: string;
}
