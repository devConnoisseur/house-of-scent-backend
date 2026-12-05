import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { SettingsController } from './settings.controller';

describe('SettingsController access', () => {
  const reflector = new Reflector();

  it('restricts the business settings page data to owner, admin and manager', () => {
    expect(reflector.get<UserRole[]>(ROLES_KEY, SettingsController.prototype.get)).toEqual([
      UserRole.OWNER,
      UserRole.ADMIN,
      UserRole.MANAGER,
    ]);
  });

  it('allows cashiers to retrieve receipt branding only', () => {
    expect(reflector.get<UserRole[]>(
      ROLES_KEY,
      SettingsController.prototype.receiptBranding,
    )).toContain(UserRole.STAFF);
  });

  it('restricts business settings updates to owner and admin', () => {
    expect(reflector.get<UserRole[]>(ROLES_KEY, SettingsController.prototype.update)).toEqual([
      UserRole.OWNER,
      UserRole.ADMIN,
    ]);
  });
});
