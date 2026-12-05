import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
export interface UserActor { id: string; role: UserRole; branchId: string | null; }
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}
  private async validateBranch(id?: string | null) {
    if (!id) return;
    const branch = await this.prisma.branch.findUnique({ where: { id }, select: { id: true, isActive: true } });
    if (!branch?.isActive) throw new NotFoundException('Active branch not found');
  }
  async create(dto: CreateUserDto, actor: UserActor) {
    if (dto.role === UserRole.OWNER) throw new ForbiddenException('Owner accounts can only be created by bootstrap');
    if (actor.role === UserRole.ADMIN && dto.role === UserRole.ADMIN) throw new ForbiddenException('Only the owner can create another admin');
    if ((dto.role === UserRole.MANAGER || dto.role === UserRole.STAFF) && !dto.branchId) throw new BadRequestException('A branch must be assigned to managers and staff');
    await this.validateBranch(dto.branchId);
    try {
      return await this.prisma.user.create({ data: { name: dto.name.trim(), email: dto.email.toLowerCase().trim(), passwordHash: await bcrypt.hash(dto.password, 12), role: dto.role, branchId: dto.branchId }, select: { id: true, name: true, email: true, role: true, branchId: true, isActive: true, createdAt: true } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('An account with this email already exists');
      throw e;
    }
  }
  async update(id: string, dto: UpdateUserDto, actor: UserActor) {
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('Staff account not found');
    if (target.role === UserRole.OWNER) throw new ForbiddenException('The owner account cannot be changed through staff management');
    if (actor.role === UserRole.ADMIN && (target.role === UserRole.ADMIN || dto.role === UserRole.ADMIN)) throw new ForbiddenException('Only the owner can manage admin accounts');
    if (dto.role === UserRole.OWNER) throw new ForbiddenException('Owner accounts can only be created by bootstrap');
    const role = dto.role ?? target.role;
    const branchId = dto.branchId === undefined ? target.branchId : dto.branchId;
    if ((role === UserRole.MANAGER || role === UserRole.STAFF) && !branchId) throw new BadRequestException('A branch must be assigned to managers and staff');
    await this.validateBranch(branchId);
    return this.prisma.user.update({ where: { id }, data: { name: dto.name?.trim(), role: dto.role, branchId, isActive: dto.isActive, passwordHash: dto.password ? await bcrypt.hash(dto.password, 12) : undefined }, select: { id: true, name: true, email: true, role: true, branchId: true, isActive: true, createdAt: true, updatedAt: true } });
  }
  async findAll(actor: UserActor) {
    const where: Prisma.UserWhereInput = {};
    if (actor.role === UserRole.MANAGER) {
      if (!actor.branchId) throw new ForbiddenException('This account is not assigned to a branch');
      where.branchId = actor.branchId;
    }
    return this.prisma.user.findMany({ where, select: { id: true, name: true, email: true, role: true, branchId: true, isActive: true, createdAt: true }, orderBy: { createdAt: 'desc' } });
  }
}
