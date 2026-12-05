import {
  BadRequestException,
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LicenseState } from '@prisma/client';
import { createPublicKey, randomUUID, verify as verifySignature } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { LICENSE_PUBLIC_KEY_PEM } from './license-public-key';

const DAY_MS = 24 * 60 * 60 * 1000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const PRODUCT_CODE = 'HOUSE_OF_SCENT';
const GRACE_PERIOD_DAYS = 3;

export interface OfflineLicensePayload {
  version: 1;
  product: typeof PRODUCT_CODE;
  licenseId: string;
  installationId: string;
  customerName: string;
  issuedAt: string;
  expiresAt: string;
  gracePeriodDays: 3;
  features: string[];
}

export type LicenseStatus =
  | 'NOT_REQUIRED'
  | 'SIGNING_KEY_NOT_CONFIGURED'
  | 'UNACTIVATED'
  | 'ACTIVE'
  | 'GRACE_PERIOD'
  | 'EXPIRED'
  | 'INVALID'
  | 'INSTALLATION_MISMATCH'
  | 'CLOCK_ROLLBACK';

export interface LicenseSupportContact {
  name: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
}

export interface LicenseStatusResult {
  enforcementEnabled: boolean;
  supportContact: LicenseSupportContact;
  status: LicenseStatus;
  installationId: string;
  customerName?: string;
  licenseId?: string;
  expiresAt?: string;
  graceUntil?: string;
  graceDaysRemaining?: number;
  message: string;
}

