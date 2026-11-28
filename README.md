# House of Scent Backend

Backend API for the House of Scent online store, inventory management, physical-shop POS, payments, receipts and reporting.

## Stack

- NestJS + TypeScript
- PostgreSQL + Prisma
- JWT for admin/staff authentication
- Jest
- Swagger / OpenAPI
- Docker Compose for local PostgreSQL

## Authentication boundary

- **Customers do not log in.** Customer-facing browsing and checkout are guest flows.
- Only business users (owner, admin, manager and staff) have accounts.
- Admin endpoints are protected with bearer JWT authentication and role checks.
- The first OWNER is created only through the controlled bootstrap script. Public/admin user creation cannot assign OWNER.
- OWNER can create ADMIN, MANAGER and STAFF accounts. ADMIN can create MANAGER and STAFF accounts.

## Getting started

1. Install dependencies: `npm install`
2. Copy environment: `cp .env.example .env`
3. Set a strong `JWT_SECRET` (at least 32 random characters).
4. Start PostgreSQL: `docker compose up -d postgres`
5. Generate Prisma client: `npm run prisma:generate`
6. Create local schema migration: `npm run prisma:migrate -- --name init`
7. Create first owner by setting `BOOTSTRAP_OWNER_NAME`, `BOOTSTRAP_OWNER_EMAIL`, and `BOOTSTRAP_OWNER_PASSWORD` in `.env`, then run `npm run admin:bootstrap-owner`.
8. Start API: `npm run start:dev`

## Admin API

- `POST /api/v1/admin/auth/login` — admin/staff login
- `GET /api/v1/admin/auth/me` — current authenticated admin profile
- `POST /api/v1/admin/users` — create staff/admin account (OWNER or ADMIN; role restrictions apply)
- `GET /api/v1/admin/users` — list business users (OWNER, ADMIN, MANAGER)

Swagger: `http://localhost:3000/docs`

## Public customer API

Customer-facing routes will be public and will not require customer accounts. The customer identity stored on an order is contact/shipping information, not an authenticated login.

## Core business rules

1. Online orders and in-store POS sales use the same product and inventory records.
2. Inventory is tracked per branch, with support for multiple branches.
3. Pending orders can reserve stock to prevent overselling.
4. Stock on hand is reduced only when payment is confirmed and the sale is finalized.
5. A receipt is issued only after payment confirmation.
6. Stock adjustments, restocks, sales, returns, reservations and damage must create an auditable movement.
7. Profit reporting depends on capturing product cost as well as selling price.

Never commit `.env` or production secrets. Passwords are hashed; role checks are enforced by the API.
