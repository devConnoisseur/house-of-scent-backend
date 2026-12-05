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
      updatedAt: new Date('2026-12-05T10:00:00.000Z'),
    });

    await expect(service.getReceiptBranding()).resolves.toEqual({
      shopName: 'House of Scent',
      address: '12 Sample Avenue',
      city: 'Lagos',
      phone: '+2348000000000',
      logoUrl: '/assets/logo.svg',
      footerText: 'Thank you',
    });
    expect(prisma.shopSettings.findUnique).toHaveBeenCalledWith({ where: { id: 'main' } });
  });
});
