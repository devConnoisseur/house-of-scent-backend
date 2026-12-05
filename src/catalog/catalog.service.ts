import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ProductType } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ListProductsQueryDto } from './dto/list-products-query.dto';
const slugify = (v: string) => v.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}
  async findAllCategories() {
    return this.prisma.productCategory.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { products: true } } } });
  }
  async createCategory(dto: CreateCategoryDto) {
    const slug = slugify(dto.slug || dto.name);
    if (!slug) throw new ConflictException('A valid category slug could not be generated');
    try {
      return await this.prisma.productCategory.create({ data: { name: dto.name.trim(), slug, description: dto.description?.trim() || null } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('A category with this name or slug already exists');
      throw e;
    }
  }
  async updateCategory(id: string, dto: UpdateCategoryDto) {
    if (!(await this.prisma.productCategory.findUnique({ where: { id } }))) throw new NotFoundException('Category not found');
    const slug = dto.slug !== undefined ? slugify(dto.slug) : dto.name !== undefined ? slugify(dto.name) : undefined;
    try {
      return await this.prisma.productCategory.update({ where: { id }, data: {
        name: dto.name?.trim(), slug,
        description: dto.description === undefined ? undefined : dto.description?.trim() || null,
        isActive: dto.isActive,
      } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('A category with this name or slug already exists');
      throw e;
    }
  }
  async findAllProducts(q: ListProductsQueryDto) {
    const search = q.search?.trim();
    const where: Prisma.ProductWhereInput = {
      ...(q.isActive === undefined ? {} : { isActive: q.isActive }),
      ...(q.categoryId ? { categoryId: q.categoryId } : {}),
      ...(q.type ? { type: q.type } : {}),
      ...(search ? { OR: [
        { name: { contains: search, mode: 'insensitive' } },
        { sku: { contains: search, mode: 'insensitive' } },
        { brand: { contains: search, mode: 'insensitive' } },
        { barcode: { contains: search, mode: 'insensitive' } },
      ] } : {}),
    };
    const [total, data] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({ where, include: { category: true }, orderBy: [{ isActive: 'desc' }, { name: 'asc' }], skip: (q.page - 1) * q.limit, take: q.limit }),
    ]);
    return { data, pagination: { page: q.page, limit: q.limit, total, pages: Math.ceil(total / q.limit) } };
  }
  async findProduct(id: string) {
    const row = await this.prisma.product.findUnique({ where: { id }, include: { category: true } });
    if (!row) throw new NotFoundException('Product not found');
    return row;
  }
  private async validateCategory(id?: string | null) {
    if (!id) return;
    const row = await this.prisma.productCategory.findUnique({ where: { id }, select: { id: true, isActive: true } });
    if (!row?.isActive) throw new NotFoundException('Active product category not found');
  }
  private generateSku(productName: string) {
    const namePart = productName.normalize('NFKD')
      .replace(/[\\u0300-\\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32)
      .replace(/-$/g, '') || 'PRODUCT';
    const uniquePart = randomBytes(6).toString('hex').toUpperCase();
    return `HOS-${namePart}-${uniquePart}`;
  }

  async createProduct(dto: CreateProductDto) {
    await this.validateCategory(dto.categoryId);
    const suppliedSku = dto.sku?.trim().toUpperCase();

    // The database unique index is the final authority. If a generated code
    // ever collides, generate another rather than asking the cashier to retry.
    for (let attempt = 0; attempt < (suppliedSku ? 1 : 5); attempt++) {
      const sku = suppliedSku || this.generateSku(dto.name);
      try {
        return await this.prisma.product.create({ data: {
          sku, name: dto.name.trim(),
          description: dto.description?.trim() || null, brand: dto.brand?.trim() || null,
          sizeMl: dto.sizeMl, barcode: dto.barcode?.trim() || null, imageUrl: dto.imageUrl,
          type: dto.type ?? ProductType.OTHER, categoryId: dto.categoryId ?? null,
          costPrice: dto.costPrice ?? null, sellingPrice: dto.sellingPrice,
          currency: dto.currency?.toUpperCase() ?? 'NGN',
        }, include: { category: true } });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          const target = e.meta?.target;
          const fields = Array.isArray(target) ? target.map(String) : [String(target ?? '')];
          const skuConflict = fields.some(field => field.toLowerCase().includes('sku'));
          const barcodeConflict = fields.some(field => field.toLowerCase().includes('barcode'));
          if (!suppliedSku && skuConflict && attempt < 4) continue;
          if (skuConflict) throw new ConflictException('A product with this SKU already exists');
          if (barcodeConflict) throw new ConflictException('A product with this barcode already exists');
          throw new ConflictException('A product with this SKU or barcode already exists');
        }
        throw e;
      }
    }
    throw new ConflictException('Could not generate a unique SKU. Please try again.');
  }
  async updateProduct(id: string, dto: UpdateProductDto) {
    if (!(await this.prisma.product.findUnique({ where: { id } }))) throw new NotFoundException('Product not found');
    if (dto.categoryId !== undefined) await this.validateCategory(dto.categoryId);
    try {
      return await this.prisma.product.update({ where: { id }, data: {
        sku: dto.sku?.trim().toUpperCase(), name: dto.name?.trim(),
        description: dto.description === undefined ? undefined : dto.description?.trim() || null,
        brand: dto.brand === undefined ? undefined : dto.brand?.trim() || null,
        sizeMl: dto.sizeMl, barcode: dto.barcode === undefined ? undefined : dto.barcode?.trim() || null,
        imageUrl: dto.imageUrl, type: dto.type, categoryId: dto.categoryId,
        costPrice: dto.costPrice, sellingPrice: dto.sellingPrice,
        currency: dto.currency?.toUpperCase(), isActive: dto.isActive,
      }, include: { category: true } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('A product with this SKU or barcode already exists');
      throw e;
    }
  }
}
