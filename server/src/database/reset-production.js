import bcrypt from 'bcryptjs';
import { getPool, closePool } from './pool.js';
import { ensureStandardRoles } from './seed.js';

export async function resetToCleanProduction() {
  const pool = getPool();
  console.log('[reset-production] Starting clean production reset...');

  const tablesToTruncate = [
    // Transactional & Clinical Lines & Allocations
    'active_ingredients',
    'approval_history',
    'approval_policies',
    'approval_requests',
    'audit_logs',
    'chapa_transactions',
    'customer_receivables',
    'customer_return_lines',
    'customer_returns',
    'customers',
    'dispensing_batch_allocations',
    'dispensing_lines',
    'dispensings',
    'goods_receipt_lines',
    'goods_receipts',
    'import_jobs',
    'import_shipments',
    'notifications',
    'patients',
    'payment_allocations',
    'payments',
    'prescribers',
    'prescription_attachments',
    'prescription_lines',
    'prescription_refills',
    'prescriptions',
    'purchase_order_lines',
    'purchase_orders',
    'quarantine_cases',
    'recall_actions',
    'recall_batches',
    'recall_cases',
    'refunds',
    'sale_batch_allocations',
    'sale_lines',
    'sales',
    'stock_count_line_events',
    'stock_count_lines',
    'stock_counts',
    'stock_movements',
    'stock_transfer_batch_allocations',
    'stock_transfer_lines',
    'stock_transfers',
    'supplier_return_lines',
    'supplier_returns',
    'suppliers',

    // Inventory Positions & Batches
    'inventory',
    'batches',

    // Product Master & Relationships
    'product_active_ingredients',
    'product_relationships',
    'product_unit_conversions',
    'product_units',
    'products',
    'brands',
    'generics',
    'manufacturers',

    // Master classifications (will re-seed clean for the new organization)
    'categories',
    'therapeutic_categories',
    'dosage_forms',
    'routes',
    'units',

    // Organization & Storage structures
    'storage_locations',
    'warehouses',
    'branches',
    'organizations',

    // Users & Scopes (Roles and permissions are preserved)
    'user_roles',
    'user_scopes',
    'users'
  ];

  await pool.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const table of tablesToTruncate) {
    try {
      await pool.query(`TRUNCATE TABLE \`${table}\``);
      console.log(`[reset-production] Truncated table: ${table}`);
    } catch (err) {
      console.warn(`[reset-production] Warning truncating ${table}:`, err.message);
    }
  }
  await pool.query('SET FOREIGN_KEY_CHECKS = 1');

  // 1. Ensure Standard System Roles & Role Permissions are intact
  console.log('[reset-production] Ensuring standard roles and permissions...');
  await pool.query(`
    DELETE FROM role_permissions WHERE role_id NOT IN (
      SELECT id FROM roles WHERE code IN (
        'SYSTEM_ADMINISTRATOR', 'BRANCH_MANAGER', 'PHARMACIST',
        'PHARMACY_TECHNICIAN', 'CASHIER', 'STOREKEEPER',
        'PROCUREMENT_OFFICER', 'FINANCE_USER', 'MANAGEMENT_REPORTING'
      )
    )
  `);
  await pool.query(`
    DELETE FROM roles WHERE code NOT IN (
      'SYSTEM_ADMINISTRATOR', 'BRANCH_MANAGER', 'PHARMACIST',
      'PHARMACY_TECHNICIAN', 'CASHIER', 'STOREKEEPER',
      'PROCUREMENT_OFFICER', 'FINANCE_USER', 'MANAGEMENT_REPORTING'
    )
  `);
  await ensureStandardRoles(pool);

  // 2. Create Production Organization
  console.log('[reset-production] Creating organization: Kombolcha City Pharmacy...');
  const [orgResult] = await pool.query(
    "INSERT INTO organizations (name, code, status) VALUES ('Kombolcha City Pharmacy', 'KCP', 'active')"
  );
  const organizationId = orgResult.insertId;

  // 3. Create Main Branch
  console.log('[reset-production] Creating branch: Kombolcha Main Branch...');
  const [branchResult] = await pool.query(
    'INSERT INTO branches (organization_id, name, code, status) VALUES (?, ?, ?, ?)',
    [organizationId, 'Kombolcha Main Branch', 'MAIN', 'active']
  );
  const branchId = branchResult.insertId;

  // 4. Create Main Central Warehouse
  console.log('[reset-production] Creating warehouse: Kombolcha Central Warehouse...');
  const [whResult] = await pool.query(
    'INSERT INTO warehouses (branch_id, name, code, status) VALUES (?, ?, ?, ?)',
    [branchId, 'Kombolcha Central Warehouse', 'CENTRAL-WH', 'active']
  );
  const warehouseId = whResult.insertId;

  // 5. Create Storage Locations
  const locations = [
    ['Aisle 1 - Fast Moving OTC', 'AISLE-1', 'normal'],
    ['Aisle 2 - Prescription Oral', 'AISLE-2', 'normal'],
    ['Cold Storage Refrigerator (2-8°C)', 'COLD-1', 'refrigerated'],
    ['Secured Controlled / Narcotics Locker', 'NARCOTIC-1', 'controlled'],
  ];
  for (const [locName, locCode, locCondition] of locations) {
    await pool.query(
      'INSERT INTO storage_locations (warehouse_id, name, code, storage_condition, status) VALUES (?, ?, ?, ?, ?)',
      [warehouseId, locName, locCode, locCondition, 'active']
    );
  }
  console.log('[reset-production] Created 4 standard storage locations');

  // 6. Seed Standard Reference Master Data for Kombolcha City Pharmacy
  const units = [
    ['Piece', 'PCS'],
    ['Tablet', 'TAB'],
    ['Capsule', 'CAP'],
    ['Bottle', 'BTL'],
    ['Box', 'BOX'],
    ['Strip', 'STP'],
    ['Vial', 'VIAL'],
    ['Ampoule', 'AMP'],
    ['Tube', 'TUBE'],
    ['Sachet', 'SACH'],
  ];
  for (const [uName, uCode] of units) {
    await pool.query(
      'INSERT INTO units (organization_id, name, code, status) VALUES (?, ?, ?, ?)',
      [organizationId, uName, uCode, 'active']
    );
  }

  const dosageForms = [
    ['Tablet', 'TAB'],
    ['Capsule', 'CAP'],
    ['Syrup', 'SYR'],
    ['Suspension', 'SUSP'],
    ['Injection', 'INJ'],
    ['Cream', 'CRM'],
    ['Ointment', 'ONT'],
    ['Eye Drops', 'DROPS'],
    ['Inhaler', 'INH'],
  ];
  for (const [dfName, dfCode] of dosageForms) {
    await pool.query(
      'INSERT INTO dosage_forms (organization_id, name, code, status) VALUES (?, ?, ?, ?)',
      [organizationId, dfName, dfCode, 'active']
    );
  }

  const routes = [
    ['Oral', 'ORAL'],
    ['Intravenous', 'IV'],
    ['Subcutaneous', 'SC'],
    ['Topical', 'TOPICAL'],
    ['Inhalation', 'INH'],
    ['Ophthalmic', 'OPH'],
  ];
  for (const [rName, rCode] of routes) {
    await pool.query(
      'INSERT INTO routes (organization_id, name, code, status) VALUES (?, ?, ?, ?)',
      [organizationId, rName, rCode, 'active']
    );
  }

  const categories = [
    ['Analgesics & Pain Relief', 'ANALG'],
    ['Antibiotics & Antimicrobials', 'ANTIB'],
    ['Antihistamines & Allergy', 'ANTIH'],
    ['Gastrointestinal & Antacids', 'GASTRO'],
    ['Cardiovascular & Hypertension', 'CARDIO'],
    ['Endocrine & Diabetes', 'ENDO'],
    ['Respiratory', 'RESP'],
    ['Dermatological', 'DERM'],
    ['Vitamins & Nutritional Supplements', 'VIT'],
  ];
  for (const [cName, cCode] of categories) {
    await pool.query(
      'INSERT INTO categories (organization_id, name, code, status) VALUES (?, ?, ?, ?)',
      [organizationId, cName, cCode, 'active']
    );
  }

  const therapeuticCategories = [
    ['Pain Management', 'PAIN'],
    ['Infectious Diseases', 'INF-DIS'],
    ['Allergy & Immunology', 'ALLERGY'],
    ['Acid Peptic Disorders', 'ACID-DIS'],
    ['Diabetes Mellitus', 'DIABETES'],
    ['Hypertension', 'HYPERTENSION'],
    ['Respiratory Disorders', 'RESP-DIS'],
  ];
  for (const [tcName, tcCode] of therapeuticCategories) {
    await pool.query(
      'INSERT INTO therapeutic_categories (organization_id, name, code, status) VALUES (?, ?, ?, ?)',
      [organizationId, tcName, tcCode, 'active']
    );
  }
  console.log('[reset-production] Seeded clean pharmaceutical units, dosage forms, routes, and categories');

  // 7. Create Production Admin Account
  const adminName = 'Semre Demssie';
  const adminEmail = 'semredemssie83@gmail.com';
  const rawPassword = 'Admin@12345';
  const passwordHash = await bcrypt.hash(rawPassword, 10);

  const [userResult] = await pool.query(
    'INSERT INTO users (name, email, password_hash, status) VALUES (?, ?, ?, ?)',
    [adminName, adminEmail, passwordHash, 'active']
  );
  const adminUserId = userResult.insertId;
  console.log(`[reset-production] Created admin user: ${adminEmail} (ID: ${adminUserId})`);

  // 8. Assign SYSTEM_ADMINISTRATOR Role (Role ID 1)
  const [adminRole] = await pool.query("SELECT id FROM roles WHERE code = 'SYSTEM_ADMINISTRATOR' LIMIT 1");
  const adminRoleId = adminRole[0]?.id || 1;
  await pool.query(
    'INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)',
    [adminUserId, adminRoleId]
  );
  console.log(`[reset-production] Assigned SYSTEM_ADMINISTRATOR role to ${adminEmail}`);

  // 9. Grant Scopes
  await pool.query(
    "INSERT INTO user_scopes (user_id, scope_type, organization_id) VALUES (?, 'organization', ?)",
    [adminUserId, organizationId]
  );
  await pool.query(
    "INSERT INTO user_scopes (user_id, scope_type, organization_id, branch_id) VALUES (?, 'branch', ?, ?)",
    [adminUserId, organizationId, branchId]
  );
  await pool.query(
    "INSERT INTO user_scopes (user_id, scope_type, organization_id, branch_id, warehouse_id) VALUES (?, 'warehouse', ?, ?, ?)",
    [adminUserId, organizationId, branchId, warehouseId]
  );
  console.log(`[reset-production] Granted full organization, branch, and warehouse scopes to ${adminEmail}`);

  console.log('\n======================================================');
  console.log(' CLEAN PRODUCTION RESET COMPLETED SUCCESSFULLY! ');
  console.log('======================================================');
  console.log(`Organization : Kombolcha City Pharmacy (ID: ${organizationId})`);
  console.log(`Branch       : Kombolcha Main Branch (ID: ${branchId})`);
  console.log(`Warehouse    : Kombolcha Central Warehouse (ID: ${warehouseId})`);
  console.log(`Admin User   : ${adminEmail}`);
  console.log(`Admin Name   : ${adminName}`);
  console.log(`Password     : ${rawPassword}`);
  console.log(`Role         : SYSTEM_ADMINISTRATOR (Full Access)`);
  console.log('======================================================\n');
}

if (process.argv[1] && process.argv[1].includes('reset-production')) {
  resetToCleanProduction()
    .then(() => closePool())
    .then(() => process.exit(0))
    .catch(async (err) => {
      console.error('[reset-production] ERROR:', err);
      await closePool();
      process.exit(1);
    });
}
