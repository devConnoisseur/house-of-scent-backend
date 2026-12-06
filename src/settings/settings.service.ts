import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateShopSettingsDto } from './dto/update-shop-settings.dto';
export const DEFAULT_SHOP_SETTINGS = {
  shopName: 'Your Business',
  address: '',
  city: '',
  phone: '',
  logoUrl: '/assets/business-placeholder.svg',
  footerText: 'Thank you for your purchase.',
  primaryColor: '#0B2A1E',
  secondaryColor: '#0E3B2A',
  accentColor: '#B8F35A',
};
@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}
  async get() {
    const existing = await this.prisma.shopSettings.findUnique({ where: { id: 'main' } });
    if (existing) return existing;
    return this.prisma.shopSettings.upsert({ where: { id: 'main' }, create: { id: 'main', ...DEFAULT_SHOP_SETTINGS }, update: {} });
  }
  async getPublicBranding(since?: string) {
    const settings = await this.get();
    const updatedAt = settings.updatedAt.toISOString();
    if (since && Number.isFinite(Date.parse(since)) && Date.parse(since) === settings.updatedAt.getTime()) {
      return { unchanged: true, updatedAt };
    }
    return {
      shopName: settings.shopName,
      logoUrl: settings.logoUrl,
      primaryColor: settings.primaryColor,
      secondaryColor: settings.secondaryColor,
      accentColor: settings.accentColor,
      updatedAt,
    };
  }
  async getReceiptBranding() {
    const settings = await this.get();
    return {
      shopName: settings.shopName,
      address: settings.address,
      city: settings.city,
      phone: settings.phone,
      logoUrl: settings.logoUrl,
      footerText: settings.footerText,
      primaryColor: settings.primaryColor,
      secondaryColor: settings.secondaryColor,
      accentColor: settings.accentColor,
      updatedAt: settings.updatedAt,
    };
  }
  async update(dto: UpdateShopSettingsDto) {
    if (dto.logoUrl !== undefined) {
      const logo = dto.logoUrl;
      if (logo.startsWith('/assets/')) {
        if (!/^\/assets\/[a-zA-Z0-9._-]+\.svg$/.test(logo)) {
          throw new BadRequestException('Invalid local logo path');
        }
      } else {
        const match = /^data:image\/(?:png|jpeg|webp);base64,([a-zA-Z0-9+/=]+)$/.exec(logo);
        if (!match || match[1].length > 700000) {
          throw new BadRequestException('Logo must be PNG/JPEG/WebP, at most 500 KB');
        }
      }
    }
    const clean = Object.fromEntries(Object.entries(dto).map(([key, value]) => [key, value?.trim()]));
    return this.prisma.shopSettings.upsert({ where: { id: 'main' },
      create: { id: 'main', ...DEFAULT_SHOP_SETTINGS, ...clean },
      update: clean,
    });
  }
}
