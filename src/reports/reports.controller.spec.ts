import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { ReportsController } from './reports.controller';

describe('ReportsController access', () => {
  const reflector = new Reflector();

  it('restricts company sales reports to the owner', () => {
    expect(reflector.get<UserRole[]>(ROLES_KEY, ReportsController.prototype.sales)).toEqual([
      UserRole.OWNER,
    ]);
  });

  it('restricts the personal daily summary to the signed-in cashier role', () => {
    expect(reflector.get<UserRole[]>(ROLES_KEY, ReportsController.prototype.myDailySales)).toEqual([
      UserRole.STAFF,
    ]);
  });
});
