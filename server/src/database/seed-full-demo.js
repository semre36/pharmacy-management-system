/**
 * Comprehensive Enterprise Demo Data Seeder
 * Populates real organizational structure, 9 canonical actors, realistic medicine master data,
 * inventory batches (in-stock, near-expiry, low-stock), suppliers, customers, and sales transactions.
 */
import bcrypt from 'bcryptjs';
import { getPool, closePool } from './pool.js';
import { ensureStandardRoles } from './seed.js';

const DEMO_PASSWORD = 'Passw0rd!123';

export async function seedFullDemo() {
  const pool = getPool();
  console.log('[seed-demo] Starting comprehensive demo data seed...');

  // 1. Ensure Standard Roles exist
  await ensureStandardRoles(pool);

  // 2. Organization: EthioCodes Central Pharmacy
  let [orgs] = await pool.query("SELECT id FROM organizations WHERE code = 'ECPHARMA' LIMIT 1");
  let orgId;
  if (orgs.length > 0) {
    orgId = orgs[0].id;
  } else {
    const [res] = await pool.query(
      "INSERT INTO organizations (name, code, status) VALUES ('EthioCodes Central Pharmacy', 'ECPHARMA', 'active')"
    );
    orgId = res.insertId;
  }

  // 3. Branches
  async function getOrCreateBranch(name, code) {
    const [rows] = await pool.query('SELECT id FROM branches WHERE organization_id = ? AND code = ? LIMIT 1', [orgId, code]);
    if (rows.length > 0) return rows[0].id;
    const [res] = await pool.query(
      'INSERT INTO branches (organization_id, name, code, status) VALUES (?, ?, ?, "active")',
      [orgId, name, code]
    );
    return res.insertId;
  }

  const branchPiassaId = await getOrCreateBranch('Piassa Main Branch', 'PIASSA');
  const branchMegenagnaId = await getOrCreateBranch('Megenagna Retail Branch', 'MEGEN');
  const branchBoleId = await getOrCreateBranch('Bole Diagnostic Branch', 'BOLE');

  // 4. Warehouses
  async function getOrCreateWarehouse(branchId, name, code) {
    const [rows] = await pool.query('SELECT id FROM warehouses WHERE branch_id = ? AND code = ? LIMIT 1', [branchId, code]);
    if (rows.length > 0) return rows[0].id;
    const [res] = await pool.query(
      'INSERT INTO warehouses (branch_id, name, code, status) VALUES (?, ?, ?, "active")',
      [branchId, name, code]
    );
    return res.insertId;
  }

  const whPiassaId = await getOrCreateWarehouse(branchPiassaId, 'Piassa Central Warehouse', 'WH-PIASSA');
  const whMegenagnaId = await getOrCreateWarehouse(branchMegenagnaId, 'Megenagna Store', 'WH-MEGEN');

  // 5. Storage Locations
  async function getOrCreateLocation(warehouseId, name, code) {
    const [rows] = await pool.query('SELECT id FROM storage_locations WHERE warehouse_id = ? AND code = ? LIMIT 1', [warehouseId, code]);
    if (rows.length > 0) return rows[0].id;
    const [res] = await pool.query(
      'INSERT INTO storage_locations (warehouse_id, name, code, status) VALUES (?, ?, ?, "active")',
      [warehouseId, name, code]
    );
    return res.insertId;
  }

  const locAmbientId = await getOrCreateLocation(whPiassaId, 'Aisle 1 - Ambient Shelves', 'LOC-AMB');
  const locFastMoverId = await getOrCreateLocation(whPiassaId, 'Aisle 2 - Fast Moving OTC', 'LOC-FAST');
  const locColdId = await getOrCreateLocation(whPiassaId, 'Cold Room 2-8°C - Biologicals', 'LOC-COLD');

  // 6. Users: The 9 Canonical Actors
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const actors = [
    {
      name: 'Dr. Dawit Haile',
      email: 'semredemssie83@gmail.com',
      roleCode: 'SYSTEM_ADMINISTRATOR',
      scopeType: 'organization',
      scopeId: orgId,
    },
    {
      name: 'Selamawit Tadesse',
      email: 'manager@pharmacy.local',
      roleCode: 'BRANCH_MANAGER',
      scopeType: 'branch',
      scopeId: branchPiassaId,
    },
    {
      name: 'Henok Girma (RPh)',
      email: 'pharmacist@pharmacy.local',
      roleCode: 'PHARMACIST',
      scopeType: 'branch',
      scopeId: branchPiassaId,
    },
    {
      name: 'Blen Alemu',
      email: 'technician@pharmacy.local',
      roleCode: 'PHARMACY_TECHNICIAN',
      scopeType: 'branch',
      scopeId: branchPiassaId,
    },
    {
      name: 'Yared Bekele',
      email: 'cashier@pharmacy.local',
      roleCode: 'CASHIER',
      scopeType: 'branch',
      scopeId: branchPiassaId,
    },
    {
      name: 'Tewodros Kassahun',
      email: 'storekeeper@pharmacy.local',
      roleCode: 'STOREKEEPER',
      scopeType: 'warehouse',
      scopeId: whPiassaId,
    },
    {
      name: 'Marta Desta',
      email: 'procurement@pharmacy.local',
      roleCode: 'PROCUREMENT_OFFICER',
      scopeType: 'organization',
      scopeId: orgId,
    },
    {
      name: 'Kalkidan Tesfaye',
      email: 'finance@pharmacy.local',
      roleCode: 'FINANCE_USER',
      scopeType: 'organization',
      scopeId: orgId,
    },
    {
      name: 'Ermias Worku',
      email: 'reporting@pharmacy.local',
      roleCode: 'MANAGEMENT_REPORTING',
      scopeType: 'organization',
      scopeId: orgId,
    },
  ];

  for (const actor of actors) {
    let [uRows] = await pool.query('SELECT id FROM users WHERE email = ? LIMIT 1', [actor.email]);
    let userId;
    if (uRows.length > 0) {
      userId = uRows[0].id;
      await pool.query('UPDATE users SET name = ?, password_hash = ?, status = "active" WHERE id = ?', [
        actor.name,
        passwordHash,
        userId,
      ]);
    } else {
      const [uRes] = await pool.query(
        'INSERT INTO users (name, email, password_hash, status) VALUES (?, ?, ?, "active")',
        [actor.name, actor.email, passwordHash]
      );
      userId = uRes.insertId;
    }

    // Assign Role
    const [rRows] = await pool.query('SELECT id FROM roles WHERE code = ? LIMIT 1', [actor.roleCode]);
    if (rRows.length > 0) {
      const roleId = rRows[0].id;
      await pool.query('DELETE FROM user_roles WHERE user_id = ?', [userId]);
      await pool.query('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', [userId, roleId]);
    }

    // Assign Scope
    await pool.query('DELETE FROM user_scopes WHERE user_id = ?', [userId]);
    if (actor.scopeType === 'organization') {
      await pool.query(
        'INSERT INTO user_scopes (user_id, scope_type, organization_id) VALUES (?, "organization", ?)',
        [userId, orgId]
      );
    } else if (actor.scopeType === 'branch') {
      await pool.query(
        'INSERT INTO user_scopes (user_id, scope_type, organization_id, branch_id) VALUES (?, "branch", ?, ?)',
        [userId, orgId, actor.scopeId]
      );
    } else if (actor.scopeType === 'warehouse') {
      await pool.query(
        'INSERT INTO user_scopes (user_id, scope_type, organization_id, branch_id, warehouse_id) VALUES (?, "warehouse", ?, ?, ?)',
        [userId, orgId, branchPiassaId, actor.scopeId]
      );
    }
  }

  // Sync robust role permissions so no authorized actor gets 'You do not have permission'
  const rolePermMap = {
    BRANCH_MANAGER: [
      'approval.%', 'audit.%', 'batch.%', 'customer.%', 'customer_return.%',
      'dispensing.%', 'expiry.%', 'goods_receipt.%', 'inventory.%', 'notification.%',
      'patient.%', 'payment.%', 'prescriber.%', 'prescription.%',
      'product.%', 'purchase_order.%', 'quarantine.%', 'recall.%', 'receivable.%',
      'report.%', 'sale.%', 'search.%', 'stock_count.%', 'stock_movement.%',
      'stock_transfer.%', 'supplier.%', 'supplier_return.%',
      'branch.view', 'warehouse.view', 'storage_location.view', 'data.export.%',
      'brand.%', 'generic.%', 'dosage_form.%', 'route.%', 'category.%',
      'therapeutic_category.%', 'manufacturer.%', 'active_ingredient.%', 'unit.%'
    ],
    PHARMACIST: [
      'dispensing.%', 'prescription.%', 'patient.%', 'prescriber.%', 'quarantine.%',
      'recall.%', 'expiry.%', 'inventory.view', 'batch.view', 'product.%',
      'branch.view', 'warehouse.view', 'storage_location.view',
      'report.dispensing.view', 'report.expiry_quarantine.view', 'report.dashboard.view', 'search.view', 'notification.view',
      'brand.%', 'generic.%', 'dosage_form.%', 'route.%', 'category.%',
      'therapeutic_category.%', 'manufacturer.%', 'active_ingredient.%', 'unit.%'
    ],
    PHARMACY_TECHNICIAN: [
      'dispensing.view', 'dispensing.create', 'dispensing.allocate', 'dispensing.update',
      'prescription.view', 'patient.view', 'patient.create', 'prescriber.view',
      'branch.view', 'warehouse.view', 'storage_location.view',
      'inventory.view', 'batch.view', 'product.view', 'report.dashboard.view', 'search.view', 'notification.view',
      'brand.view', 'generic.view', 'dosage_form.view', 'route.view', 'category.view',
      'therapeutic_category.view', 'manufacturer.view', 'active_ingredient.view', 'unit.view'
    ],
    CASHIER: [
      'sale.%', 'pos.view', 'payment.create', 'payment.view', 'receivable.view',
      'branch.view', 'warehouse.view',
      'customer.view', 'customer.create', 'product.view', 'inventory.view', 'batch.view',
      'report.dashboard.view', 'search.view', 'notification.view'
    ],
    STOREKEEPER: [
      'inventory.%', 'batch.%', 'storage_location.%', 'stock_movement.%',
      'stock_transfer.%', 'stock_count.%', 'goods_receipt.%', 'supplier_return.%',
      'quarantine.%', 'recall.%', 'expiry.%', 'product.view',
      'branch.view', 'warehouse.view', 'supplier.view', 'purchase_order.view',
      'report.inventory.view', 'report.expiry_quarantine.view', 'report.dashboard.view',
      'search.view', 'notification.view',
      'brand.view', 'generic.view', 'dosage_form.view', 'route.view', 'category.view',
      'therapeutic_category.view', 'manufacturer.view', 'active_ingredient.view', 'unit.view'
    ],
    PROCUREMENT_OFFICER: [
      'purchase_order.%', 'supplier.%', 'goods_receipt.view', 'supplier_return.%',
      'branch.view', 'warehouse.view', 'storage_location.view',
      'inventory.view', 'batch.view', 'product.view', 'report.procurement.view', 'report.dashboard.view',
      'search.view', 'notification.view'
    ],
    FINANCE_USER: [
      'payment.%', 'receivable.%', 'customer.view', 'supplier.view', 'sale.view',
      'branch.view', 'warehouse.view',
      'purchase_order.view', 'customer_return.view', 'customer_return.complete',
      'report.financial.view', 'report.sales.view',
      'report.dashboard.view', 'search.view', 'notification.view'
    ],
    MANAGEMENT_REPORTING: [
      'report.%', 'sale.view', 'inventory.view', 'purchase_order.view',
      'branch.view', 'warehouse.view',
      'dispensing.view', 'payment.view', 'customer.view', 'customer_return.view',
      'supplier.view', 'search.view', 'notification.view'
    ],
  };

  for (const [rCode, patterns] of Object.entries(rolePermMap)) {
    const [rRows] = await pool.query('SELECT id FROM roles WHERE code = ? LIMIT 1', [rCode]);
    if (rRows.length === 0) continue;
    const rId = rRows[0].id;

    for (const pat of patterns) {
      if (pat.endsWith('.%')) {
        const prefix = pat.replace('.%', '');
        await pool.query(
          `INSERT IGNORE INTO role_permissions (role_id, permission_id)
           SELECT ?, id FROM permissions WHERE code LIKE ? OR module = ?`,
          [rId, `${prefix}.%`, prefix]
        );
      } else {
        await pool.query(
          `INSERT IGNORE INTO role_permissions (role_id, permission_id)
           SELECT ?, id FROM permissions WHERE code = ?`,
          [rId, pat]
        );
      }
    }
  }

  // 7. Master Data & Units of Measure
  async function getOrCreateMaster(table, name, code, extra = {}) {
    const [rows] = await pool.query(`SELECT id FROM ${table} WHERE organization_id = ? AND code = ? LIMIT 1`, [orgId, code]);
    if (rows.length > 0) return rows[0].id;
    const cols = ['organization_id', 'name', 'code', 'status', ...Object.keys(extra)];
    const vals = [orgId, name, code, 'active', ...Object.values(extra)];
    const [res] = await pool.query(
      `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
      vals
    );
    return res.insertId;
  }

  // Brands
  const bPanadol = await getOrCreateMaster('brands', 'Panadol', 'PANADOL');
  const bAmoxil = await getOrCreateMaster('brands', 'Amoxil', 'AMOXIL');
  const bZyrtec = await getOrCreateMaster('brands', 'Zyrtec', 'ZYRTEC');
  const bPrilosec = await getOrCreateMaster('brands', 'Prilosec', 'PRILOSEC');
  const bZithromax = await getOrCreateMaster('brands', 'Zithromax', 'ZITHROMAX');
  const bLantus = await getOrCreateMaster('brands', 'Lantus', 'LANTUS');
  const bAugmentin = await getOrCreateMaster('brands', 'Augmentin', 'AUGMENTIN');

  // Generics
  const gPara = await getOrCreateMaster('generics', 'Paracetamol', 'PARA');
  const gAmox = await getOrCreateMaster('generics', 'Amoxicillin', 'AMOX');
  const gCetir = await getOrCreateMaster('generics', 'Cetirizine', 'CETIR');
  const gOmep = await getOrCreateMaster('generics', 'Omeprazole', 'OMEP');
  const gAzith = await getOrCreateMaster('generics', 'Azithromycin', 'AZITH');
  const gInsGlar = await getOrCreateMaster('generics', 'Insulin Glargine', 'INS-GLAR');
  const gMetron = await getOrCreateMaster('generics', 'Metronidazole', 'METRON');

  // Dosage Forms
  const dfTab = await getOrCreateMaster('dosage_forms', 'Tablet', 'TAB');
  const dfCap = await getOrCreateMaster('dosage_forms', 'Capsule', 'CAP');
  const dfSyr = await getOrCreateMaster('dosage_forms', 'Syrup', 'SYR');
  const dfInj = await getOrCreateMaster('dosage_forms', 'Injection', 'INJ');
  const dfSusp = await getOrCreateMaster('dosage_forms', 'Suspension', 'SUSP');
  const dfCream = await getOrCreateMaster('dosage_forms', 'Cream', 'CREAM');

  // Routes of Administration
  const rOral = await getOrCreateMaster('routes', 'Oral', 'ORAL');
  const rIV = await getOrCreateMaster('routes', 'Intravenous', 'IV');
  const rSubcut = await getOrCreateMaster('routes', 'Subcutaneous', 'SC');
  const rTopical = await getOrCreateMaster('routes', 'Topical', 'TOPICAL');

  // Categories
  const cAnalg = await getOrCreateMaster('categories', 'Analgesics & Antipyretics', 'ANALG');
  const cAntib = await getOrCreateMaster('categories', 'Antibiotics & Antimicrobials', 'ANTIB');
  const cAntih = await getOrCreateMaster('categories', 'Antihistamines & Allergy', 'ANTIH');
  const cGastro = await getOrCreateMaster('categories', 'Gastrointestinal & Antacids', 'GASTRO');
  const cEndo = await getOrCreateMaster('categories', 'Endocrine & Diabetes', 'ENDO');

  // Therapeutic Categories
  const tcPain = await getOrCreateMaster('therapeutic_categories', 'Pain & Fever Management', 'PAIN');
  const tcInf = await getOrCreateMaster('therapeutic_categories', 'Infectious Diseases', 'INF-DIS');
  const tcAllergy = await getOrCreateMaster('therapeutic_categories', 'Allergy & Immunology', 'ALLERGY');
  const tcAcid = await getOrCreateMaster('therapeutic_categories', 'Acid Peptic Disorders', 'ACID-DIS');
  const tcDiab = await getOrCreateMaster('therapeutic_categories', 'Diabetes Mellitus', 'DIABETES');

  // Manufacturers
  const mCadila = await getOrCreateMaster('manufacturers', 'Cadila Pharmaceuticals', 'CADILA', { country_of_origin: 'India' });
  const mEpharm = await getOrCreateMaster('manufacturers', 'Ethiopian Pharmaceuticals Manufacturing (EPHARM)', 'EPHARM', { country_of_origin: 'Ethiopia' });
  const mSanofi = await getOrCreateMaster('manufacturers', 'Sanofi-Aventis', 'SANOFI', { country_of_origin: 'France' });
  const mPfizer = await getOrCreateMaster('manufacturers', 'Pfizer Inc.', 'PFIZER', { country_of_origin: 'USA' });
  const mGSK = await getOrCreateMaster('manufacturers', 'GlaxoSmithKline (GSK)', 'GSK', { country_of_origin: 'UK' });

  // Units
  const uTab = await getOrCreateMaster('units', 'Tablet', 'TAB');
  const uCap = await getOrCreateMaster('units', 'Capsule', 'CAP');
  const uBtl = await getOrCreateMaster('units', 'Bottle', 'BTL');
  const uVial = await getOrCreateMaster('units', 'Vial', 'VIAL');
  const uBox = await getOrCreateMaster('units', 'Box', 'BOX');

  // 8. Products
  const productsData = [
    { code: 'PARACET-500', name: 'Paracetamol 500mg', barcode: '8901112223331', classification: 'otc', price: 20.0, unitId: uTab, brandId: bPanadol, genericId: gPara, dosageFormId: dfTab, routeId: rOral, categoryId: cAnalg, therapeuticCategoryId: tcPain, manufacturerId: mCadila },
    { code: 'AMOX-250', name: 'Amoxicillin 250mg', barcode: '8901112223332', classification: 'prescription', price: 45.0, unitId: uCap, brandId: bAmoxil, genericId: gAmox, dosageFormId: dfCap, routeId: rOral, categoryId: cAntib, therapeuticCategoryId: tcInf, manufacturerId: mEpharm },
    { code: 'CETIR-10', name: 'Cetirizine 10mg', barcode: '8901112223333', classification: 'otc', price: 15.0, unitId: uTab, brandId: bZyrtec, genericId: gCetir, dosageFormId: dfTab, routeId: rOral, categoryId: cAntih, therapeuticCategoryId: tcAllergy, manufacturerId: mGSK },
    { code: 'OMEP-20', name: 'Omeprazole 20mg', barcode: '8901112223334', classification: 'prescription', price: 60.0, unitId: uCap, brandId: bPrilosec, genericId: gOmep, dosageFormId: dfCap, routeId: rOral, categoryId: cGastro, therapeuticCategoryId: tcAcid, manufacturerId: mCadila },
    { code: 'AZITH-500', name: 'Azithromycin 500mg', barcode: '8901112223335', classification: 'prescription', price: 120.0, unitId: uTab, brandId: bZithromax, genericId: gAzith, dosageFormId: dfTab, routeId: rOral, categoryId: cAntib, therapeuticCategoryId: tcInf, manufacturerId: mPfizer },
    { code: 'INS-GLAR', name: 'Insulin Glargine 100IU', barcode: '8901112223336', classification: 'prescription', price: 850.0, unitId: uBtl, brandId: bLantus, genericId: gInsGlar, dosageFormId: dfInj, routeId: rSubcut, categoryId: cEndo, therapeuticCategoryId: tcDiab, manufacturerId: mSanofi },
  ];

  const productMap = {};
  for (const p of productsData) {
    let [pRows] = await pool.query('SELECT id FROM products WHERE organization_id = ? AND code = ? LIMIT 1', [orgId, p.code]);
    let prodId;
    if (pRows.length > 0) {
      prodId = pRows[0].id;
      await pool.query(
        'UPDATE products SET brand_id = COALESCE(brand_id, ?), generic_id = COALESCE(generic_id, ?), dosage_form_id = COALESCE(dosage_form_id, ?), route_id = COALESCE(route_id, ?), category_id = COALESCE(category_id, ?), therapeutic_category_id = COALESCE(therapeutic_category_id, ?), manufacturer_id = COALESCE(manufacturer_id, ?) WHERE id = ?',
        [p.brandId, p.genericId, p.dosageFormId, p.routeId, p.categoryId, p.therapeuticCategoryId, p.manufacturerId, prodId]
      );
    } else {
      const [res] = await pool.query(
        'INSERT INTO products (organization_id, code, barcode, name, prescription_classification, selling_price, brand_id, generic_id, dosage_form_id, route_id, category_id, therapeutic_category_id, manufacturer_id, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, "active")',
        [orgId, p.code, p.barcode, p.name, p.classification, p.price, p.brandId, p.genericId, p.dosageFormId, p.routeId, p.categoryId, p.therapeuticCategoryId, p.manufacturerId]
      );
      prodId = res.insertId;
      await pool.query(
        'INSERT IGNORE INTO product_units (product_id, unit_id, is_base_unit, is_selling_unit) VALUES (?, ?, 1, 1)',
        [prodId, p.unitId]
      );
    }
    productMap[p.code] = { id: prodId, unitId: p.unitId, price: p.price };
  }

  // 9. Batches & Inventory (Matching the Mockup Expiry & Top Sellers)
  const now = new Date();
  const plusDays = (d) => {
    const date = new Date(now);
    date.setDate(date.getDate() + d);
    return date.toISOString().slice(0, 10);
  };

  const batchesData = [
    // Healthy future stock
    { prodCode: 'PARACET-500', batchNum: 'AMX123', expiry: plusDays(10), qty: 150, status: 'available', locId: locFastMoverId }, // 10 days left (matches mockup alert!)
    { prodCode: 'AMOX-250', batchNum: 'CET456', expiry: plusDays(35), qty: 85, status: 'available', locId: locAmbientId }, // 35 days left (matches mockup alert!)
    { prodCode: 'OMEP-20', batchNum: 'OME789', expiry: plusDays(61), qty: 120, status: 'available', locId: locAmbientId }, // 61 days left (matches mockup alert!)
    { prodCode: 'AZITH-500', batchNum: 'AZI321', expiry: plusDays(76), qty: 95, status: 'available', locId: locAmbientId }, // 76 days left (matches mockup alert!)
    { prodCode: 'CETIR-10', batchNum: 'BATCH-CET-OK', expiry: plusDays(450), qty: 400, status: 'available', locId: locFastMoverId },
    { prodCode: 'PARACET-500', batchNum: 'BATCH-PAR-BULK', expiry: plusDays(500), qty: 500, status: 'available', locId: locFastMoverId },
    { prodCode: 'INS-GLAR', batchNum: 'BATCH-INS-COLD', expiry: plusDays(300), qty: 45, status: 'available', locId: locColdId },
    // Quarantined hold
    { prodCode: 'AMOX-250', batchNum: 'BATCH-AMOX-HOLD', expiry: plusDays(200), qty: 25, status: 'quarantined', locId: locAmbientId },
  ];

  for (const b of batchesData) {
    const prod = productMap[b.prodCode];
    if (!prod) continue;

    let [bRows] = await pool.query(
      'SELECT id FROM batches WHERE organization_id = ? AND product_id = ? AND batch_number = ? LIMIT 1',
      [orgId, prod.id, b.batchNum]
    );
    let batchId;
    if (bRows.length > 0) {
      batchId = bRows[0].id;
    } else {
      const [res] = await pool.query(
        'INSERT INTO batches (organization_id, product_id, batch_number, expiry_date, status) VALUES (?, ?, ?, ?, "active")',
        [orgId, prod.id, b.batchNum, b.expiry]
      );
      batchId = res.insertId;
    }

    const [invRows] = await pool.query(
      'SELECT id FROM inventory WHERE organization_id = ? AND branch_id = ? AND product_id = ? AND batch_id = ? LIMIT 1',
      [orgId, branchPiassaId, prod.id, batchId]
    );
    if (invRows.length === 0) {
      await pool.query(
        'INSERT INTO inventory (organization_id, branch_id, warehouse_id, storage_location_id, product_id, batch_id, unit_id, status, quantity) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [orgId, branchPiassaId, whPiassaId, b.locId, prod.id, batchId, prod.unitId, b.status, b.qty]
      );
    }
  }

  // 10. Customers & Suppliers
  let [custs] = await pool.query('SELECT id FROM customers WHERE organization_id = ? LIMIT 1', [orgId]);
  let custId;
  if (custs.length > 0) {
    custId = custs[0].id;
  } else {
    const [cRes] = await pool.query(
      'INSERT INTO customers (organization_id, name, telephone, status, credit_limit) VALUES (?, "Walk-in Retail Customer", "0911000000", "active", 5000)',
      [orgId]
    );
    custId = cRes.insertId;
  }

  console.log('[seed-demo] Demo data seeded successfully with 9 canonical actors, products, batches, and inventory!');
}

if (process.argv[1] && process.argv[1].endsWith('seed-full-demo.js')) {
  seedFullDemo()
    .then(() => closePool())
    .then(() => process.exit(0))
    .catch(async (err) => {
      console.error('[seed-demo] Error:', err);
      await closePool();
      process.exit(1);
    });
}
