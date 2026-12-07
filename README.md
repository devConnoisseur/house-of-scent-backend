# Offline Inventory & Sales Management

A white-label, local-network inventory and retail application. Each business installation has its own identity, logo, website colours, receipts, users, products and inventory. Shop computers use a browser to connect to one local server PC hosting **NestJS + PostgreSQL**. Internet is not required for normal in-store operations, manually verified transfer receipts, stock alerts and reports.

Customer storefront, public checkout and payment-gateway integration are deliberately out of scope.

## Available features

- **Staff accounts:** OWNER, ADMIN, MANAGER and STAFF roles. One-time owner bootstrap.
- **Catalogue:** perfume, diffuser, body spray and other products; size variants get their own SKUs; categories, prices and product images.
- **Inventory:** stock-in, stock-out and manual adjustments; separate branch balances; reserved stock; every movement attributed to a staff account.
- **Sales:** every cashier can create a pending order, enter quantity (including 12, 30 or 40), offer a one-off unit price, apply a fixed discount and record the reason. Catalogue price remains unchanged.
- **Order lifecycle:** creating an unpaid shop order reserves stock. Marking it PAID after verifying the payment removes reserved units from on-hand exactly once. Cancelling an unpaid order releases reservations.
- **White-label business identity:** configure the business / website name, upload a logo, and choose primary, secondary and accent HEX colours. The login screen, browser title and favicon, sidebar, page headers, navigation, action buttons and highlights update from the saved settings. Text contrast is selected automatically for custom colours.
- **Customer register:** the cashier can enter a customer's phone number and look up an existing customer from the local database. Nigerian local (080...) and +234 formats are normalized to the same lookup key. A new customer is saved when their first sale is recorded.
- **Receipts:** unique number, customer name and phone, cashier, timestamp, item quantities and prices, per-item discounts, payment method, business name, logo, address, city, business phone number(s) and footer. Paid receipts retain the branding snapshot from payment time.
- **Printing:** receipt opens the browser's native print dialog in a compact A5 portrait invoice layout with a six-column table (Product, Description, Quantity, Rate, Discount, Amount). Select A5 paper in the printer driver. Automatic silent printing depends on explicit browser/kiosk and printer configuration; not performed by the API.
- **Stock alerts:** persistent alerts created when available stock reaches/breaches its reorder level. Owner/admin see all branches; each cashier sees their branch. Browser polls the LAN server every 15 seconds; alerts resolve after restocking or cancellation.
- **Reports:** daily, weekly and monthly confirmed sales (Africa/Lagos dates), discounts, quantities, payment-method and cashier breakdowns, top products. Print or download CSV.
- **Owner visibility:** cashier attribution, discount reasons, stock movements and sales summaries.

### Important limits

Bank transfers are marked paid only after a staff member has manually verified receipt of funds. Internet-free operation **does not** independently verify transfers or authorise card payments. No refunds, credit terms, unattended direct printer spooler or complete login audit yet. No public internet exposure is recommended.

## Windows installer (recommended for shop clients)

A native Windows x64 single-file installer is distributed separately as `HouseOfScent-Setup-<version>-x64.exe`. It bundles the compiled NestJS application, production Node.js runtime, PostgreSQL 16 server installer, Microsoft Visual C++ runtime and Windows service wrapper. Clients do not need Docker, Node.js, Git or PostgreSQL installed beforehand. New installer builds are handled manually; this repository intentionally has no GitHub Actions or other CI/CD workflows.

1. Run the installer as a Windows administrator on the dedicated shop server PC.
2. Enter the business name and create the first OWNER account in the installer.
3. Setup installs PostgreSQL locally, creates the shop database, applies Prisma migrations, bootstraps the OWNER, enables offline license enforcement and registers the application as an automatic Windows service.
4. The installer opens the local website and displays the shop LAN address. The owner activates the installation by sending its installation ID to the vendor and entering the signed offline license key.
5. Configure the logo, brand colours, receipt address and footer under Business Settings.

**Other cashier computers:** open a browser and visit `http://SERVER_LAN_IP:PORT`. Only the dedicated server PC runs the application and PostgreSQL. Cashier laptops need only a browser. Keep the server PC powered on and prevent it from sleeping during business hours.

**Network safety:** the application listens on the shop LAN. The installer creates a Windows Firewall rule for the selected app port on the Private profile and Local Subnet only. PostgreSQL listens on loopback and is not exposed to the LAN. Do not forward the app port through the router or expose it to the public internet.

