# EthioCodes Pharmacy ERP

Comprehensive, multi-tenant, multi-branch Pharmacy Management and Enterprise Resource Planning (ERP) System built for healthcare institutions, retail pharmacies, and pharmaceutical distribution networks.

---

## 1. System Overview & Architecture

The system is built on a decoupled, production-grade architecture:

```
React Frontend (Vite + Tailwind CSS + React Router 6)
       │ HTTP / JSON REST API with HTTP-only Cookies
       ▼
Node.js Express Server (ES Modules)
       │ Route → Controller → Service → Repository
       ▼
MySQL 8.0+ Database (42 Migrations, InnoDB with FK constraints & transaction boundaries)
```

- **Frontend (`client/`):** 70 protected routes, 64 modern components, role/permission-aware UI with `<Can>` gates, live search, notifications, active branch switcher, and responsive data exchange.
- **Backend (`server/`):** 36 modular REST routers mounted under `/api/v1/`, layered repository pattern, scoped RBAC (194 permissions across 9 canonical roles), audit logging, and transactional consistency.
- **Database (`server/src/database/`):** 42 sequential SQL migrations with idempotency tracking via `schema_migrations`.

---

## 2. Core Functional Modules (Implemented through Task 23)

1. **System Governance & Organization Hierarchy:** Multi-tenant organization isolation (`organizations`), branch scoping (`branches`), physical warehouses (`warehouses`), and temperature-controlled storage locations (`storage_locations`).
2. **Access Control & RBAC:** Explicit permission catalog with 194 permissions, 9 canonical system roles (`SYSTEM_ADMINISTRATOR`, `BRANCH_MANAGER`, `PHARMACIST`, `PHARMACY_TECHNICIAN`, `CASHIER`, `STOREKEEPER`, `PROCUREMENT_OFFICER`, `FINANCE_USER`, `MANAGEMENT_REPORTING`), and dynamic branch context switching.
3. **Product & Master Data:** Comprehensive drug master catalog with active ingredients, dosage forms, administration routes, prescription classifications, unit conversions, and brand relationships.
4. **Authoritative Two-Phase Inventory:** Physical stock tracked per batch, expiry date, warehouse, and storage location. Append-only ledger in `stock_movements`. Two-phase reservation and consumption prevents double-selling.
5. **Procurement & Goods Receiving:** Purchase order lifecycle (`draft` → `pending_approval` → `approved` → `partially_received` → `fully_received`), supplier management, landed cost computation, batch creation, and import shipment tracking with foreign currency reconciliation.
6. **Clinical Management & E-Prescriptions:** Patient registry with drug allergies and chronic condition tracking, prescriber directory, clinical validation, drug interaction / contraindication checks, and refill management.
7. **Dispensing Workflow:** Two-phase dispensing with FEFO batch allocation, clinical pharmacist sign-off, automatic zero-dollar subsidization finalization, and post-payment inventory consumption.
8. **Point of Sale (POS) & Retail Sales:** Multi-line prescription and OTC sales, barcode lookup, payment method splitting (Cash, Card, Mobile Money, Bank Transfer, Credit), receipt printing, and daily cashier shift reconciliation.
9. **Accounts Receivable & Credit Limits:** Authoritative credit sale management with real-time balance tracking, credit limit enforcement, split payment allocations, and customer statements.
10. **Returns & Reverse Logistics:** Customer returns with disposition inspection (restock vs. quarantine) and refund issuance; supplier returns with debit note tracking and inventory ledger deductions.
11. **Stock Transfers & Discrepancies:** Inter-branch transfers with in-transit inventory tracking, partial receipt, damaged/missing quantity recording, and discrepancy investigations.
12. **Physical Stock Counts & Adjustments:** Cycle counts, variance reconciliation, blind counting support, and managerial approval before balance adjustments.
13. **Expiry, Quarantine & Recalls:** Automated 30/60/90-day expiry tracking, physical quarantine segregation, quarantine release/disposal approval workflows, and manufacturer batch recall tracking.
14. **Centralized Approval Engine:** Policy-driven approvals for discount overrides (>15%), credit limit overrides, stock count adjustments, quarantine disposals, and high-value purchase orders with separation of duties enforcement.
15. **Notifications & Scheduled Alert Runner:** Deduplicated notification engine with in-process background scanner (`scheduledAlertRunner.js`) for proactive low-stock and near-expiry alerting.
16. **Global Search & Data Exchange:** Permissions-scoped global search across all modules, validation-strict CSV/JSON imports with ledger protection, and formula-injection-safe CSV exports.
17. **Audit Trail & Financial Reporting:** Tamper-evident audit logging (`audit_logs`), executive KPI dashboards, inventory valuation reports, sales analysis, and cashier collection summaries.

