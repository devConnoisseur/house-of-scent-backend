import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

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

function date(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 'Invalid date' : parsed.toISOString().slice(0, 10);
}

function status(record: LicenseRegisterRecord, now: number): string {
  const expires = Date.parse(record.expiresAt);
  const grace = Date.parse(record.graceUntil);
  if (!Number.isFinite(expires) || !Number.isFinite(grace)) return 'INVALID RECORD';
  if (now <= expires) return 'ACTIVE';
  if (now <= grace) return 'GRACE';
  return 'EXPIRED';
}

function main(): void {
  const registerPath = resolve(process.cwd(), '.secrets/license-register.json');
  if (!existsSync(registerPath)) {
    console.log('No local license register yet. Issue the first license with npm run license:issue.');
    return;
  }

  const parsed = JSON.parse(readFileSync(registerPath, 'utf8')) as {
    version: number;
    records: LicenseRegisterRecord[];
  };
  if (parsed.version !== 1 || !Array.isArray(parsed.records)) {
    throw new Error('The local license register is invalid.');
  }

  const installationId = argument('installation-id')?.toLowerCase();
  const customer = argument('customer')?.toLowerCase();
  const records = parsed.records
    .filter((record) => !installationId || record.installationId.toLowerCase() === installationId)
    .filter((record) => !customer || record.customerName.toLowerCase().includes(customer))
    .sort((a, b) => Date.parse(b.issuedAt) - Date.parse(a.issuedAt));

  console.log('');
  console.log('HOUSE OF SCENT — LOCAL LICENSE REGISTER');
  console.log('Records: ' + records.length);
  console.log('');

  if (!records.length) {
    console.log('No matching license records.');
    return;
  }

  for (const record of records) {
    console.log('Customer:        ' + record.customerName);
    console.log('Installation:    ' + record.installationId);
    console.log('License ID:      ' + record.licenseId);
    console.log('Issued:          ' + date(record.issuedAt));
    console.log('Expires:         ' + date(record.expiresAt));
    console.log('Status:          ' + status(record, Date.now()));
    console.log('Term:            ' + record.months + ' month(s)');
    console.log('Payment ref:     ' + (record.paymentReference || '—'));
    console.log('Notes:           ' + (record.notes || '—'));
    console.log('Key fingerprint: ' + record.keyFingerprint.slice(0, 16));
    console.log('----------------------------------------------');
  }
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
