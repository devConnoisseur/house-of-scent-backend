import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateShopSettingsDto } from './dto/update-shop-settings.dto';
export const DEFAULT_SHOP_SETTINGS = {
  shopName: 'House of Scent',
  address: '12 Sample Avenue (DEMO), Lekki, Lagos, Nigeria',
  city: 'Lagos',
  phone: '+234 000 000 0000',
  logoUrl: '/assets/hos-placeholder.svg',
  footerText: 'Thank you for choosing House of Scent.',
};
@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}
  async get() {
    const existing = await this.prisma.shopSettings.findUnique({ where: { id: 'main' } });
    if (existing) return existing;
    return this.prisma.shopSettings.upsert({ where: { id: 'main' }, create: { id: 'main', ...DEFAULT_SHOP_SETTINGS }, update: {} });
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
