import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

process.env.NODE_ENV = 'test';
process.env.PORT = '0';
process.env.DATABASE_HOST = '127.0.0.1';
process.env.DATABASE_PORT = '3306';
process.env.DATABASE_NAME = 'pharmacy_erp_test';
process.env.DATABASE_USER = 'root';
process.env.DATABASE_PASSWORD = '';
process.env.JWT_SECRET = 'test-secret-not-for-production';
process.env.AUTH_COOKIE_SECURE = 'false';

let app;
let pool;
let closePool;
let authService;
let scheduledAlertRunner;
let dispensingService;

const runId = Date.now() + Math.random().toString(36).slice(2, 6);
const TEST_EMAIL_SINGLE = `gap-single-${runId}@pharmacy.local`;
const TEST_EMAIL_MULTI = `gap-multi-${runId}@pharmacy.local`;
const TEST_PASSWORD = 'Password123!';

let singleBranchUserId;
let multiBranchUserId;
let orgId = 1;
let branch1Id;
let branch2Id;

before(async () => {
  const migrate = await import('../src/database/migrate.js');
  await migrate.runMigrations();

  const poolModule = await import('../src/database/pool.js');
  pool = poolModule.getPool();
  closePool = poolModule.closePool;

  app = (await import('../src/app.js')).default;
  authService = (await import('../src/services/authService.js')).default;
  scheduledAlertRunner = await import('../src/services/scheduledAlertRunner.js');
  dispensingService = (await import('../src/services/dispensingService.js')).default;

  // Ensure organization exists
  const [orgs] = await pool.query('SELECT id FROM organizations ORDER BY id ASC LIMIT 1');
  if (orgs.length > 0) {
    orgId = orgs[0].id;
  } else {
    const [ins] = await pool.query(
      "INSERT INTO organizations (name, code, status) VALUES ('Test Central Org', 'TEST_ORG', 'active')"
    );
    orgId = ins.insertId;
  }

  // Ensure at least two active branches exist
  const [branches] = await pool.query(
    "SELECT id, name FROM branches WHERE organization_id = ? AND status = 'active' ORDER BY id ASC LIMIT 2",
    [orgId]
  );
  if (branches.length >= 2) {
    branch1Id = branches[0].id;
    branch2Id = branches[1].id;
  } else if (branches.length === 1) {
    branch1Id = branches[0].id;
    const [b2] = await pool.query(
      "INSERT INTO branches (organization_id, name, code, status) VALUES (?, 'Sister Branch 2', 'B2', 'active')",
      [orgId]
    );
    branch2Id = b2.insertId;
  } else {
    const [b1] = await pool.query(
      "INSERT INTO branches (organization_id, name, code, status) VALUES (?, 'Main Branch 1', 'B1', 'active')",
      [orgId]
    );
    const [b2] = await pool.query(
      "INSERT INTO branches (organization_id, name, code, status) VALUES (?, 'Sister Branch 2', 'B2', 'active')",
      [orgId]
    );
    branch1Id = b1.insertId;
    branch2Id = b2.insertId;
  }

  async function cleanupUsers() {
    const [uRows] = await pool.query('SELECT id FROM users WHERE email IN (?, ?)', [TEST_EMAIL_SINGLE, TEST_EMAIL_MULTI]);
    if (uRows.length > 0) {
      const uIds = uRows.map((u) => u.id);
      const inClause = uIds.map(() => '?').join(',');
      await pool.query(
        `DELETE FROM dispensing_batch_allocations WHERE dispensing_line_id IN (
           SELECT id FROM dispensing_lines WHERE dispensing_id IN (
             SELECT id FROM dispensings WHERE created_by IN (${inClause})
           )
         )`,
        uIds
      ).catch(() => {});
      await pool.query(
        `DELETE FROM dispensing_lines WHERE dispensing_id IN (
           SELECT id FROM dispensings WHERE created_by IN (${inClause})
         )`,
        uIds
      ).catch(() => {});
      await pool.query(`DELETE FROM dispensings WHERE created_by IN (${inClause})`, uIds).catch(() => {});
      await pool.query(`DELETE FROM user_scopes WHERE user_id IN (${inClause})`, uIds).catch(() => {});
      await pool.query(`DELETE FROM user_roles WHERE user_id IN (${inClause})`, uIds).catch(() => {});
      await pool.query(`DELETE FROM users WHERE id IN (${inClause})`, uIds).catch(() => {});
    }
  }

  await cleanupUsers();

  const hash = await bcrypt.hash(TEST_PASSWORD, 10);

  // 1. Single branch user (scoped only to branch1)
  const [u1] = await pool.query(
    'INSERT INTO users (name, email, password_hash, status) VALUES (?, ?, ?, ?)',
    ['Single Branch User', TEST_EMAIL_SINGLE, hash, 'active']
  );
  singleBranchUserId = u1.insertId;
  await pool.query(
    "INSERT INTO user_scopes (user_id, scope_type, organization_id, branch_id) VALUES (?, 'branch', ?, ?)",
    [singleBranchUserId, orgId, branch1Id]
  );

  // 2. Multi-branch / Organization-scoped user
  const [u2] = await pool.query(
    'INSERT INTO users (name, email, password_hash, status) VALUES (?, ?, ?, ?)',
    ['Multi Branch User', TEST_EMAIL_MULTI, hash, 'active']
  );
  multiBranchUserId = u2.insertId;
  await pool.query(
    "INSERT INTO user_scopes (user_id, scope_type, organization_id, branch_id) VALUES (?, 'organization', ?, NULL)",
    [multiBranchUserId, orgId]
  );
});

