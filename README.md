# House of Scent — Offline-capable shop inventory and sales

An internal, local-network retail application: all four shop laptops use a browser to connect to one shop PC hosting **NestJS + PostgreSQL**. Internet is not required for normal cash sales, manually verified transfer receipts, stock alerts and reports.

Customer storefront, public checkout and payment-gateway integration are deliberately out of scope.

## Available features

- **Staff accounts:** OWNER, ADMIN, MANAGER and STAFF roles. One-time owner bootstrap.
- **Catalogue:** perfume, diffuser, body spray and other products; size variants get their own SKUs; categories, prices and product images.
- **Inventory:** stock-in, stock-out and manual adjustments; separate branch balances; reserved stock; every movement attributed to a staff account.
- **Sales:** every cashier can create a pending order, enter quantity (including 12, 30 or 40), offer a one-off unit price, apply a fixed discount and record the reason. Catalogue price remains unchanged.
- **Order lifecycle:** creating an unpaid shop order reserves stock. Marking it PAID after verifying the payment removes reserved units from on-hand exactly once. Cancelling an unpaid order releases reservations.
- **Receipts:** unique number, cashier, timestamp, item quantities and prices, discounts, payment method, logo, address, city and phone. The logo and contact info are editable in Business settings. Paid receipts retain the branding snapshot from payment time.
- **Printing:** receipt launches the browser's native print dialog with an 80mm thermal layout. Choose your installed USB or network printer. Automatic silent printing depends on explicit browser/kiosk and printer configuration; not performed by the API.
- **Stock alerts:** persistent alerts created when available stock reaches/breaches its reorder level. Owner/admin see all branches; each cashier sees their branch. Browser polls the LAN server every 15 seconds; alerts resolve after restocking or cancellation.
- **Reports:** daily, weekly and monthly confirmed sales (Africa/Lagos dates), discounts, quantities, payment-method and cashier breakdowns, top products. Print or download CSV.
- **Owner visibility:** cashier attribution, discount reasons, stock movements and sales summaries.

### Important limits

Bank transfers are marked paid only after a staff member has manually verified receipt of funds. Internet-free operation **does not** independently verify transfers or authorise card payments. No refunds, credit terms, unattended direct printer spooler or complete login audit yet. No public internet exposure is recommended.

## Run the entire shop system on one PC (Docker Desktop)

1. Install Docker Desktop and Git on the **server computer** (or Docker Engine + Compose on Linux).
2. Clone the inventory branch, or use it after merging:
   `git clone https://github.com/devConnoisseur/house-of-scent-backend.git`
   `cd house-of-scent-backend`
   `git switch feat/inventory-mvp-20261205`
3. Copy `.env.example` to `.env`. Set different, strong values for `POSTGRES_PASSWORD` and `JWT_SECRET` (at least 32 random characters). Configure `BOOTSTRAP_OWNER_NAME`, `BOOTSTRAP_OWNER_EMAIL`, `BOOTSTRAP_OWNER_PASSWORD` for the first owner.
4. Start with `docker compose up -d --build`. The application runs migrations on startup.
5. Create the one-time owner: `docker compose exec app npm run admin:bootstrap-owner`.
6. Open `http://localhost:3000` in a browser. Swagger is `http://localhost:3000/docs`.
7. Owner creates the shop branch, staff users, products and initial stock.
8. **Owner must replace the demonstration logo, address and phone** under Business settings before printing real customer receipts.

On the other three laptops (same Wi-Fi), open `http://SERVER_LAN_IP:3000`. They need only a browser, not Git, source code, Docker or a database. Give the server a DHCP reservation/static LAN address, leave it powered on, allow inbound TCP 3000 **only on the private LAN**, and do not forward the port through the router. Keep PostgreSQL bound to 127.0.0.1 on the shop server.

Do not use a personal laptop that may sleep or leave the building as the always-on server. A dedicated PC and UPS are recommended.

## Manual offline licensing (no cloud service required)

House of Scent uses vendor-issued, digitally signed offline license keys. There is no cloud licensing server, online payment verification or automatic subscription check. The customer pays the vendor and contacts support; the vendor verifies payment manually, issues a key on the vendor workstation and sends it to the shop.

### Vendor workstation setup

1. Run `npm run license:keys` once if the vendor signing pair has not already been created. This creates `.secrets/license-private.pem` and writes the matching public key to `src/licensing/license-public-key.ts`.
2. Back up the private key securely in at least two protected locations. Never commit, email or distribute it. Losing it means new renewals cannot be signed for this public key.
3. Keep the public key source committed in the customer application build. The customer receives only the public verification key; the private signing key is never shipped.
4. Issue a monthly key after manually confirming payment:

   `npm run license:issue -- --installation-id <INSTALLATION_ID> --customer "Shop name" --months 1 --payment-reference "BANK-REF"`

   Use `--months 3`, `6` or `12` for longer terms. The script records each issuance in the vendor-only `.secrets/license-register.json` file. It stores customer/installation metadata and a key fingerprint, not the raw license key.
5. View the local customer and renewal history with `npm run license:customers`. Filter by installation ID with `npm run license:customers -- --installation-id <ID>` or by shop name with `npm run license:customers -- --customer "Shop"`.

