import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Request } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { AdminJwtPayload, JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserActor, UsersService } from './users.service';
type AuthenticatedRequest = Request & { user: AdminJwtPayload };
@ApiTags('Admin users') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Controller('admin/users')
export class UsersController {
  constructor(private readonly users: UsersService) {}
  @Post() @Roles(UserRole.OWNER, UserRole.ADMIN) @ApiOperation({ summary: 'Create an admin, manager or staff account' })
  create(@Body() dto: CreateUserDto, @Req() req: AuthenticatedRequest) { return this.users.create(dto, { id: req.user.sub, role: req.user.role as UserRole, branchId: req.user.branchId }); }
  @Get() @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MANAGER) @ApiOperation({ summary: 'List staff within the current permission scope' })
  findAll(@Req() req: AuthenticatedRequest) { return this.users.findAll({ id: req.user.sub, role: req.user.role as UserRole, branchId: req.user.branchId }); }
  @Patch(':id') @Roles(UserRole.OWNER, UserRole.ADMIN) @ApiOperation({ summary: 'Update staff role, branch, password or active status' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto, @Req() req: AuthenticatedRequest) { return this.users.update(id, dto, { id: req.user.sub, role: req.user.role as UserRole, branchId: req.user.branchId }); }
}
