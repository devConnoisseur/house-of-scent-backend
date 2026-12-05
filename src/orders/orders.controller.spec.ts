import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { OrdersController } from './orders.controller';

describe('OrdersController access', () => {
  const reflector = new Reflector();

  it('allows the owner to view all orders', () => {
    expect(reflector.get<UserRole[]>(ROLES_KEY, OrdersController.prototype.list)).toContain(
      UserRole.OWNER,
    );
  });

  it('does not allow the owner to create, pay or cancel orders', () => {
    for (const method of [
      OrdersController.prototype.create,
      OrdersController.prototype.paid,
      OrdersController.prototype.cancel,
    ]) {
      expect(reflector.get<UserRole[]>(ROLES_KEY, method)).not.toContain(UserRole.OWNER);
    }
  });
});
