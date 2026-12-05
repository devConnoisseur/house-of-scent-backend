import { Prisma, ProductType } from '@prisma/client';
import { CatalogService } from './catalog.service';

describe('CatalogService product SKUs', () => {
  const prisma: any = {
    product: { create: jest.fn() },
    productCategory: { findUnique: jest.fn() },
  };
  let service: CatalogService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new CatalogService(prisma);
  });

  const productDto = {
    name: 'Vogue Party Eau de Parfum',
    type: ProductType.PERFUME,
    sellingPrice: 18000,
  };

  it('generates a readable unique SKU when one is not supplied', async () => {
    prisma.product.create.mockImplementation(async ({ data }: any) => data);

    const result = await service.createProduct(productDto);

    expect(result.sku).toMatch(/^HOS-VOGUE-PARTY-EAU-DE-PARFUM-[A-F0-9]{12}$/);
    expect(prisma.product.create).toHaveBeenCalledTimes(1);
  });

  it('normalizes and preserves a manually supplied SKU for imports or existing catalogues', async () => {
    prisma.product.create.mockImplementation(async ({ data }: any) => data);

    const result = await service.createProduct({ ...productDto, sku: '  vogue-party-100 ' });

    expect(result.sku).toBe('VOGUE-PARTY-100');
  });

  it('generates a fresh SKU and retries if the database reports a generated SKU collision', async () => {
    const collision = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { target: ['sku'] },
    });
    prisma.product.create
      .mockRejectedValueOnce(collision)
      .mockImplementationOnce(async ({ data }: any) => data);

    const result = await service.createProduct(productDto);

    expect(prisma.product.create).toHaveBeenCalledTimes(2);
    expect(result.sku).toMatch(/^HOS-VOGUE-PARTY-EAU-DE-PARFUM-[A-F0-9]{12}$/);
  });

  it('still rejects a duplicate barcode rather than retrying the SKU', async () => {
    const collision = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { target: ['barcode'] },
    });
    prisma.product.create.mockRejectedValue(collision);

    await expect(service.createProduct({ ...productDto, barcode: '123456' }))
      .rejects.toThrow('A product with this barcode already exists');
    expect(prisma.product.create).toHaveBeenCalledTimes(1);
  });
});
