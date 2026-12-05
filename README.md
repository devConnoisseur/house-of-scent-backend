# House of Scent Backend

Admin inventory and operations API.

## Scope
Staff authentication and roles, branches, product categories and products, branch-level inventory, stock-in/out and adjustments, immutable stock movement history, low-stock alerts, incoming-order visibility and dashboard summary. Customer accounts, public checkout, POS sale creation, payment processing and receipt printing remain out of scope.

## Stack
NestJS 11, TypeScript, PostgreSQL 16, Prisma 6, JWT, bcryptjs, Swagger, Jest.

## Roles
- OWNER: all branches, users, catalog, inventory and dashboard.
- ADMIN: all branches and inventory; can manage manager/staff but not other admins.
- MANAGER: assigned branch; can manage catalog and inventory, view branch staff/orders.
- STAFF: assigned branch; can view catalog/inventory/orders and record stock-in/out.
Managers and staff must have a branch. Owner is created only by the one-time bootstrap script. The JWT guard reads current active state, role and branch from the database on each request.

## Local setup
1. Node.js 22+ and npm install.
2. Copy .env.example to .env and set a unique JWT_SECRET of at least 32 characters.
3. docker compose up -d postgres.
4. npm run prisma:generate
5. npm run prisma:migrate -- --name init (development) or npm run prisma:deploy (after migrations exist).
6. Set BOOTSTRAP_OWNER_NAME, BOOTSTRAP_OWNER_EMAIL and BOOTSTRAP_OWNER_PASSWORD in .env; run npm run admin:bootstrap-owner.
7. npm run start:dev
Swagger is at http://localhost:3000/docs.

## Admin endpoints
All require Bearer JWT except login.
- POST /api/v1/admin/auth/login; GET /api/v1/admin/auth/me
- GET/POST /api/v1/admin/branches; PATCH /api/v1/admin/branches/:id
- GET/POST /api/v1/admin/categories; PATCH /api/v1/admin/categories/:id
- GET/POST /api/v1/admin/products; GET/PATCH /api/v1/admin/products/:id
- GET /api/v1/admin/inventory
- POST /api/v1/admin/inventory/stock-in
- POST /api/v1/admin/inventory/stock-out
- POST /api/v1/admin/inventory/adjustments
- POST /api/v1/admin/inventory/reorder-level
- GET /api/v1/admin/inventory/low-stock
- GET /api/v1/admin/inventory/movements
- GET /api/v1/admin/orders
- GET /api/v1/admin/dashboard/summary
- POST/GET /api/v1/admin/users; PATCH /api/v1/admin/users/:id
- GET /api/v1/health/live; GET /api/v1/health/ready

## Inventory invariants
Inventory is unique per product and branch. Available = on-hand - reserved. Stock changes lock the inventory row in a database transaction, reject negative or below-reserved stock, and append a movement snapshot atomically. Movement history has no edit/delete API. Low stock uses available quantity <= reorder level. Product cost is optional; stock valuation counts recorded cost prices only. Dashboard sales sum confirmed payment records already linked to orders; this API does not confirm payments or create sales.

## Deployment
Use managed PostgreSQL, set DATABASE_URL, JWT_SECRET, PORT, NODE_ENV=production and restrictive CORS_ORIGINS. Release commands: npm ci, npm run prisma:deploy, npm run build; start with npm run start:prod. Health check: /api/v1/health/ready. Bootstrap owner via a secure one-off job; do not log or commit secrets. Configure automated database backups and application monitoring. This change does not provision cloud resources.
