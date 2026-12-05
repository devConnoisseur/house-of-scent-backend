import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'owner@houseofscent.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Use-a-secure-password' })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}
