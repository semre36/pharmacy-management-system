# EthioCodes Pharmacy ERP — Task 23 Gap-Closure Baseline

**Date:** 2026-10-11  
**Author:** Antigravity Engineering  
**Scope:** Verification baseline across 42 database migrations, 36 backend routers, 70 frontend routes, 64 UI components, 336 server tests, and 93 client tests.

---

## 1. Executive Summary

This document establishes the verified baseline of the EthioCodes Pharmacy ERP prior to targeted gap-closure edits. Every finding is supported by code inspection, migration order audits, schema checks, and test suite execution.

- **Server Test Suite:** 336 tests passing across 25 suites (`npm test` in `server/`).
- **Client Test Suite:** 93 tests passing across 22 suites (`npm test` in `client/`).
- **Client Production Build:** `npm run build` succeeds cleanly with zero bundle errors.
- **Backend Health Check:** `GET /api/v1/health` returns HTTP 200 `{ status: "ok" }`.
- **Database Migrations:** 42 sequential migrations defined in `server/src/database/migrations/`.

---

## 2. Confirmed Behaviors Supported by Code & Tests

### A. Dispensing, Stock, and Payment Lifecycle
1. **Stock Allocation:** `dispensingService.createDispensing` calls `inventoryService.allocateStock()`. Batches are reserved atomically with `status = 'reserved'` in `inventory_stock_movements` and `stock_allocations`.
2. **Clinical Verification:** `dispensingService.verifyDispensing` signs off the dispensing clinically (`verified_by`, `verification_notes`), moving status to `payment_pending`.
3. **Stock Deduction Point:** Stock is finalized and consumed upon full payment settlement via `paymentService.create` calling `inventoryService.finalizeDispensingStockDeduction()` or through credit dispensing (`dispensingService.completeCreditDispensing`).
4. **Rejection & Cancellation:** `dispensingService.rejectDispensing` and `dispensingService.cancelDispensing` release reserved stock back to available status via `inventoryService.releaseStock()`.
5. **Double Consumption Prevention:** `finalizeDispensingStockDeduction` checks for active allocations and marks them consumed atomically. Retried payments on already paid dispensings are rejected by `paymentService`.

### B. Sales, Payments, Credit, Refunds, and Customer Returns
1. **Payment Methods:** Cash, Card, Bank Transfer, Mobile Money, and Credit are validated in `paymentService.js` and `paymentValidator.js`.
2. **Payment Allocation:** Split and partial payments allocate against invoice balances atomically; invoice payment status transitions `unpaid` → `partially_paid` → `paid`.
3. **Refund Caps & Prevention:** `refundService.js` enforces that refund amounts cannot exceed the settled amount, prevents duplicate refunds beyond the remaining balance, and transitions refund status cleanly.
4. **Customer Returns:** Returns require quarantine/restock inspection decisions. Restocked items are accounted for via stock movements. Refunds and returns are separate records linked by `sale_id`.
5. **Schema Verification (`refunds` vs `payment_refunds`):** The actual database table in Migration 021 is `refunds`. Backend repositories query `refunds`. No duplicate table exists.

### C. Stock Transfers and Stock Accounting
1. **Transfer Stages:** `requested` → `approved` → `dispatched` → `partially_received` / `received` / `rejected` / `cancelled`.
2. **In-Transit Accountability:** Stock dispatched is removed from source branch and placed in `in-transit`. Upon receipt at the destination branch, received quantities enter destination stock, and damaged/missing quantities are recorded in `transfer_discrepancies` without silent adjustments.

### D. Centralized Approvals
1. **Approval Engine:** `approvalService.js` governs discount overrides, credit limit overrides, stock adjustments, quarantine actions, and PO approvals.
2. **Enforcement:** Actions requiring approval check for an approved request token or request ID before mutation. Once executed, the approval status is updated to `executed`, preventing replay.

### E. Authorization, Scopes, and Permissions
1. **Role Catalog:** 9 standard roles defined in `role_permissions`:
   - `SYSTEM_ADMINISTRATOR`
   - `MANAGEMENT` (`MGMT`)
   - `BRANCH_MANAGER` (`MGR`)
   - `PHARMACIST` (`PHARM`)
   - `PHARMACY_TECHNICIAN` (`TECH`)
   - `CASHIER` (`CASH`)
   - `STORE_KEEPER` (`STORE`)
   - `PROCUREMENT_OFFICER` (`PROC`)
   - `FINANCE_OFFICER` (`FIN`)
2. **Permission Catalog:** 194 distinct permissions across 22 modules seeded in `seed_002_permissions.sql`.
3. **Tenant & Branch Isolation:** Requests enforce `organization_id` and `branch_id` scoping via `authorizationService.js` and repository-level WHERE clauses.

---

## 3. Confirmed Defects and Inconsistencies

### Defect 1: Zero-Amount Dispensing Lockout
- **Files:** `server/src/services/dispensingService.js`, `server/src/services/paymentService.js`
- **Reproduction:** When a prescription is filled for fully subsidized or 100% discounted items where `total_amount = 0.00`, `verifyDispensing` transitions status to `payment_pending`. Attempting to record a payment via `paymentService.create` with `amount = 0` fails with `PAYMENT_ALREADY_PROCESSED` or validation error.
- **Impact:** The dispensing cannot transition to `completed`, and reserved stock is never converted to consumed.
- **Required Fix:** In `dispensingService.verifyDispensing`, if `Number(dispensing.total_amount) <= 0.000001`, the system must atomically finalize stock deduction, set `status = 'completed'`, and set `payment_status = 'paid'`.