@Injectable()
export class LicensingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  isEnforcementEnabled(): boolean {
    const value = this.config.get<string>('LICENSE_ENFORCEMENT_ENABLED');
    return value === 'true' || value === '1';
  }

  private now(): Date {
    return new Date();
  }

  private supportContact(): LicenseSupportContact {
    const name = this.config.get<string>('LICENSE_SUPPORT_NAME')?.trim();
    const phone = this.config.get<string>('LICENSE_SUPPORT_PHONE')?.trim();
    const whatsapp = this.config.get<string>('LICENSE_SUPPORT_WHATSAPP')?.trim();
    const email = this.config.get<string>('LICENSE_SUPPORT_EMAIL')?.trim();

    return {
      name: name || 'House of Scent Support',
      ...(phone ? { phone } : {}),
      ...(whatsapp ? { whatsapp } : {}),
      ...(email ? { email } : {}),
    };
  }

  private async getState(): Promise<LicenseState> {
    return this.prisma.licenseState.upsert({
      where: { id: 'main' },
      update: {},
      create: { id: 'main', installationId: randomUUID() },
    });
  }

  private publicKey(): string | null {
    const configured = this.config.get<string>('LICENSE_PUBLIC_KEY_PEM');
    const value = configured?.trim() || LICENSE_PUBLIC_KEY_PEM.trim();
    return value || null;
  }

  private decodeAndVerify(token: string): OfflineLicensePayload | null {
    const publicKeyPem = this.publicKey();
    if (!publicKeyPem) return null;

    try {
      const parts = token.trim().split('.');
      if (parts.length !== 3 || parts[0] !== 'HOS1') return null;

      const encodedPayload = parts[1];
      const signature = Buffer.from(parts[2], 'base64url');
      const validSignature = verifySignature(
        null,
        Buffer.from(encodedPayload, 'utf8'),
        createPublicKey(publicKeyPem),
        signature,
      );
      if (!validSignature) return null;

      const value = JSON.parse(
        Buffer.from(encodedPayload, 'base64url').toString('utf8'),
      ) as Partial<OfflineLicensePayload>;

      if (
        value.version !== 1 ||
        value.product !== PRODUCT_CODE ||
        typeof value.licenseId !== 'string' ||
        typeof value.installationId !== 'string' ||
        typeof value.customerName !== 'string' ||
        !value.customerName.trim() ||
        typeof value.issuedAt !== 'string' ||
        typeof value.expiresAt !== 'string' ||
        value.gracePeriodDays !== GRACE_PERIOD_DAYS ||
        !Array.isArray(value.features) ||
        !value.features.every((feature) => typeof feature === 'string')
      ) {
        return null;
      }

      const issuedAt = Date.parse(value.issuedAt);
      const expiresAt = Date.parse(value.expiresAt);
      if (
        !Number.isFinite(issuedAt) ||
        !Number.isFinite(expiresAt) ||
        expiresAt <= issuedAt
      ) {
        return null;
      }

      return value as OfflineLicensePayload;
    } catch {
      return null;
    }
  }

  private async touchLastSeen(state: LicenseState, now: Date): Promise<void> {
    if (!state.lastSeenAt || now.getTime() > state.lastSeenAt.getTime()) {
      await this.prisma.licenseState.update({
        where: { id: 'main' },
        data: { lastSeenAt: now },
      });
    }
  }

  async getStatus(): Promise<LicenseStatusResult> {
    const state = await this.getState();
    const enforcementEnabled = this.isEnforcementEnabled();

    if (!enforcementEnabled) {
      return {
        enforcementEnabled: false,
        supportContact: this.supportContact(),
        status: 'NOT_REQUIRED',
        installationId: state.installationId,
        message: 'License enforcement is not enabled on this installation.',
      };
    }

    if (!this.publicKey()) {
      return {
        enforcementEnabled: true,
        supportContact: this.supportContact(),
        status: 'SIGNING_KEY_NOT_CONFIGURED',
        installationId: state.installationId,
        message: 'The product signing key has not been configured. Contact the software provider.',
      };
    }

    const now = this.now();
    if (
      state.licenseKey &&
      state.lastSeenAt &&
      now.getTime() + CLOCK_SKEW_MS < state.lastSeenAt.getTime()
    ) {
      return {
        enforcementEnabled: true,
        supportContact: this.supportContact(),
        status: 'CLOCK_ROLLBACK',
        installationId: state.installationId,
        message: 'The computer date appears to have moved backwards. Correct the system date and time, then try again.',
      };
    }

    if (!state.licenseKey) {
      await this.touchLastSeen(state, now);
      return {
        enforcementEnabled: true,
        supportContact: this.supportContact(),
        status: 'UNACTIVATED',
        installationId: state.installationId,
        message: 'This shop installation needs a license key. Send the installation ID to House of Scent support.',
      };
    }

    const payload = this.decodeAndVerify(state.licenseKey);
    await this.touchLastSeen(state, now);

    if (!payload) {
      return {
        enforcementEnabled: true,
        supportContact: this.supportContact(),
        status: 'INVALID',
        installationId: state.installationId,
        message: 'The saved license key is invalid or cannot be verified. Request a replacement key.',
      };
    }

    if (payload.installationId !== state.installationId) {
      return {
        enforcementEnabled: true,
        supportContact: this.supportContact(),
        status: 'INSTALLATION_MISMATCH',
        installationId: state.installationId,
        message: 'This license key belongs to a different shop installation.',
      };
    }

    const expiresAt = new Date(payload.expiresAt);
    const graceUntil = new Date(expiresAt.getTime() + payload.gracePeriodDays * DAY_MS);
    const resultBase = {
      enforcementEnabled: true,
      supportContact: this.supportContact(),
      installationId: state.installationId,
      customerName: payload.customerName,
      licenseId: payload.licenseId,
      expiresAt: expiresAt.toISOString(),
      graceUntil: graceUntil.toISOString(),
    };

    if (now.getTime() > graceUntil.getTime()) {
      return {
        ...resultBase,
        status: 'EXPIRED',
        message: 'The House of Scent subscription has expired. Enter a renewed license key to continue.',
      };
    }

    if (now.getTime() > expiresAt.getTime()) {
      return {
        ...resultBase,
        status: 'GRACE_PERIOD',
        graceDaysRemaining: Math.max(
          0,
          Math.ceil((graceUntil.getTime() - now.getTime()) / DAY_MS),
        ),
        message: 'The subscription has reached its expiry date. The three-day grace period is active.',
      };
    }

    return {
      ...resultBase,
      status: 'ACTIVE',
      message: 'House of Scent is licensed and active.',
    };
  }

  async activate(licenseKey: string): Promise<LicenseStatusResult> {
    const state = await this.getState();
    const now = this.now();

    if (!this.publicKey()) {
      throw new ServiceUnavailableException(
        'The product signing key has not been configured on this installation.',
      );
    }

    if (
      state.lastSeenAt &&
      now.getTime() + CLOCK_SKEW_MS < state.lastSeenAt.getTime()
    ) {
      throw new BadRequestException(
        'The computer date appears to have moved backwards. Correct the system date and time before activating.',
      );
    }

    const payload = this.decodeAndVerify(licenseKey);
    if (!payload) {
      throw new BadRequestException('This license key is invalid. Check that the entire key was copied correctly.');
    }

    if (payload.installationId !== state.installationId) {
      throw new BadRequestException(
        'This license key was generated for a different installation ID.',
      );
    }

    const issuedAt = Date.parse(payload.issuedAt);
    const expiresAt = Date.parse(payload.expiresAt);
    if (issuedAt > now.getTime() + CLOCK_SKEW_MS) {
      throw new BadRequestException('This license key is not valid yet.');
    }

    const graceUntil = expiresAt + payload.gracePeriodDays * DAY_MS;
    if (now.getTime() > graceUntil) {
      throw new BadRequestException('This license key has already expired. Request a new key.');
    }

    await this.prisma.licenseState.update({
      where: { id: 'main' },
      data: {
        licenseKey: licenseKey.trim(),
        activatedAt: now,
        lastSeenAt: now,
      },
    });

    return this.getStatus();
  }

  async assertLicensed(): Promise<void> {
    if (!this.isEnforcementEnabled()) return;

    const status = await this.getStatus();
    if (status.status === 'ACTIVE' || status.status === 'GRACE_PERIOD') return;

    throw new HttpException(
      {
        statusCode: 402,
        code: 'HOUSE_OF_SCENT_LICENSE_REQUIRED',
        licenseStatus: status.status,
        message: status.message,
        installationId: status.installationId,
        supportContact: status.supportContact,
      },
      402,
    );
  }
}
