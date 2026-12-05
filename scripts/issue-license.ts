import { randomUUID, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { OfflineLicensePayload } from '../src/licensing/licensing.service';

function argument(name: string): string | undefined {
  const index = process.argv.indexOf('--' + name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function addMonths(source: Date, months: number): Date {
  const result = new Date(source);
  const originalDay = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(originalDay, lastDay));
  return result;
}

function main(): void {
  const installationId = argument('installation-id');
  const customerName = argument('customer');
  const monthsText = argument('months') ?? '1';
  const months = Number(monthsText);

  if (!installationId || !/^[0-9a-f-]{36}$/i.test(installationId)) {
    throw new Error('Pass a valid --installation-id copied from the customer installation.');
  }
  if (!customerName?.trim()) {
    throw new Error('Pass the customer shop name with --customer "Shop name".');
  }
  if (!Number.isInteger(months) || months < 1 || months > 36) {
    throw new Error('--months must be a whole number between 1 and 36.');
  }

  const privateKeyPath = resolve(
    process.cwd(),
    argument('private-key') ?? '.secrets/license-private.pem',
  );
  const privateKey = readFileSync(privateKeyPath, 'utf8');
  const issuedAt = new Date();
  const expiresAt = addMonths(issuedAt, months);

  const payload: OfflineLicensePayload = {
    version: 1,
    product: 'HOUSE_OF_SCENT',
    licenseId: randomUUID(),
    installationId,
    customerName: customerName.trim().slice(0, 120),
    issuedAt: issuedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    gracePeriodDays: 3,
    features: ['inventory', 'sales', 'orders', 'reports', 'staff'],
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = sign(
    null,
    Buffer.from(encodedPayload, 'utf8'),
    privateKey,
  ).toString('base64url');

  console.log('');
  console.log('HOUSE OF SCENT OFFLINE LICENSE');
  console.log('Customer: ' + payload.customerName);
  console.log('Installation: ' + payload.installationId);
  console.log('Valid until: ' + payload.expiresAt);
  console.log('Grace period: 3 days');
  console.log('');
  console.log('LICENSE KEY (send this entire value to the customer):');
  console.log('HOS1.' + encodedPayload + '.' + signature);
  console.log('');
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
