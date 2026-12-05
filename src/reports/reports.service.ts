import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { OrderChannel, OrderStatus, PaymentStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SalesReportPeriod, SalesReportQueryDto } from './dto/sales-report-query.dto';
export interface ReportsActor { role: UserRole; branchId: string | null }
const toMoney = (v: number) => Math.round(v * 100) / 100;
function reportRange(query: SalesReportQueryDto) {
  // Africa/Lagos is UTC+1 all year and observes no DST.
  const today = new Date(Date.now() + 3600000).toISOString().slice(0, 10);
  const value = query.date ?? today;
  const [y,m,d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y,m-1,d));
  if (date.toISOString().slice(0,10) !== value) throw new BadRequestException('Invalid report date');
  let start = new Date(date);
  let end: Date;
  switch (query.period) {
    case SalesReportPeriod.WEEKLY:
      start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
      end = new Date(start); end.setUTCDate(end.getUTCDate() + 7); break;
    case SalesReportPeriod.MONTHLY:
      start = new Date(Date.UTC(y,m-1,1));
      end = new Date(Date.UTC(y,m,1)); break;
    default:
      end = new Date(start); end.setUTCDate(end.getUTCDate() + 1);
  }
  return {
    timezone: 'Africa/Lagos',
    from: new Date(start.getTime() - 3600000),
    toExclusive: new Date(end.getTime() - 3600000),
    fromDate: start.toISOString().slice(0,10),
    toDateExclusive: end.toISOString().slice(0,10),
  };
}
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}
  async myDailySales(cashierId: string) {
    const r = reportRange({ period: SalesReportPeriod.DAILY });
    const [orders, pendingOrders] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          channel: OrderChannel.IN_STORE,
          status: {
            in: [OrderStatus.PAID, OrderStatus.PROCESSING, OrderStatus.DISPATCHED, OrderStatus.DELIVERED],
          },
          createdById: cashierId,
          paidAt: { gte: r.from, lt: r.toExclusive },
        },
        include: {
          items: true,
          payments: { where: { status: PaymentStatus.CONFIRMED } },
        },
      }),
      this.prisma.order.count({
        where: {
          channel: OrderChannel.IN_STORE,
          status: OrderStatus.PENDING_PAYMENT,
          createdById: cashierId,
        },
      }),
    ]);

    const confirmed = orders.filter(order => order.payments.length > 0);
    let unitsSold = 0;
    let discounts = 0;
    let netSales = 0;
    for (const order of confirmed) {
      unitsSold += order.items.reduce((sum, item) => sum + item.quantity, 0);
      discounts += Number(order.discount);
      netSales += Number(order.total);
    }

    return {
      date: r.fromDate,
      timezone: r.timezone,
      currency: 'NGN',
      totals: {
        paidOrders: confirmed.length,
        unitsSold,
        discounts: toMoney(discounts),
        netSales: toMoney(netSales),
        pendingOrders,
      },
    };
  }

  async sales(q: SalesReportQueryDto, actor: ReportsActor) {
    if (actor.role !== UserRole.OWNER) {
      throw new ForbiddenException('Company sales reports are restricted to the owner');
    }
    const hasGlobalScope = true;
    if (!hasGlobalScope && !actor.branchId) throw new ForbiddenException('Account has no assigned branch');
    const r = reportRange(q);
    const [orders, pendingOrders] = await Promise.all([
      this.prisma.order.findMany({ where: {
        channel: OrderChannel.IN_STORE,
        status: { in: [OrderStatus.PAID,OrderStatus.PROCESSING,OrderStatus.DISPATCHED,OrderStatus.DELIVERED] },
        ...(hasGlobalScope ? {} : { branchId: actor.branchId! }),
        paidAt: { gte:r.from, lt:r.toExclusive },
      }, include: {
        items: true,
        payments: { where: { status: PaymentStatus.CONFIRMED } },
        createdBy: { select: { id:true, name:true } },
      }}),
      this.prisma.order.count({ where: {
        channel: OrderChannel.IN_STORE, status: OrderStatus.PENDING_PAYMENT,
        ...(hasGlobalScope ? {} : { branchId: actor.branchId! }),
        createdAt: { gte:r.from, lt:r.toExclusive },
      }}),
    ]);
    const confirmed = orders.filter(o => o.payments.length > 0);
    const productMap = new Map<string,{name:string,sku:string,units:number,revenue:number}>();
    const cashierMap = new Map<string,{name:string,orders:number,revenue:number,discounts:number}>();
    const methods = new Map<string,number>();
    let units=0, subtotal=0, discounts=0, sales=0;
    for(const order of confirmed){
      subtotal += Number(order.subtotal);
      discounts += Number(order.discount);
      sales += Number(order.total);
      const cashierId = order.createdById ?? 'unknown';
      const cashier = cashierMap.get(cashierId) ?? { name:order.createdBy?.name ?? 'Unknown cashier', orders:0, revenue:0, discounts:0 };
      cashier.orders++; cashier.revenue += Number(order.total); cashier.discounts += Number(order.discount);
      cashierMap.set(cashierId,cashier);
      for(const item of order.items){
        units += item.quantity;
        const p = productMap.get(item.productId) ?? { name:item.productName,sku:item.sku,units:0,revenue:0 };
        p.units += item.quantity; p.revenue += Number(item.lineTotal);
        productMap.set(item.productId,p);
      }
      for(const payment of order.payments) methods.set(payment.method,(methods.get(payment.method)??0)+Number(payment.amount));
    }
    return {
      period:q.period, ...r, generatedAt:new Date().toISOString(), currency:'NGN',
      totals: {
        paidOrders:confirmed.length, pendingOrders,
        unitsSold:units, grossSales:toMoney(subtotal),
        discounts:toMoney(discounts), netSales:toMoney(sales),
        averageOrderValue:confirmed.length?toMoney(sales/confirmed.length):0,
      },
      byPaymentMethod:[...methods].map(([method,amount])=>({method,amount:toMoney(amount)})).sort((a,b)=>b.amount-a.amount),
      byCashier:[...cashierMap].map(([cashierId,c])=>({cashierId,...c,revenue:toMoney(c.revenue),discounts:toMoney(c.discounts)})).sort((a,b)=>b.revenue-a.revenue),
      topProducts:[...productMap].map(([productId,p])=>({productId,...p,revenue:toMoney(p.revenue)})).sort((a,b)=>b.units-a.units).slice(0,30),
    };
  }
}