### Defect 2: Hardcoded Context Fallbacks & Missing Branch Switcher
- **Files:** `server/src/services/authService.js` (lines 60–64), `server/src/routes/authRoutes.js`, `client/src/components/navigation/TopNavigation.jsx`
- **Reproduction:** `authService.getEffectiveScope` hardcodes fallback strings:
  `activeOrgName: user.organization_name || 'EthioCodes Central Pharmacy'`,
  `activeBranchName: user.branch_name || 'Piassa Main Branch'`.
  Users with multi-branch or organization-wide scope have no endpoint to select an active branch, forcing them to always display "Piassa Main Branch".
- **Impact:** Misleading context display in UI and inability for roving managers to switch active operational branch safely.
- **Required Fix:**
  1. Remove hardcoded fallback strings.
  2. Implement `setActiveContext` in `authService.js` validating user access via `authorizationService.assertBranchAccess`.
  3. Expose `POST /api/v1/auth/context`.
  4. Provide a branch context switcher in `TopNavigation.jsx`.

### Defect 3: Missing In-Process Scheduled Alert Runner
- **Files:** `server/src/services/notificationService.js`, `server/src/server.js`
- **Reproduction:** `notificationService.scanInventoryAndExpiryAlerts` is fully implemented with deduplication, but only runs when manually triggered via `POST /api/v1/notifications/scan-alerts`.
- **Impact:** If an administrator does not manually trigger the endpoint, low stock and expiry notifications are never generated automatically.
- **Required Fix:**
  1. Create `server/src/services/scheduledAlertRunner.js` with non-overlapping execution mutex (`isRunning`), safe interval configuration, winston logging, and manual test hook.
  2. Integrate into `server/src/server.js` on startup and graceful teardown on shutdown.

### Defect 4: Spurious Wildcard `*` References in Permission Checks
- **Files:** `server/src/services/approvalService.js`, `server/src/services/receivableService.js`, `server/src/services/saleService.js`, `client/src/components/navigation/Sidebar.jsx`
- **Reproduction:** Several services and frontend navigation items check `permissions.includes('*')`. In the database, `SYSTEM_ADMINISTRATOR` does not have a wildcard `'*'`; rather, it has all 194 explicit permissions assigned in `role_permissions`.
- **Impact:** Misleading code constructs suggesting wildcard permission expansion exists when the backend strictly evaluates explicit permission codes.
- **Required Fix:** Align permission checks with canonical role checks (`SYSTEM_ADMINISTRATOR`) and explicit permission codes.

---

## 4. Contradictions Between Documentation and Implementation

1. **Stock Deduction Point:**
   - *Documentation Contradiction:* Early task documentation stated stock is deducted at clinical verification, while subsequent financial workflows stated stock is deducted at payment completion.
   - *Verified Implementation:* Code audit confirms two-phase inventory: stock is **reserved** at creation/verification, and **consumed** upon payment completion (or credit dispensing completion). Cancellation releases reservations. This aligns with financial auditability and avoids deducting inventory for unpaid abandoned prescriptions.

2. **Refund Table Naming:**
   - *Documentation Contradiction:* Some architecture notes refer to `payment_refunds`.
   - *Verified Implementation:* Migration 021 creates table `refunds`. Repositories and models query `refunds`. No duplicate table is needed or present.

3. **Valuation Basis in Inventory Reports:**
   - *Documentation Contradiction:* Some reports describe stock valuation as FIFO or weighted average.
   - *Verified Implementation:* `reportRepository.js` computes stock valuation based on the latest purchase order unit cost (`COALESCE(poi.unit_price, p.unit_price)`). This is an estimated replacement cost, not audited FIFO. Reports must be transparently labelled.

---

## 5. Important Behaviors Not Adequately Tested

1. **Zero-dollar prescription verification and completion flow.**
2. **Branch context switching endpoint security:** verifying that a branch-scoped user cannot switch to an unauthorized sister branch, while an organization-scoped user can switch among valid organization branches.
3. **Scheduled alert runner concurrency:** verifying non-overlapping executions when a scan takes longer than the interval.

---

## 6. Environmental Limitations

- Running in Windows development environment with MySQL test database on `127.0.0.1:3306`.
- Production external SMS and payment gateway webhooks (Telebirr/CBE Birr live endpoints) are mocked/simulated in test suites.

---

## 7. Next Actions

1. Implement targeted fix for Defect 1 (Zero-amount dispensing auto-completion).
2. Implement targeted fix for Defect 2 (Branch context switching endpoint and UI selector, remove hardcoded string fallbacks).
3. Implement targeted fix for Defect 3 (Scheduled alert runner).
4. Implement targeted fix for Defect 4 (Wildcard `*` cleanup).
5. Add unit and integration tests covering the changes.
6. Verify migrations and seeds against test database.
7. Execute full regression suite and generate final gap-closure report.
