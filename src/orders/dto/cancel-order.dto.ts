import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';
export class CancelOrderDto {
  @ApiProperty({ example: 'Customer changed their mind' })
  @IsString() @MinLength(3) @MaxLength(300) reason!: string;
}
