import { Reflector } from '@nestjs/core';
import { PublicBrandingController } from './public-branding.controller';

describe('PublicBrandingController', () => {
  const settings = { getPublicBranding: jest.fn() };
  const controller = new PublicBrandingController(settings as any);

  beforeEach(() => jest.clearAllMocks());

  it('returns only the public business branding payload', async () => {
    const branding = {
      shopName: 'Northside Market',
      logoUrl: '/assets/business-placeholder.svg',
      primaryColor: '#123456',
      secondaryColor: '#234567',
      accentColor: '#ABCDEF',
    };
    settings.getPublicBranding.mockResolvedValue(branding);

    await expect(controller.getBranding()).resolves.toEqual(branding);
    expect(settings.getPublicBranding).toHaveBeenCalledTimes(1);
  });

  it('does not require authentication so the login screen can load branding', () => {
    const reflector = new Reflector();
    expect(reflector.get('__guards__', PublicBrandingController)).toBeUndefined();
    expect(reflector.get('__guards__', PublicBrandingController.prototype.getBranding)).toBeUndefined();
  });
});