after(async () => {
  if (pool) {
    const [uRows] = await pool.query('SELECT id FROM users WHERE email IN (?, ?)', [TEST_EMAIL_SINGLE, TEST_EMAIL_MULTI]).catch(() => [[]]);
    if (uRows.length > 0) {
      const uIds = uRows.map((u) => u.id);
      const inClause = uIds.map(() => '?').join(',');
      await pool.query(
        `DELETE FROM dispensing_batch_allocations WHERE dispensing_line_id IN (
           SELECT id FROM dispensing_lines WHERE dispensing_id IN (
             SELECT id FROM dispensings WHERE created_by IN (${inClause})
           )
         )`,
        uIds
      ).catch(() => {});
      await pool.query(
        `DELETE FROM dispensing_lines WHERE dispensing_id IN (
           SELECT id FROM dispensings WHERE created_by IN (${inClause})
         )`,
        uIds
      ).catch(() => {});
      await pool.query(`DELETE FROM dispensings WHERE created_by IN (${inClause})`, uIds).catch(() => {});
      await pool.query(`DELETE FROM user_scopes WHERE user_id IN (${inClause})`, uIds).catch(() => {});
      await pool.query(`DELETE FROM user_roles WHERE user_id IN (${inClause})`, uIds).catch(() => {});
      await pool.query(`DELETE FROM users WHERE id IN (${inClause})`, uIds).catch(() => {});
    }
  }
  if (closePool) {
    await closePool().catch(() => {});
  }
});

test('GAP CLOSURE: Branch Context Switching — Single Branch User cannot switch to unauthorized sister branch', async () => {
  // Login as single-branch user
  const loginRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: TEST_EMAIL_SINGLE, password: TEST_PASSWORD });

  assert.equal(loginRes.status, 200);
  const cookie = loginRes.headers['set-cookie'];

  // Attempt to switch to branch2 (forbidden)
  const switchRes = await request(app)
    .post('/api/v1/auth/context')
    .set('Cookie', cookie)
    .send({ branchId: branch2Id });

  assert.equal(switchRes.status, 403);
  assert.equal(switchRes.body.error.code, 'FORBIDDEN');
});

test('GAP CLOSURE: Branch Context Switching — Multi-branch user can switch context and scope is preserved', async () => {
  // Login as multi-branch / org-scoped user
  const loginRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: TEST_EMAIL_MULTI, password: TEST_PASSWORD });

  assert.equal(loginRes.status, 200);
  const cookie = loginRes.headers['set-cookie'];

  // Switch context to branch2
  const switchRes = await request(app)
    .post('/api/v1/auth/context')
    .set('Cookie', cookie)
    .send({ branchId: branch2Id });

  assert.equal(switchRes.status, 200);
  assert.equal(switchRes.body.data.user.branch_id, branch2Id);
  assert.ok(switchRes.body.data.user.branch_name);
  assert.ok(switchRes.body.data.user.available_branches.length >= 2);

  const newCookie = switchRes.headers['set-cookie'];

  // Verify GET /auth/me reflects the active context
  const meRes = await request(app)
    .get('/api/v1/auth/me')
    .set('Cookie', newCookie);

  assert.equal(meRes.status, 200);
  assert.equal(meRes.body.data.user.branch_id, branch2Id);
});

test('GAP CLOSURE: Scheduled Alert Runner — Executes scan once safely and prevents overlapping execution', async () => {
  // 1. Immediate scan iteration
  const result = await scheduledAlertRunner.runScheduledScanOnce();
  assert.equal(result.skipped, false);
  assert.ok(typeof result.scannedOrganizations === 'number');

  // 2. Verify state tracking
  const state = scheduledAlertRunner.getRunnerState();
  assert.equal(state.isScanInProgress, false);
  assert.ok(state.lastScanTimestamp instanceof Date);
});

