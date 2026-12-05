import { generateKeyPairSync, sign } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { LicensingService, OfflineLicensePayload } from './licensing.service';

describe('LicensingService', () => {
  const keys = generateKeyPairSync('ed25519');
  const publicKey = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const privateKey = keys.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  let record: {
    id: string;
    installationId: string;
    licenseKey: string | null;
    activatedAt: Date | null;
    lastSeenAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  } | null;
  let service: LicensingService;
  let now: Date;

  const signedKey = (payload: OfflineLicensePayload): string => {
    const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = sign(null, Buffer.from(encoded, 'utf8'), privateKey).toString('base64url');
    return 'HOS1.' + encoded + '.' + signature;
  };

  beforeEach(() => {
    now = new Date('2026-12-05T12:00:00.000Z');
    record = null;
    const prismaMock = {
      licenseState: {
        upsert: jest.fn(async ({ create }: { create: { id: string; installationId: string } }) => {
          if (!record) {
            record = {
              ...create,
              licenseKey: null,
              activatedAt: null,
              lastSeenAt: null,
              createdAt: now,
              updatedAt: now,
            };
          }
          return record;
        }),
        update: jest.fn(async ({ data }: { data: Partial<NonNullable<typeof record>> }) => {
          if (!record) throw new Error('License state was not created');
          record = { ...record, ...data };
          return record;
        }),
      },
    } as unknown as PrismaService;
    const configMock = {
      get: jest.fn((key: string) => {
        if (key === 'LICENSE_ENFORCEMENT_ENABLED') return 'true';
        if (key === 'LICENSE_PUBLIC_KEY_PEM') return publicKey;
        if (key === 'LICENSE_SUPPORT_NAME') return 'Regel Support';
        if (key === 'LICENSE_SUPPORT_PHONE') return '+2348000000000';
        return undefined;
      }),
    } as unknown as ConfigService;
    service = new LicensingService(prismaMock, configMock);
    jest.spyOn(service as unknown as { now: () => Date }, 'now').mockImplementation(() => now);
  });

  function payload(installationId: string): OfflineLicensePayload {
    return {
      version: 1,
      product: 'HOUSE_OF_SCENT',
      licenseId: '4aabf8f0-16c2-4c7e-a5bd-f02c7e8c7d40',
      installationId,
      customerName: 'Test Perfume Shop',
      issuedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      gracePeriodDays: 3,
      features: ['inventory', 'sales'],
    };
  }

  it('creates a stable installation ID and reports an unactivated installation', async () => {
    const status = await service.getStatus();
    expect(status.status).toBe('UNACTIVATED');
    expect(status.installationId).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it('activates only a signed key bound to this installation', async () => {
    const initial = await service.getStatus();
    const key = signedKey(payload(initial.installationId));
    const activated = await service.activate(key);
    expect(activated.status).toBe('ACTIVE');
    expect(activated.customerName).toBe('Test Perfume Shop');
  });

  it('rejects a license key issued for another installation', async () => {
    await service.getStatus();
    const key = signedKey(payload('11111111-1111-4111-8111-111111111111'));
    await expect(service.activate(key)).rejects.toThrow('different installation ID');
  });

  it('allows the signed three-day grace period and expires locally afterwards', async () => {
    const initial = await service.getStatus();
    const license = payload(initial.installationId);
    license.expiresAt = new Date(now.getTime() + 1000).toISOString();
    await service.activate(signedKey(license));

    now = new Date(new Date(license.expiresAt).getTime() + 24 * 60 * 60 * 1000);
    expect((await service.getStatus()).status).toBe('GRACE_PERIOD');

    now = new Date(new Date(license.expiresAt).getTime() + 4 * 24 * 60 * 60 * 1000);
    expect((await service.getStatus()).status).toBe('EXPIRED');
  });

  it('blocks protected operations after the grace period expires', async () => {
    const initial = await service.getStatus();
    const license = payload(initial.installationId);
    license.expiresAt = new Date(now.getTime() + 1000).toISOString();
    await service.activate(signedKey(license));

    now = new Date(new Date(license.expiresAt).getTime() + 4 * 24 * 60 * 60 * 1000);
    try {
      await service.assertLicensed();
      throw new Error('Expected expired license to block protected operations.');
    } catch (error) {
      expect((error as { getStatus: () => number }).getStatus()).toBe(402);
    }
  });

  it('returns the configured offline support contact with license status', async () => {
    const status = await service.getStatus();
    expect(status.supportContact).toEqual({
      name: 'Regel Support',
      phone: '+2348000000000',
    });
  });

  it('allows a fresh signed renewal to reactivate after the old license and grace period expire', async () => {
    const initial = await service.getStatus();
    const firstLicense = payload(initial.installationId);
    firstLicense.expiresAt = new Date(now.getTime() + 1000).toISOString();
    await service.activate(signedKey(firstLicense));

    now = new Date(new Date(firstLicense.expiresAt).getTime() + 4 * 24 * 60 * 60 * 1000);
    expect((await service.getStatus()).status).toBe('EXPIRED');

    const renewal = payload(initial.installationId);
    renewal.licenseId = '5bbb8f0f-16c2-4c7e-a5bd-f02c7e8c7d41';
    renewal.issuedAt = now.toISOString();
    renewal.expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();

    const activated = await service.activate(signedKey(renewal));
    expect(activated.status).toBe('ACTIVE');
    expect(activated.licenseId).toBe(renewal.licenseId);
    await expect(service.assertLicensed()).resolves.toBeUndefined();
  });

  it('detects a system clock rollback after activation', async () => {
    const initial = await service.getStatus();
    await service.activate(signedKey(payload(initial.installationId)));
    now = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    expect((await service.getStatus()).status).toBe('CLOCK_ROLLBACK');
  });

  it('rejects a modified license signature', async () => {
    const initial = await service.getStatus();
    const key = signedKey(payload(initial.installationId));
    const changed = key.slice(0, -4) + 'AAAA';
    await expect(service.activate(changed)).rejects.toThrow('invalid');
  });
});