**Local data and recovery:** PostgreSQL data, app configuration and logs live under `C:\ProgramData\HouseOfScent`. Normal upgrades preserve this directory. Uninstall deliberately preserves the database and configuration. A verified database backup is created during setup and daily at 2:00 AM; local snapshots are retained for 30 days under `C:\ProgramData\HouseOfScent\backups`. These local snapshots can help recover accidental deletion, but they do NOT protect against a failed, stolen or wiped PC. Export a portable backup to an encrypted USB drive regularly:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\Program Files\House of Scent\scripts\windows\export-shop-backup.ps1" -DestinationPath "E:\HouseOfScentBackups"
```

The exported ZIP contains the database, customer records, products, stock, orders, staff, branding and offline license state, plus a checksum manifest. It does not include passwords or vendor signing keys. Store it separately from the shop PC; it contains customer and business data. To export an older daily snapshot instead of the current state, pass `-SourceBackupFile` with that `.dump` file.

**Accidental deletion on the same PC:** choose a daily snapshot from `C:\ProgramData\HouseOfScent\backups` dated before the mistake and restore it directly: 

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\Program Files\House of Scent\scripts\windows\restore-shop-backup.ps1" -BackupFile "C:\ProgramData\HouseOfScent\backups\house_of_scent_YYYYMMDD_HHMMSS.dump"
```

To move that historical snapshot to USB first, run `export-shop-backup.ps1 -SourceBackupFile "<path-to-dump>" -DestinationPath "E:\HouseOfScentBackups"`.

**Restore on a replacement PC:** install the current House of Scent version first, copy the portable ZIP to that PC, then run PowerShell as Administrator:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\Program Files\House of Scent\scripts\windows\restore-shop-backup.ps1" -BackupFile "E:\HouseOfScentBackups\HouseOfScent-Backup-YYYYMMDD-HHmmss.zip"
```

The restore script verifies the archive and checksum, creates a safety snapshot of the target database, restores the backup and applies any pending migrations. It asks you to type `RESTORE` because the current target database will be replaced. On a replacement PC, sign in using the owner/staff accounts from the backup, not the temporary account created during the fresh install. The database backup also restores the offline license state and installation ID, so the existing signed key should remain valid when the same vendor public key is in the installed version.

Restoring a database rewinds the entire shop to the backup time; all changes made after that backup will be lost. It is not a selective single-record undo. If the PC and all off-device backups are lost, an offline installation has no cloud copy from which the vendor can recover the data.

**License security:** the installer contains the vendor's public verification key only. The private signing key remains on the vendor workstation and must never be included in a customer installer or repository. The first launch shows the installation ID and activation screen; no cloud connection is required.

**Source packaging:** the installer ships compiled JavaScript, static assets and production dependencies rather than the TypeScript source tree. A Windows installer is not cryptographic source-code protection: determined users with local administrator access can inspect or reverse-engineer packaged JavaScript. Never place signing secrets, API credentials or vendor private keys in the payload.

## Run the entire shop system on one PC (Docker Desktop)



1. Install Docker Desktop and Git on the **server computer** (or Docker Engine + Compose on Linux).
2. Clone the repository's `main` branch:
   `git clone https://github.com/devConnoisseur/house-of-scent-backend.git`
   `cd house-of-scent-backend`
3. Copy `.env.example` to `.env`. Set different, strong values for `POSTGRES_PASSWORD` and `JWT_SECRET` (at least 32 random characters). Configure `BOOTSTRAP_OWNER_NAME`, `BOOTSTRAP_OWNER_EMAIL`, `BOOTSTRAP_OWNER_PASSWORD` for the first owner.
4. Start with `docker compose up -d --build`. The application runs migrations on startup.
5. Create the one-time owner: `docker compose exec app npm run admin:bootstrap-owner`.
6. Open `http://localhost:3000` in a browser. Swagger is `http://localhost:3000/docs`.
7. Owner creates the shop branch, staff users, products and initial stock.
8. **Owner or admin should configure the business name, logo, brand colours, address and phone** under Business settings before using the application with staff or printing real customer receipts.

On the other three laptops (same Wi-Fi), open `http://SERVER_LAN_IP:3000`. They need only a browser, not Git, source code, Docker or a database. Give the server a DHCP reservation/static LAN address, leave it powered on, allow inbound TCP 3000 **only on the private LAN**, and do not forward the port through the router. Keep PostgreSQL bound to 127.0.0.1 on the shop server.

Do not use a personal laptop that may sleep or leave the building as the always-on server. A dedicated PC and UPS are recommended.

## Offline license keys (manual activation; cloud licensing comes later)

The first commercial licensing step works without a cloud server. Each installation creates a unique installation ID. The vendor issues a signed key on the development computer and sends it to the customer.

1. On the vendor workstation, run `npm run license:keys` once. This creates the private signing key at `.secrets/license-private.pem` and writes the matching public key to `src/licensing/license-public-key.ts`.
2. **Never commit, email or distribute the private key.** Back it up securely. Commit the generated public-key source file with the application so customer installations can verify keys.
3. Set `LICENSE_ENFORCEMENT_ENABLED=true` in the customer's local `.env` only after the public key has been generated and included in the application build.
4. Restart the app. The activation screen displays the shop's installation ID. The customer sends that ID to the vendor.
5. On the vendor workstation, issue a one-month key with:
   `npm run license:issue -- --installation-id <INSTALLATION_ID> --customer "Shop name" --months 1`
