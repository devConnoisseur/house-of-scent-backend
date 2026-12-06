import { SettingsService } from './settings.service';

describe('SettingsService', () => {
  const prisma: any = { shopSettings: { findUnique: jest.fn(), upsert: jest.fn() } };
  const service = new SettingsService(prisma);

  beforeEach(() => jest.clearAllMocks());

  it('returns only the receipt branding fields for cashier receipt rendering', async () => {
    prisma.shopSettings.findUnique.mockResolvedValue({
      id: 'main',
      shopName: 'House of Scent',
      address: '12 Sample Avenue',
      city: 'Lagos',
      phone: '+2348000000000',
      logoUrl: '/assets/logo.svg',
      footerText: 'Thank you',
      primaryColor: '#123456',
      secondaryColor: '#234567',
      accentColor: '#ABCDEF',
      updatedAt: new Date('2026-12-05T10:00:00.000Z'),
    });

    await expect(service.getReceiptBranding()).resolves.toEqual({
      shopName: 'House of Scent',
      address: '12 Sample Avenue',
      city: 'Lagos',
      phone: '+2348000000000',
      logoUrl: '/assets/logo.svg',
      footerText: 'Thank you',
      primaryColor: '#123456',
      secondaryColor: '#234567',
      accentColor: '#ABCDEF',
      updatedAt: new Date('2026-12-05T10:00:00.000Z'),
    });
    expect(prisma.shopSettings.findUnique).toHaveBeenCalledWith({ where: { id: 'main' } });
  });

  it('returns only safe business identity and theme fields before authentication', async () => {
    prisma.shopSettings.findUnique.mockResolvedValue({
      id: 'main',
      shopName: 'Northside Market',
      address: 'Private address',
      city: 'Port Harcourt',
      phone: '+2348000000000',
      logoUrl: 'data:image/png;base64,abc123',
      footerText: 'Thank you',
      primaryColor: '#112233',
      secondaryColor: '#223344',
      accentColor: '#AABBCC',
      updatedAt: new Date('2026-12-06T08:00:00.000Z'),
    });

    await expect(service.getPublicBranding()).resolves.toEqual({
      shopName: 'Northside Market',
      logoUrl: 'data:image/png;base64,abc123',
      primaryColor: '#112233',
      secondaryColor: '#223344',
      accentColor: '#AABBCC',
      updatedAt: '2026-12-06T08:00:00.000Z',
    });
  });

  it('returns a lightweight unchanged response when the public branding version matches', async () => {
    prisma.shopSettings.findUnique.mockResolvedValue({
      id: 'main',
      shopName: 'Northside Market',
      logoUrl: 'data:image/png;base64,large-logo',
      primaryColor: '#112233',
      secondaryColor: '#223344',
      accentColor: '#AABBCC',
      updatedAt: new Date('2026-12-06T08:00:00.000Z'),
    });

    await expect(service.getPublicBranding('2026-12-06T08:00:00.000Z')).resolves.toEqual({
      unchanged: true,
      updatedAt: '2026-12-06T08:00:00.000Z',
    });
  });

  it('creates neutral business defaults when no settings row exists', async () => {
    prisma.shopSettings.findUnique.mockResolvedValue(null);
    prisma.shopSettings.upsert.mockResolvedValue({
      id: 'main',
      shopName: 'Your Business',
      address: '',
      city: '',
      phone: '',
      logoUrl: '/assets/business-placeholder.svg',
      footerText: 'Thank you for your purchase.',
      primaryColor: '#0B2A1E',
      secondaryColor: '#0E3B2A',
      accentColor: '#B8F35A',
    });

    await service.get();

    expect(prisma.shopSettings.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'main' },
      create: expect.objectContaining({
        shopName: 'Your Business',
        logoUrl: '/assets/business-placeholder.svg',
        primaryColor: '#0B2A1E',
        secondaryColor: '#0E3B2A',
        accentColor: '#B8F35A',
      }),
    }));
  });
});
