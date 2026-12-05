import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  const prisma = {
    branch: { findUnique: jest.fn() },
    user: { findUnique: jest.fn(), create: jest.fn(), findMany: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get(UsersService);
  });

  it('prevents creating an owner through the admin users endpoint', async () => {
    await expect(
      service.create(
        {
          name: 'New owner',
          email: 'new-owner@example.com',
          password: 'very-secure-password',
          role: UserRole.OWNER,
        },
        { id: 'actor-1', role: UserRole.OWNER, branchId: null },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('prevents an admin from creating another admin', async () => {
    await expect(
      service.create(
        {
          name: 'Another admin',
          email: 'admin@example.com',
          password: 'very-secure-password',
          role: UserRole.ADMIN,
        },
        { id: 'actor-1', role: UserRole.ADMIN, branchId: null },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
