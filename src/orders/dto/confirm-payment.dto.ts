import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMethod } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
export class ConfirmPaymentDto {
  @ApiProperty({ enum: [PaymentMethod.CASH, PaymentMethod.BANK_TRANSFER, PaymentMethod.CARD, PaymentMethod.OTHER] })
  @IsEnum(PaymentMethod) method!: PaymentMethod;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) reference?: string;
}
