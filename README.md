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
- **Receipts:** unique number, cashier, timestamp, item quantities and prices, discounts, payment method, business name, logo, address, city, phone and footer. These details are editable in Business settings. Paid receipts retain the branding snapshot from payment time.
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

For existing development installations, licensing enforcement defaults to off. Do not enable it until the vendor signing key has been generated and the public key is part of the app build. The cloud licensing service, online payment verification, remote suspension dashboard and Windows installer are subsequent stages; they are not included in this manual-key foundation.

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
- `GET/PATCH /admin/settings`; `GET /admin/settings/receipt-branding`; public read-only `GET /public/branding`; `GET /admin/dashboard/summary`

## Receipt printer setup

Install the manufacturer's thermal printer driver on each cashier laptop that will print. Connect by USB to that laptop, or configure a LAN-connected thermal printer on the same shop network. When the cashier marks an order paid, a print-ready receipt opens and the browser print dialog is triggered. Paid orders can be reprinted from the Paid tab. Select an 80mm paper profile and appropriate margins. The shop logo uses an editable placeholder until replaced in Business settings.

## Production and safety

The branch is intentionally configured for a private LAN. Do not expose it directly to the public internet. For external access later, use HTTPS, real payment verification, backups and hardening. Never commit .env or passwords. Windows Firewall should allow inbound TCP 3000 on the Private profile and block it on Public.
