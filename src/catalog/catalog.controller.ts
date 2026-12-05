import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CatalogService } from './catalog.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ListProductsQueryDto } from './dto/list-products-query.dto';
@ApiTags('Admin catalog') @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard) @Controller('admin')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}
  @Get('categories') @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF)
  @ApiOperation({ summary: 'List product categories' }) findAllCategories() { return this.catalog.findAllCategories(); }
  @Post('categories') @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'Create a product category' }) createCategory(@Body() dto: CreateCategoryDto) { return this.catalog.createCategory(dto); }
  @Patch('categories/:id') @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'Rename or deactivate a product category' }) updateCategory(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCategoryDto) { return this.catalog.updateCategory(id, dto); }
  @Get('products') @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF)
  @ApiOperation({ summary: 'Search and paginate products' }) findAllProducts(@Query() q: ListProductsQueryDto) { return this.catalog.findAllProducts(q); }
  @Get('products/:id') @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MANAGER, UserRole.STAFF)
  @ApiOperation({ summary: 'Get a product by ID' }) findProduct(@Param('id', ParseUUIDPipe) id: string) { return this.catalog.findProduct(id); }
  @Post('products') @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'Create a product' }) createProduct(@Body() dto: CreateProductDto) { return this.catalog.createProduct(dto); }
  @Patch('products/:id') @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MANAGER)
  @ApiOperation({ summary: 'Update or archive a product' }) updateProduct(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProductDto) { return this.catalog.updateProduct(id, dto); }
}
