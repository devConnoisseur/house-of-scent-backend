import { IsEnum, IsOptional, Matches } from 'class-validator';
export enum SalesReportPeriod { DAILY='daily', WEEKLY='weekly', MONTHLY='monthly' }
export class SalesReportQueryDto {
  @IsOptional() @IsEnum(SalesReportPeriod) period: SalesReportPeriod = SalesReportPeriod.DAILY;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) date?: string;
}