6. Send the complete `HOS1.` license key to the customer. They paste it into the activation screen.

The signed key is bound to that installation ID, includes its expiry date and carries a three-day grace period. The local app enforces expiry without needing the cloud. It also records the last observed system time and flags a significant clock rollback. This is a practical offline control, not tamper-proof protection against a person with Windows administrator access.

For existing development installations, licensing enforcement defaults to off. Do not enable it until the vendor signing key has been generated and the public key is part of the app build. The cloud licensing service, online payment verification and remote suspension dashboard are future enhancements. The Windows installer uses the existing manual offline-key workflow and does not require cloud services.

## Routine backups

The `backup` container automatically saves a compressed PostgreSQL snapshot to `./backups` about five minutes after startup and every 24 hours thereafter. It retains about 30 days of snapshots. The folder persists on the shop PC outside the database volume. Monitor `docker compose logs backup` and make periodic encrypted/offsite copies; a single-PC backup does not protect against total disk failure.

On-demand backup to a local folder: `bash scripts/backup-shop.sh` (macOS/Linux). On Windows, run the same `docker compose exec -T postgres pg_dump` command through a scheduled PowerShell script or WSL. Automatic daily backups are already configured in Docker Compose. The manual script is available for before-upgrade backups. Make encrypted offsite/USB copies periodically. **Test restoring backups to a separate, empty database** before relying on them. Never overwrite live data with a restore.

## Manual Windows installer build, updates and distribution

There is no CI/CD. Build the installer manually on a 64-bit Windows 10/11 development PC or Windows VM with Node.js 22+ and Inno Setup 6 installed. From the repository root, run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\windows\build-installer.ps1
```

The script installs dependencies, validates Prisma, runs unit tests, builds NestJS, checks the browser and PowerShell scripts, downloads and verifies the PostgreSQL/Visual C++/WinSW redistributables, packages production dependencies and compiles the installer. The result and SHA-256 checksum are written to `artifacts\`:

- `HouseOfScent-Setup-0.5.0-x64.exe`
- `SHA256SUMS.txt`

Run the installer on a clean Windows test PC and verify first-owner setup, the local database service, app readiness, licensing, receipt printing and backup/restore before distributing it. Create a GitHub Release manually and attach the EXE plus checksum file; no workflow or Actions run is involved.

**Shipping an update:** increase the version in `package.json` and `installer/HouseOfScent.iss`, build and test the new EXE, then send that installer to existing clients. They run it over their existing installation as Administrator; they should NOT uninstall first. Setup stops/replaces the app service, creates a pre-upgrade database backup, applies new Prisma migrations and restarts the service. The shop database and configuration remain under `C:\ProgramData\HouseOfScent`.

## Development

Node.js 22+, PostgreSQL 16. `npm install`, `npm run prisma:generate`, `npm run prisma:deploy`, `npm run start:dev`. Or use Docker Compose as above.

`npm run check` validates Prisma, runs tests and builds. These checks and Windows installer builds are run manually. No automated CI/CD workflows are configured. Before distributing a new installer, manually verify database migrations, the Windows service startup, offline license gating, owner bootstrap, A5 receipt printing and backup/restore.

## Key private endpoints

All are under `/api/v1` and require staff login (except `/admin/auth/login`).

- `POST /admin/auth/login`; `GET /admin/auth/me`
- `GET/POST/PATCH /admin/products`; `GET/POST/PATCH /admin/categories`; `GET/POST/PATCH /admin/branches`
- `GET/POST/PATCH /admin/users`
- `GET /admin/inventory`; `POST /admin/inventory/stock-in`, `/stock-out`, `/adjustments`, `/reorder-level`; `GET /admin/inventory/movements`
- `POST /admin/orders`, `GET /admin/orders`, `GET /admin/orders/:id`, `POST /admin/orders/:id/mark-paid`, `POST /admin/orders/:id/cancel`, `GET /admin/orders/:id/receipt`
- `GET /admin/alerts?history=true`; `GET /admin/reports/sales?period=daily|weekly|monthly&date=YYYY-MM-DD`
- `GET/PATCH /admin/settings`; `GET /admin/settings/receipt-branding`; public read-only `GET /public/branding`; `GET /admin/dashboard/summary`

## Receipt printer setup

The default invoice receipt is designed for A5 portrait paper (148 × 210 mm), not full A4. It includes the shop logo on the left, business address and phone number(s) on the right, customer name/phone, invoice details and a six-column product table. Install the printer driver on the server/cashier PC and select A5 paper with portrait orientation and the normal 8 mm margins in the browser print dialog. Paid orders can be reprinted from the Paid tab. Configure the shop logo and contact details in Business Settings before printing.

## Production and safety

The branch is intentionally configured for a private LAN. Do not expose it directly to the public internet. For external access later, use HTTPS, real payment verification, backups and hardening. Never commit .env or passwords. Windows Firewall should allow inbound TCP 3000 on the Private profile and block it on Public.
