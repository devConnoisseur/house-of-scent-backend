import { IsString, MaxLength, MinLength } from 'class-validator';

export class LookupCustomerQueryDto {
  @IsString()
  @MinLength(7)
  @MaxLength(40)
  phone!: string;
}