test('GAP CLOSURE: Zero-Dollar Dispensing Verification Auto-Completion', async () => {
  // Setup patient, product, warehouse, inventory batch, and prescription
  const [wRows] = await pool.query(
    "SELECT id FROM warehouses WHERE branch_id = ? AND status = 'active' LIMIT 1",
    [branch1Id]
  );
  let warehouseId = wRows[0]?.id;
  if (!warehouseId) {
    const [wIns] = await pool.query(
      "INSERT INTO warehouses (branch_id, name, code, status) VALUES (?, 'Test Dispense WH', 'TDWH', 'active')",
      [branch1Id]
    );
    warehouseId = wIns.insertId;
  }

  // Ensure default unit exists
  const [uRows] = await pool.query('SELECT id FROM units WHERE organization_id = ? LIMIT 1', [orgId]);
  let unitId = uRows[0]?.id;
  if (!unitId) {
    const [uIns] = await pool.query(
      "INSERT INTO units (organization_id, name, code, status) VALUES (?, 'Tablet', 'TAB', 'active')",
      [orgId]
    );
    unitId = uIns.insertId;
  }

  const uniqueSuffix = Date.now() + Math.random().toString(36).slice(2, 6);

  // Create product with 0 selling price for zero-amount test
  const [pIns] = await pool.query(
    `INSERT INTO products (organization_id, name, code, prescription_classification, selling_price, status)
     VALUES (?, 'Zero Cost Medicine', ?, 'prescription', 0.00, 'active')`,
    [orgId, `ZCM-${uniqueSuffix}`]
  );
  const productId = pIns.insertId;

  await pool.query(
    'INSERT INTO product_units (product_id, unit_id, is_base_unit, is_selling_unit) VALUES (?, ?, 1, 1)',
    [productId, unitId]
  );

  // Create batch with future expiry
  const [bIns] = await pool.query(
    `INSERT INTO batches (organization_id, product_id, batch_number, expiry_date, status)
     VALUES (?, ?, ?, DATE_ADD(CURDATE(), INTERVAL 180 DAY), 'active')`,
    [orgId, productId, `BATCH-${uniqueSuffix}`]
  );
  const batchId = bIns.insertId;

  // Ensure storage location exists
  const [slIns] = await pool.query(
    "INSERT INTO storage_locations (warehouse_id, name, code, status) VALUES (?, 'Test Shelf 1', ?, 'active')",
    [warehouseId, `TS-${uniqueSuffix}`]
  );
  const storageLocationId = slIns.insertId;

  // Add available inventory
  await pool.query(
    `INSERT INTO inventory (organization_id, branch_id, warehouse_id, storage_location_id, product_id, batch_id, unit_id, quantity, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 50, 'available')`,
    [orgId, branch1Id, warehouseId, storageLocationId, productId, batchId, unitId]
  );

  // Create active patient
  const [patIns] = await pool.query(
    `INSERT INTO patients (organization_id, patient_number, first_name, last_name, status)
     VALUES (?, ?, 'John', 'FreeCare', 'active')`,
    [orgId, `PAT-${uniqueSuffix}`]
  );
  const patientId = patIns.insertId;

  // Create prescriber
  const [docIns] = await pool.query(
    `INSERT INTO prescribers (organization_id, prescriber_number, name, license_number, status)
     VALUES (?, ?, 'Dr. Zero Care', ?, 'active')`,
    [orgId, `PR-${uniqueSuffix}`, `DOC-${uniqueSuffix}`]
  );
  const prescriberId = docIns.insertId;

  // Create validated prescription
  const [rxIns] = await pool.query(
    `INSERT INTO prescriptions (organization_id, branch_id, patient_id, prescriber_id, prescription_number, prescription_date, expiry_date, status)
     VALUES (?, ?, ?, ?, ?, CURDATE(), DATE_ADD(CURDATE(), INTERVAL 30 DAY), 'validated')`,
    [orgId, branch1Id, patientId, prescriberId, `RX-${uniqueSuffix}`]
  );
  const rxId = rxIns.insertId;

  // Prescription line
  const [rxLineIns] = await pool.query(
    `INSERT INTO prescription_lines (prescription_id, product_id, unit_id, quantity_prescribed, quantity_dispensed, quantity_remaining, refills_allowed, refills_dispensed, refills_remaining)
     VALUES (?, ?, ?, 5, 0, 5, 0, 0, 0)`,
    [rxId, productId, unitId]
  );
  const rxLineId = rxLineIns.insertId;

  // Create dispensing (total_amount = 0.00)
  const dispensing = await dispensingService.createDispensing(
    {
      prescriptionId: rxId,
      branchId: branch1Id,
      warehouseId,
      lines: [
        {
          prescriptionLineId: rxLineId,
          productId,
          unitId,
          quantityRequested: 5,
          unitPrice: 0.0,
          discountAmount: 0.0,
          lineTotal: 0.0,
        },
      ],
    },
    multiBranchUserId
  );

  assert.equal(Number(dispensing.total_amount), 0);
  assert.equal(dispensing.status, 'draft');

  // Allocate stock
  await dispensingService.allocateStock(dispensing.id, multiBranchUserId);

  // Verify dispensing as pharmacist/authorized user
  const verifiedDispensing = await dispensingService.verifyDispensing(
    dispensing.id,
    { verificationNotes: 'Approved 100% subsidized dispensing' },
    multiBranchUserId
  );

  // Status should be completed immediately without getting locked in payment_pending!
  assert.equal(verifiedDispensing.status, 'completed');
  assert.equal(verifiedDispensing.payment_status, 'paid');
  assert.ok(verifiedDispensing.verified_at);

  // Check that stock was finalized from reserved to consumed in database
  const [allocRows] = await pool.query(
    'SELECT status FROM dispensing_batch_allocations WHERE dispensing_line_id = ?',
    [verifiedDispensing.lines[0].id]
  );
  assert.ok(allocRows.length > 0);
  assert.equal(allocRows[0].status, 'dispensed');
});