---

## 3. Getting Started & Installation

### Prerequisites
- Node.js 20.x or higher
- npm 10.x or higher
- MySQL 8.0 or MariaDB 10.5+ running on `127.0.0.1:3306`

### Environment Configuration
Copy the template files:
```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

Ensure `server/.env` contains your MySQL credentials and JWT configuration:
```env
NODE_ENV=development
PORT=5000
CLIENT_URL=http://localhost:5173
DATABASE_HOST=127.0.0.1
DATABASE_PORT=3306
DATABASE_NAME=pharmacy_erp
DATABASE_USER=root
DATABASE_PASSWORD=
JWT_SECRET=your-secure-jwt-secret-key-at-least-32-chars
JWT_EXPIRES_IN=8h
AUTH_COOKIE_NAME=pharmacy_auth_token
AUTH_COOKIE_SAME_SITE=lax
AUTH_COOKIE_SECURE=false
ENABLE_SCHEDULED_ALERTS=true
ALERT_SCAN_INTERVAL_MS=3600000
```

### Install Dependencies
```bash
# In the root repository:
npm install --prefix server
npm install --prefix client
```

### Database Migration & Seed
Run all 42 sequential migrations and seed standard demo data:
```bash
# Apply all 42 migrations:
npm --prefix server run migrate

# Seed administrative bootstrap user:
npm --prefix server run seed

# (Optional) Seed comprehensive multi-branch demo dataset:
npm --prefix server run seed:demo
```

Default local bootstrap credentials:
- **Email:** `admin@pharmacy.local`
- **Password:** `Admin@12345`

---

## 4. Running the Application

### Development Mode
Start both backend and frontend concurrently:
```bash
# Terminal 1 (Server - port 5000):
npm --prefix server run dev

# Terminal 2 (Client - port 5173):
npm --prefix client run dev
```

Visit `http://localhost:5173` in your browser. The Vite development server proxies API requests to `http://localhost:5000/api/v1/`.

### Health Check
Verify backend operational status:
```bash
curl http://localhost:5000/api/v1/health
```
Response:
```json
{
  "success": true,
  "data": {
    "status": "ok",
    "service": "pharmacy-erp-server",
    "uptimeSeconds": 42,
    "timestamp": "2026-10-11T08:00:00.000Z"
  }
}
```

---

## 5. Verification & Test Execution

The codebase contains independently reproducible test suites across client and server:

### Server Test Suite (340 tests across 26 suites)
```bash
npm --prefix server test
```
*Executes against the dedicated isolated test database `pharmacy_erp_test` without touching development data.*

### Client Test Suite (93 tests across 22 suites)
```bash
npm --prefix client test -- --run
```

### Production Build
```bash
npm --prefix client run build
```

---

## 6. Key Architecture Decisions & Operational Guidelines

- **Branch Context Switching:** Multi-branch and organization-scoped users can switch operational branch context safely via `POST /api/v1/auth/context` or the dropdown in the top navigation bar. Context switching is validated server-side and never elevates a user's fundamental permissions.
- **Inventory Stock Valuation:** Inventory valuation in `reportRepository.js` utilizes latest purchase order unit cost (`COALESCE(poi.unit_price, p.selling_price)`). This represents an estimated replacement valuation rather than audited FIFO/AVCO layers.
- **Refunds Database Naming:** The database table created in Migration 021 is `refunds` (not `payment_refunds`). All backend models and repositories consistently query `refunds`.
- **RBAC Grants:** The backend strictly checks explicit permission strings. The `SYSTEM_ADMINISTRATOR` role is seeded with all 194 explicit permissions; pseudo-wildcard `'*'` strings are avoided.