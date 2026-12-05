import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ReportsService } from './reports.service';
import { SalesReportPeriod } from './dto/sales-report-query.dto';
describe('ReportsService',()=>{
 const prisma:any={order:{findMany:jest.fn(),count:jest.fn()}};
 const service=new ReportsService(prisma);
 beforeEach(()=>{jest.clearAllMocks();prisma.order.findMany.mockResolvedValue([]);prisma.order.count.mockResolvedValue(0)});
 it('rejects staff without a branch',async()=>{
   await expect(service.sales({period:SalesReportPeriod.DAILY},{role:UserRole.STAFF,branchId:null})).rejects.toBeInstanceOf(ForbiddenException);
 });
 it('rejects invalid dates',async()=>{
   await expect(service.sales({period:SalesReportPeriod.DAILY,date:'2026-02-30'},{role:UserRole.OWNER,branchId:null})).rejects.toBeInstanceOf(BadRequestException);
 });
 it('returns daily totals',async()=>{
   const r=await service.sales({period:SalesReportPeriod.DAILY,date:'2026-12-05'},{role:UserRole.OWNER,branchId:null});
   expect(r.totals.paidOrders).toBe(0);
   expect(r.timezone).toBe('Africa/Lagos');
   expect(r.from.toISOString()).toBe('2026-12-04T23:00:00.000Z');
 });
});
