import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import bcrypt from 'bcryptjs';

process.env.NODE_ENV = 'test';
process.env.PORT = '0';
process.env.DATABASE_HOST = '127.0.0.1';
process.env.DATABASE_PORT = '3306';
process.env.DATABASE_NAME = 'pharmacy_erp_test';
process.env.DATABASE_USER = 'root';
process.env.DATABASE_PASSWORD = '';
process.env.JWT_SECRET = 'test-secret-not-for-production';
process.env.AUTH_COOKIE_SECURE = 'false';

const PASSWORD = 'Passw0rd!x';

let app;
let pool;
let closePool;

let orgId, branchId, warehouseId, locationId;
let supplierId, productId, unitId;
let agentAdmin;

async function insertUser(name, email) {
  const [r] = await pool.query(
    'INSERT INTO users (name, email, password_hash, status) VALUES (?, ?, ?, ?)',
    [name, email, await bcrypt.hash(PASSWORD, 10), 'active'],
  );
  return r.insertId;
}

async function roleWithPermissions(codes) {
  const code = 'R_' + Math.random().toString(36).slice(2, 10);
  const [r] = await pool.query("INSERT INTO roles (name, code, status) VALUES (?, ?, 'active')", [code, code]);
  for (const c of codes) {
    // eslint-disable-next-line no-await-in-loop
    await pool.query('INSERT INTO role_permissions (role_id, permission_id) SELECT ?, id FROM permissions WHERE code = ?', [r.insertId, c]);
  }
  return r.insertId;
}

async function loginAgent(email) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').send({ email, password: PASSWORD });
  assert.equal(res.status, 200);
  return agent;
}

before(async () => {
  const appModule = await import('../src/app.js');
  app = appModule.default;
  const poolModule = await import('../src/database/pool.js');
  pool = poolModule.getPool();
  closePool = poolModule.closePool;

  const orgCode = 'IORG_' + Math.random().toString(36).slice(2, 6);
  const [o1] = await pool.query('INSERT INTO organizations (name, code, status) VALUES (?, ?, ?)', ['ImportOrg', orgCode, 'active']);
  orgId = o1.insertId;
  const brCode = 'IBR_' + Math.random().toString(36).slice(2, 6);
  const [b1] = await pool.query('INSERT INTO branches (organization_id, name, code, status) VALUES (?, ?, ?, ?)', [orgId, 'ImportBranch', brCode, 'active']);
  branchId = b1.insertId;
  const rnd = Math.random().toString(36).slice(2, 6);
  const [w1] = await pool.query('INSERT INTO warehouses (branch_id, name, code, status) VALUES (?, ?, ?, ?)', [branchId, 'ImportWh', 'IWH_' + rnd, 'active']);
  warehouseId = w1.insertId;
  const [l1] = await pool.query('INSERT INTO storage_locations (warehouse_id, name, code, status) VALUES (?, ?, ?, ?)', [warehouseId, 'Bay A', 'BAY_' + rnd, 'active']);
  locationId = l1.insertId;

  const [s1] = await pool.query(
    "INSERT INTO suppliers (organization_id, name, code, status, payment_terms, lead_time_days, preferred_currency) VALUES (?, 'Global Pharma', ?, 'active', 'Net 30 Days', 14, 'USD')",
    [orgId, 'GPH_' + rnd],
  );
  supplierId = s1.insertId;

  const [u] = await pool.query("INSERT INTO units (organization_id, name, code, status) VALUES (?, 'Box', ?, 'active')", [orgId, 'BOX_' + rnd]);
  unitId = u.insertId;
  const [p] = await pool.query("INSERT INTO products (organization_id, code, name, prescription_classification, status) VALUES (?, ?, 'Imported Amox', 'prescription', 'active')", [orgId, 'IAMOX_' + rnd]);
  productId = p.insertId;
  await pool.query('INSERT INTO product_units (product_id, unit_id, is_purchase_unit) VALUES (?, ?, 1)', [productId, unitId]);

  const email = `shipment.admin.${rnd}@test.com`;
  const adminUid = await insertUser('Shipment Admin', email);
  const roleAdminId = await roleWithPermissions([
    'purchase_order.view',
    'purchase_order.create',
    'purchase_order.update',
    'purchase_order.submit',
    'purchase_order.approve',
    'purchase_order.cancel',
    'goods_receipt.view',
    'goods_receipt.create',
    'goods_receipt.update',
    'goods_receipt.complete',
    'goods_receipt.cancel',
    'import_shipment.view',
    'import_shipment.manage',
    'supplier.view',
    'supplier.create',
    'supplier.update',
    'audit.view',
  ]);

  await pool.query('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', [adminUid, roleAdminId]);
  await pool.query("INSERT INTO user_scopes (user_id, scope_type, organization_id) VALUES (?, 'organization', ?)", [adminUid, orgId]);

  agentAdmin = await loginAgent(email);
});

after(async () => {
  await closePool();
});