### Customer renewal flow

1. The app shows the shop's installation ID on the activation screen. The customer sends it to House of Scent support and pays using the vendor's normal payment process.
2. The vendor verifies payment manually, issues a fresh signed key for that same installation ID and sends the complete `HOS1.` value by WhatsApp or email.
3. The customer pastes the key into the activation screen. The app verifies the Ed25519 signature and installation binding locally, then activates without internet.
4. If the original term expires, the customer has a three-day grace period. After that, login and protected API operations are blocked and the activation/expiry screen is shown. Shop data is not deleted.
5. A fresh renewal key issued after the old license and grace period have expired can still be activated. Activation and status endpoints remain available while locked so a customer can restore access.

The signing key is asymmetric: the private key signs licenses on the vendor computer; the public key embedded in the app verifies them. Do not put a shared private secret in the customer application. Local offline controls are practical deterrents, not absolute protection against a Windows administrator who can modify the machine or program.

### Support details on the expiry screen

Set `LICENSE_SUPPORT_NAME`, `LICENSE_SUPPORT_PHONE`, `LICENSE_SUPPORT_WHATSAPP` and `LICENSE_SUPPORT_EMAIL` in the shop's local `.env`. The activation screen displays these details along with the installation ID and renewal instructions. No online service is contacted.

### Windows customer installer

The Inno Setup project and offline deployment files live in `installer/windows`. The GitHub Actions workflow `.github/workflows/windows-installer.yml` builds a precompiled Linux/amd64 app image, bundles it with PostgreSQL, and compiles `HouseOfScent-Setup.exe`. Download the `HouseOfScent-Windows-Setup` artifact from a successful workflow run.

Docker Desktop with its WSL 2 backend is a prerequisite and is not bundled. Setup loads the prebuilt images, configures the local database and owner, enables offline licensing, installs a private-profile Windows Firewall rule and starts the app. After installation, the application and database run locally without internet. Other shop computers need only a browser on the same private LAN.

The shipped runtime image contains compiled JavaScript and assets, not the original TypeScript source tree. This reduces source exposure but cannot prevent a determined local administrator from inspecting or modifying runtime files.

## Routine backups

The `backup` container automatically saves a compressed PostgreSQL snapshot to `./backups` about five minutes after startup and every 24 hours thereafter. It retains about 30 days of snapshots. The folder persists on the shop PC outside the database volume. Monitor `docker compose logs backup` and make periodic encrypted/offsite copies; a single-PC backup does not protect against total disk failure.

On-demand backup to a local folder: `bash scripts/backup-shop.sh` (macOS/Linux). On Windows, run the same `docker compose exec -T postgres pg_dump` command through a scheduled PowerShell script or WSL. Automatic daily backups are already configured in Docker Compose. The manual script is available for before-upgrade backups. Make encrypted offsite/USB copies periodically. **Test restoring backups to a separate, empty database** before relying on them. Never overwrite live data with a restore.

## Development

Node.js 22+, PostgreSQL 16. `npm install`, `npm run prisma:generate`, `npm run prisma:deploy`, `npm run start:dev`. Or use Docker Compose as above.

`npm run check` validates Prisma, runs tests and builds. CI additionally runs both Prisma migrations and a PostgreSQL integration test covering cashier discounts, order reservation, payment idempotence, receipt snapshots, low stock alerts, cancellation and reports.

## Key private endpoints

All are under `/api/v1` and require staff login (except `/admin/auth/login`).

- `POST /admin/auth/login`; `GET /admin/auth/me`
- `GET/POST/PATCH /admin/products`; `GET/POST/PATCH /admin/categories`; `GET/POST/PATCH /admin/branches`
- `GET/POST/PATCH /admin/users`
- `GET /admin/inventory`; `POST /admin/inventory/stock-in`, `/stock-out`, `/adjustments`, `/reorder-level`; `GET /admin/inventory/movements`
- `POST /admin/orders`, `GET /admin/orders`, `GET /admin/orders/:id`, `POST /admin/orders/:id/mark-paid`, `POST /admin/orders/:id/cancel`, `GET /admin/orders/:id/receipt`
- `GET /admin/alerts?history=true`; `GET /admin/reports/sales?period=daily|weekly|monthly&date=YYYY-MM-DD`
- `GET/PATCH /admin/settings`; `GET /admin/dashboard/summary`

## Receipt printer setup

Install the manufacturer's thermal printer driver on each cashier laptop that will print. Connect by USB to that laptop, or configure a LAN-connected thermal printer on the same shop network. When the cashier marks an order paid, a print-ready receipt opens and the browser print dialog is triggered. Paid orders can be reprinted from the Paid tab. Select an 80mm paper profile and appropriate margins. The shop logo uses an editable placeholder until replaced in Business settings.

## Production and safety

The branch is intentionally configured for a private LAN. Do not expose it directly to the public internet. For external access later, use HTTPS, real payment verification, backups and hardening. Never commit .env or passwords. Windows Firewall should allow inbound TCP 3000 on the Private profile and block it on Public.
