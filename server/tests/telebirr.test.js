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
process.env.TELEBIRR_MERCHANT_APP_ID = '1704737964108801';
process.env.TELEBIRR_FABRIC_APP_ID = 'c4182ef8-9249-458a-985e-06d191f4d505';
process.env.TELEBIRR_SHORT_CODE = '724131';
process.env.TELEBIRR_APP_SECRET = 'fad0f06383c6297f545876694b974599';
process.env.TELEBIRR_PRIVATE_KEY = 'MIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQC/ZcoOng1sJZ4CegopQVCw3HYqqVRLEudgT+dDpS8fRVy7zBgqZunju2VRCQuHeWs7yWgc9QGd4/8kRSLY+jlvKNeZ60yWcqEY+eKyQMmcjOz2Sn41fcVNgF+HV3DGiV4b23B6BCMjnpEFIb9d99/TsjsFSc7gCPgfl2yWDxE/Y1B2tVE6op2qd63YsMVFQGdre/CQYvFJENpQaBLMq4hHyBDgluUXlF0uA1X7UM0ZjbFC6ZIB/Hn1+pl5Ua8dKYrkVaecolmJT/s7c/+/1JeN+ja8luBoONsoODt2mTeVJHLF9Y3oh5rI+IY8HukIZJ1U6O7/JcjH3aRJTZagXUS9AgMBAAECggEBALBIBx8JcWFfEDZFwuAWeUQ7+VX3mVx/770kOuNx24HYt718D/HV0avfKETHqOfA7AQnz42EF1Yd7Rux1ZO0e3unSVRJhMO4linT1XjJ9ScMISAColWQHk3wY4va/FLPqG7N4L1w3BBtdjIc0A2zRGLNcFDBlxl/CVDHfcqD3CXdLukm/friX6TvnrbTyfAFicYgu0+UtDvfxTL3pRL3u3WTkDvnFK5YXhoazLctNOFrNiiIpCW6dJ7WRYRXuXhz7C0rENHyBtJ0zura1WD5oDbRZ8ON4v1KV4QofWiTFXJpbDgZdEeJJmFmt5HIi+Ny3P5n31WwZpRMHGeHrV23//0CgYEA+2/gYjYWOW3JgMDLX7r8fGPTo1ljkOUHuH98H/a/lE3wnnKKx+2ngRNZX4RfvNG4LLeWTz9plxR2RAqqOTbX8fj/NA/sS4mru9zvzMY1925FcX3WsWKBgKlLryl0vPScq4ejMLSCmypGz4VgLMYZqT4NYIkU2Lo1G1MiDoLy0CcCgYEAwt77exynUhM7AlyjhAA2wSINXLKsdFFF1u976x9kVhOfmbAutfMJPEQWb2WXaOJQMvMpgg2rU5aVsyEcuHsRH/2zatrxrGqLqgxaiqPz4ELINIh1iYK/hdRpr1vATHoebOv1wt8/9qxITNKtQTgQbqYci3KV1lPsOrBAB5S57nsCgYAvw+cagS/jpQmcngOEoh8I+mXgKEET64517DIGWHe4kr3dO+FFbc5eZPCbhqgxVJ3qUM4LK/7BJq/46RXBXLvVSfohR80Z5INtYuFjQ1xJLveeQcuhUxdK+95W3kdBBi8lHtVPkVsmYvekwK+ukcuaLSGZbzE4otcn47kajKHYDQKBgDbQyIbJ+ZsRw8CXVHu2H7DWJlIUBIS3s+CQ/xeVfgDkhjmSIKGX2to0AOeW+S9MseiTE/L8a1wY+MUppE2UeK26DLUbH24zjlPoI7PqCJjl0DFOzVlACSXZKV1lfsNEeriC61/EstZtgezyOkAlSCIH4fGr6tAeTU349Bnt0RtvAoGBAObgxjeH6JGpdLz1BbMj8xUHuYQkbxNeIPhH29CySn0vfhwg9VxAtIoOhvZeCfnsCRTj9OZjepCeUqDiDSoFznglrKhfeKUndHjvg+9kiae92iI6qJudPCHMNwP8wMSphkxUqnXFR3lr9A765GA980818UWZdrhrjLKtIIZdh+X1';

const PASSWORD = 'Passw0rd!telebirr';

let app;
let pool;
let closePool;
let agentAdmin;
let orgId;
let branchId;

before(async () => {
  const poolModule = await import('../src/database/pool.js');
  pool = poolModule.getPool();
  closePool = poolModule.closePool;

  const appModule = await import('../src/app.js');
  app = appModule.default;

  const runTag = Math.random().toString(36).slice(2, 8);

  // Insert organization and branch
  const [orgRes] = await pool.query(
    'INSERT INTO organizations (name, code, status) VALUES (?, ?, "active")',
    [`Telebirr Org ${runTag}`, `TB_${runTag}`],
  );
  orgId = orgRes.insertId;

  const [brRes] = await pool.query(
    'INSERT INTO branches (organization_id, name, code, status) VALUES (?, "TB Branch", ?, "active")',
    [orgId, `TBB_${runTag}`],
  );
  branchId = brRes.insertId;

  // Insert admin user
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const email = `tbadmin_${runTag}@test.local`;
  const [uRes] = await pool.query(
    'INSERT INTO users (name, email, password_hash, status) VALUES ("TB Admin", ?, ?, "active")',
    [email, passwordHash],
  );
  const userId = uRes.insertId;

  await pool.query(
    'INSERT INTO user_scopes (user_id, scope_type, organization_id) VALUES (?, "organization", ?)',
    [userId, orgId],
  );

  // Assign payment permissions
  const roleCode = 'ROL_TB_' + runTag;
  const [rRes] = await pool.query('INSERT INTO roles (name, code, status) VALUES (?, ?, "active")', [roleCode, roleCode]);
  const roleId = rRes.insertId;

  const [permRows] = await pool.query('SELECT id FROM permissions WHERE code IN ("payment.view", "payment.create", "payment.verify")');
  for (const perm of permRows) {
    await pool.query(
      'INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)',
      [roleId, perm.id],
    );
  }
  await pool.query('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', [userId, roleId]);

  // Create supertest agent and login
  agentAdmin = request.agent(app);
  const loginRes = await agentAdmin.post('/api/v1/auth/login').send({ email, password: PASSWORD });
  assert.equal(loginRes.status, 200);
});

after(async () => {
  if (closePool) await closePool();
});

test('TELEBIRR: GET /api/v1/payments/telebirr/config returns valid configuration', async () => {
  const res = await agentAdmin.get('/api/v1/payments/telebirr/config');
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.enabled, true);
  assert.equal(res.body.data.shortCode, '724131');
  assert.equal(res.body.data.merchantAppId, '1704737964108801');
});

test('TELEBIRR: POST /api/v1/payments/telebirr/initialize rejects missing parameters', async () => {
  const res = await agentAdmin.post('/api/v1/payments/telebirr/initialize').send({});
  assert.equal(res.status, 400);
  assert.equal(res.body.success, false);
});

test('TELEBIRR: GET /api/v1/payments/telebirr/transactions requires valid reference query', async () => {
  const res = await agentAdmin.get('/api/v1/payments/telebirr/transactions?referenceType=sale&referenceId=999999');
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.ok(Array.isArray(res.body.data));
});

test('TELEBIRR: Webhook handler handles empty payload safely without crash', async () => {
  const res = await request(app).post('/api/v1/payments/telebirr/webhook').send({});
  assert.equal(res.status, 200);
  assert.equal(res.body.data.received, false);
});
