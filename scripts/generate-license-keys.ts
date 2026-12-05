import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const secretDirectory = resolve(root, '.secrets');
const privateKeyPath = resolve(secretDirectory, 'license-private.pem');
const publicKeyPath = resolve(root, 'src/licensing/license-public-key.ts');

if (existsSync(privateKeyPath)) {
  throw new Error(
    'A private license key already exists. Refusing to overwrite it because doing so would invalidate previously issued licenses.',
  );
}

const existingPublicKey = readFileSync(publicKeyPath, 'utf8');
if (!existingPublicKey.includes("LICENSE_PUBLIC_KEY_PEM = '';")) {
  throw new Error(
    'A public license key is already configured. Do not rotate keys casually; existing customer licenses depend on it.',
  );
}

mkdirSync(secretDirectory, { recursive: true, mode: 0o700 });

const pair = generateKeyPairSync('ed25519', {
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

writeFileSync(privateKeyPath, pair.privateKey, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
writeFileSync(
  publicKeyPath,
  '// Generated on the vendor workstation by: npm run license:keys\n' +
    '// The matching private key must remain outside the repository in .secrets/.\n' +
    'export const LICENSE_PUBLIC_KEY_PEM = ' +
    JSON.stringify(pair.publicKey) +
    ';\n',
  'utf8',
);

console.log('House of Scent license signing keys created.');
console.log('PRIVATE KEY: .secrets/license-private.pem (never send or commit this file)');
console.log('PUBLIC KEY: src/licensing/license-public-key.ts (commit this file with the application)');
console.log('Back up the private key securely. Losing it means you cannot issue renewals for this key pair.');
