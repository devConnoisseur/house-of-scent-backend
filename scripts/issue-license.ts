import { createHash, createPublicKey, randomUUID, sign, verify } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { resolve } from 'node:path';
import type { OfflineLicensePayload } from '../src/licensing/licensing.service';
import { LICENSE_PUBLIC_KEY_PEM } from '../src/licensing/license-public-key';

interface LicenseRegisterRecord {
  licenseId: string;
  installationId: string;
  customerName: string;
  issuedAt: string;
  expiresAt: string;
  graceUntil: string;
  months: number;
  paymentReference?: string;
  notes?: string;
  keyFingerprint: string;
}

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

function updateLocalRegister(record: LicenseRegisterRecord): void {
  const directory = resolve(process.cwd(), '.secrets');
  const registerPath = resolve(directory, 'license-register.json');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  let records: LicenseRegisterRecord[] = [];

  if (existsSync(registerPath)) {
    const parsed = JSON.parse(readFileSync(registerPath, 'utf8')) as {
      version?: number;
      records?: LicenseRegisterRecord[];
    };
    if (parsed.version !== 1 || !Array.isArray(parsed.records)) {
      throw new Error('The local license register is not valid. Back it up before changing it.');
    }
    records = parsed.records;
  }

  records.push(record);
  writeFileSync(
    registerPath,
    JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), records }, null, 2) + '\n',
    { encoding: 'utf8', mode: 0o600 },
  );
  chmodSync(registerPath, 0o600);
  chmodSync(directory, 0o700);
}

function main(): void {
  const installationId = argument('installation-id');
  const customerName = argument('customer');
  const monthsText = argument('months') ?? '1';
  const months = Number(monthsText);
  const paymentReference = argument('payment-reference');
  const notes = argument('notes');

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
  const requestedPublicKeyPath = argument('public-key');
  if (requestedPublicKeyPath && process.env.NODE_ENV !== 'test') {
    throw new Error('--public-key is reserved for automated tests. Normal issuance must verify against the public key bundled with House of Scent.');
  }
  const publicKeyPath = requestedPublicKeyPath
    ? resolve(process.cwd(), requestedPublicKeyPath)
    : undefined;
  const privateKey = readFileSync(privateKeyPath, 'utf8');
  const publicKeyPem = publicKeyPath
    ? readFileSync(publicKeyPath, 'utf8')
    : LICENSE_PUBLIC_KEY_PEM;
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
  const signature = sign(null, Buffer.from(encodedPayload, 'utf8'), privateKey).toString('base64url');
  const signatureMatchesApp = verify(
    null,
    Buffer.from(encodedPayload, 'utf8'),
    createPublicKey(publicKeyPem),
    Buffer.from(signature, 'base64url'),
  );
  if (!signatureMatchesApp) {
    throw new Error('The local private signing key does not match the public verification key bundled with House of Scent. Do not send this license.');
  }
  const licenseKey = 'HOS1.' + encodedPayload + '.' + signature;
  const graceUntil = new Date(expiresAt.getTime() + 3 * 24 * 60 * 60 * 1000);
  const keyFingerprint = createHash('sha256').update(licenseKey).digest('hex');

  updateLocalRegister({
    licenseId: payload.licenseId,
    installationId: payload.installationId,
    customerName: payload.customerName,
    issuedAt: payload.issuedAt,
    expiresAt: payload.expiresAt,
    graceUntil: graceUntil.toISOString(),
    months,
    ...(paymentReference ? { paymentReference } : {}),
    ...(notes ? { notes } : {}),
    keyFingerprint,
  });

  console.log('');
  console.log('HOUSE OF SCENT OFFLINE LICENSE');
  console.log('Customer: ' + payload.customerName);
  console.log('Installation: ' + payload.installationId);
  console.log('Valid until: ' + payload.expiresAt);
  console.log('Grace period: 3 days');
  console.log('Local register updated: .secrets/license-register.json');
  console.log('License ID: ' + payload.licenseId);
  console.log('');
  console.log('LICENSE KEY (send this entire value to the customer):');
  console.log(licenseKey);
  console.log('');
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
