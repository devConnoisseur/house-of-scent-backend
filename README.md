# House of Scent Backend

Backend API for the House of Scent online store, inventory management, physical-shop POS, payments, receipts and reporting.

## Stack

- NestJS + TypeScript
- PostgreSQL
- Prisma ORM
- Jest
- Swagger / OpenAPI
- Docker Compose for local PostgreSQL

## Current milestone

**Milestone 0 — project foundation**

- NestJS application bootstrap
- Global request validation
- API version prefix (`/api/v1`)
- Swagger documentation (`/docs`)
- PostgreSQL connection through Prisma
- Liveness and readiness endpoints
- Initial commerce and inventory data model

Business modules will be implemented incrementally after the foundation is reviewed and tested.

## Core business rules

1. Online orders and in-store POS sales use the same product and inventory records.
2. A product can belong to a category and has a SKU, product type, cost price and selling price.
3. Inventory is tracked per branch, allowing the system to start with one shop and support more branches later.
4. Pending orders can reserve stock so the same units are not sold twice.
5. Stock on hand is reduced only when payment is confirmed and the sale is finalized.
6. A receipt is issued only after payment confirmation.
7. Stock adjustments, restocks, sales, returns, reservations and damage must create an auditable stock movement.
8. Profit reporting depends on capturing the product cost price as well as the selling price.

These rules will be enforced in transactional service methods, not by trusting values sent by the browser.

## Getting started

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Update the values in `.env` if your local PostgreSQL settings differ.

### 3. Start PostgreSQL

```bash
docker compose up -d postgres
```

### 4. Generate the Prisma client and run the first migration

```bash
npm run prisma:generate
npm run prisma:migrate -- --name init
```

### 5. Start the API

```bash
npm run start:dev
```

## Local endpoints

- `GET http://localhost:3000/api/v1/health/live` — API liveness
- `GET http://localhost:3000/api/v1/health/ready` — API and database readiness
- `http://localhost:3000/docs` — Swagger API documentation

## Planned implementation order

1. Authentication, users, roles and permissions
2. Product categories and product management
3. Branch-aware inventory and stock movement history
4. In-store POS: draft sale, payment confirmation, receipt generation
5. Online customer orders and checkout
6. Payment gateway integration and webhook verification
7. Receipt printing integration
8. Sales reports, profit summaries and low-stock alerts

## Security notes

- Never commit `.env` or production secrets.
- Passwords will be stored as secure hashes, never as plaintext.
- Payment confirmation must come from a trusted verification flow; staff confirmation should be audited.
- Inventory changes and order/payment transitions must run in database transactions.
- Role checks must be enforced by the API, not only hidden in the admin interface.