test('PO Summary Endpoint returns ordered, received, pending and line item metrics', async () => {
  const poRes = await agentAdmin
    .post('/api/v1/purchase-orders')
    .send({
      organizationId: orgId,
      branchId,
      supplierId,
      orderDate: '2026-10-10',
      currency: 'ETB',
      lines: [
        { productId, unitId, quantity: 100, unitPrice: 25.5 },
      ],
    });
  assert.equal(poRes.status, 201);
  const poId = poRes.body.data.purchaseOrder.id;

  const sumRes = await agentAdmin.get(`/api/v1/purchase-orders/${poId}/summary`);
  assert.equal(sumRes.status, 200);
  assert.ok(sumRes.body.data.summary);
  assert.equal(sumRes.body.data.summary.totalOrderedQuantity, 100);
  assert.equal(sumRes.body.data.summary.totalReceivedQuantity, 0);
  assert.equal(sumRes.body.data.summary.totalPendingQuantity, 100);
  assert.equal(sumRes.body.data.summary.completionPercentage, 0);
  assert.equal(sumRes.body.data.lines.length, 1);
  assert.equal(sumRes.body.data.lines[0].pendingQuantity, 100);
});

test('Audit Log records Purchase Order lifecycle events', async () => {
  const poRes = await agentAdmin
    .post('/api/v1/purchase-orders')
    .send({
      organizationId: orgId,
      branchId,
      supplierId,
      orderDate: '2026-10-10',
      lines: [{ productId, unitId, quantity: 50, unitPrice: 10 }],
    });
  assert.equal(poRes.status, 201);
  const poId = poRes.body.data.purchaseOrder.id;

  // Submit and approve
  await agentAdmin.post(`/api/v1/purchase-orders/${poId}/submit`);
  await agentAdmin.post(`/api/v1/purchase-orders/${poId}/approve`);

  // Verify audit logs exist
  const [logs] = await pool.query(
    "SELECT action, resource_type, resource_id FROM audit_logs WHERE resource_type = 'purchase_order' AND resource_id = ? ORDER BY id ASC",
    [poId],
  );

  const actions = logs.map((l) => l.action);
  assert.ok(actions.includes('purchase_order.created'), 'Audit log includes purchase_order.created');
  assert.ok(actions.includes('purchase_order.pending_approval'), 'Audit log includes purchase_order.pending_approval');
  assert.ok(actions.includes('purchase_order.approved'), 'Audit log includes purchase_order.approved');
});

test('Supplier extended trade fields: payment terms, lead time, preferred currency', async () => {
  const supRes = await agentAdmin
    .post('/api/v1/suppliers')
    .send({
      organizationId: orgId,
      name: 'Bayer Overseas',
      code: 'BAYER-' + Math.random().toString(36).slice(2, 6),
      paymentTerms: 'Letter of Credit 60 Days',
      leadTimeDays: 21,
      preferredCurrency: 'EUR',
    });
  assert.equal(supRes.status, 201);
  assert.equal(supRes.body.data.supplier.payment_terms, 'Letter of Credit 60 Days');
  assert.equal(supRes.body.data.supplier.lead_time_days, 21);
  assert.equal(supRes.body.data.supplier.preferred_currency, 'EUR');
});

test('Import Shipments: create, list, inspect, and update customs clearance', async () => {
  // Create an approved PO first
  const poRes = await agentAdmin
    .post('/api/v1/purchase-orders')
    .send({
      organizationId: orgId,
      branchId,
      supplierId,
      orderDate: '2026-10-10',
      lines: [{ productId, unitId, quantity: 200, unitPrice: 30 }],
    });
  const poId = poRes.body.data.purchaseOrder.id;
  await agentAdmin.post(`/api/v1/purchase-orders/${poId}/submit`);
  await agentAdmin.post(`/api/v1/purchase-orders/${poId}/approve`);

  // Create an import shipment
  const shipRes = await agentAdmin
    .post('/api/v1/import-shipments')
    .send({
      purchaseOrderId: poId,
      carrier: 'Ethiopian Airlines Cargo',
      trackingNumber: 'ET-CARGO-987654321',
      portOfEntry: 'Bole International Airport (Addis Ababa)',
      customsStatus: 'under_review',
      status: 'in_transit',
      eta: '2026-10-25',
      customsDeclarationNumber: 'DEC-2026-ETH-9912',
      notes: 'Direct importation of temperature-sensitive amoxicillin batches',
    });

  assert.equal(shipRes.status, 201);
  const shipment = shipRes.body.data.shipment;
  assert.ok(shipment.shipment_number.startsWith('SHP-'));
  assert.equal(shipment.carrier, 'Ethiopian Airlines Cargo');
  assert.equal(shipment.customs_status, 'under_review');
  assert.equal(shipment.port_of_entry, 'Bole International Airport (Addis Ababa)');

  // List shipments
  const listRes = await agentAdmin.get('/api/v1/import-shipments');
  assert.equal(listRes.status, 200);
  assert.ok(listRes.body.data.items.length >= 1);

  // Update shipment status to cleared
  const patchRes = await agentAdmin
    .patch(`/api/v1/import-shipments/${shipment.id}`)
    .send({
      status: 'arrived_at_port',
      customsStatus: 'cleared',
      actualArrivalDate: '2026-10-24',
    });

  assert.equal(patchRes.status, 200);
  assert.equal(patchRes.body.data.shipment.status, 'arrived_at_port');
  assert.equal(patchRes.body.data.shipment.customs_status, 'cleared');

  // Verify audit log for import shipment
  const [logs] = await pool.query(
    "SELECT action FROM audit_logs WHERE resource_type = 'import_shipment' AND resource_id = ?",
    [shipment.id],
  );
  assert.ok(logs.some((l) => l.action === 'import_shipment.created'));
  assert.ok(logs.some((l) => l.action === 'import_shipment.updated'));
});
