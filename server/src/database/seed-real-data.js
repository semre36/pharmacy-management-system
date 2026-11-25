/**
 * seed-real-data.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Populates Kombolcha City Pharmacy (org code: KCP) with 6 months of realistic
 * operational data so every dashboard, report, and chart shows real numbers.
 *
 * Idempotent: safe to run multiple times. Uses INSERT IGNORE / ON DUPLICATE KEY
 * everywhere so re-runs do not create duplicates.
 *
 * Run:  node src/database/seed-real-data.js
 * Pre-requisites:
 *   1. Migrations have been applied   (npm --prefix server run migrate)
 *   2. reset-production.js has run    (node server/src/database/reset-production.js)
 *      — this gives us org KCP, branch MAIN, warehouse CENTRAL-WH, 4 locations,
 *        and admin user semredemssie83@gmail.com
 *
 * Data created:
 *   • 9 canonical staff users (one per role) + their role/scope assignments
 *   • 20+ pharmaceutical products with master data (brands, generics, dosage forms,
 *     routes, categories, manufacturers, active ingredients, units)
 *   • 3 suppliers
 *   • 15 customers (mix of walk-in, hospital, individual credit customers)
 *   • 6 purchase orders → goods receipts → inventory (batches in stock)
 *   • ~180 days of sales transactions (completed, with payment records)
 *   • 12 patients + 8 prescriptions + 6 dispensings
 *   • 2 near-expiry batches (triggers dashboard alerts)
 *   • 1 quarantine case
 *   • 2 supplier returns
 *   • 1 stock count session (submitted, approved)
 *   • Approval requests (discount override, credit sale override)
 *   • Notifications
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { getPool, closePool } from './pool.js';
import { ensureStandardRoles } from './seed.js';
import { runMigrations } from './migrate.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEMO_PASSWORD = 'Passw0rd!123';

/* ─── Helpers ──────────────────────────────────────────────────────────────── */

/** Return YYYY-MM-DD for today + offset days */
function daysFromNow(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
}

/** Return a random datetime string in the past N days */
function randomPastDatetime(maxDaysAgo = 180, minDaysAgo = 1) {
  const msAgo = (minDaysAgo + Math.random() * (maxDaysAgo - minDaysAgo)) * 86400000;
  return new Date(Date.now() - msAgo).toISOString().replace('T', ' ').slice(0, 19);
}

/** Random integer between min and max inclusive */
function rand(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/** Generate a sequential-looking number string */
let counters = {};
function nextNum(prefix) {
  counters[prefix] = (counters[prefix] || 1000) + 1;
  return `${prefix}-${counters[prefix]}`;
}

/* ─── Main seed function ───────────────────────────────────────────────────── */

export async function seedRealData() {
  const pool = getPool();
  console.log('\n[seed-real-data] Starting Kombolcha City Pharmacy real data seed...\n');

  /* 0. Ensure roles and permissions exist */
  await ensureStandardRoles(pool);

  /* ── Resolve org / branch / warehouse ──────────────────────────────────── */
  const [[orgRow]] = await pool.query("SELECT id FROM organizations WHERE code = 'KCP' LIMIT 1");
  if (!orgRow) throw new Error('[seed-real-data] Organization KCP not found. Run reset-production.js first.');
  const orgId = orgRow.id;

  const [[branchRow]] = await pool.query("SELECT id FROM branches WHERE organization_id = ? AND code = 'MAIN' LIMIT 1", [orgId]);
  if (!branchRow) throw new Error('[seed-real-data] Branch MAIN not found. Run reset-production.js first.');
  const branchId = branchRow.id;

  const [[whRow]] = await pool.query("SELECT id FROM warehouses WHERE branch_id = ? AND code = 'CENTRAL-WH' LIMIT 1", [branchId]);
  if (!whRow) throw new Error('[seed-real-data] Warehouse CENTRAL-WH not found. Run reset-production.js first.');
  const whId = whRow.id;

  /* Resolve the 4 storage locations */
  async function locId(code) {
    const [[row]] = await pool.query('SELECT id FROM storage_locations WHERE warehouse_id = ? AND code = ? LIMIT 1', [whId, code]);
    if (!row) throw new Error(`Storage location ${code} not found`);
    return row.id;
  }
  const locAisle1 = await locId('AISLE-1');
  const locAisle2 = await locId('AISLE-2');
  const locCold   = await locId('COLD-1');
  const locNarc   = await locId('NARCOTIC-1');

  console.log(`[seed-real-data] Org=${orgId} Branch=${branchId} WH=${whId}`);

  /* ── Admin user (already exists from reset-production.js) ──────────────── */
  const [[adminRow]] = await pool.query("SELECT id FROM users WHERE email = 'semredemssie83@gmail.com' LIMIT 1");
  if (!adminRow) throw new Error('[seed-real-data] Admin user not found. Run reset-production.js first.');
  const adminId = adminRow.id;

  /* ═══════════════════════════════════════════════════════════════════════
     1. STAFF USERS — 9 canonical roles
  ═══════════════════════════════════════════════════════════════════════ */
  console.log('[seed-real-data] Creating staff users...');
  const pwdHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const staffActors = [
    { name: 'Mekdes Alemu',       email: 'manager@kombolcha.local',    role: 'BRANCH_MANAGER',       scope: 'branch' },
    { name: 'Dr. Yonas Girma',    email: 'pharmacist@kombolcha.local', role: 'PHARMACIST',            scope: 'branch' },
    { name: 'Tigist Haile',       email: 'technician@kombolcha.local', role: 'PHARMACY_TECHNICIAN',   scope: 'branch' },
    { name: 'Biruk Kassahun',     email: 'cashier@kombolcha.local',    role: 'CASHIER',               scope: 'branch' },
    { name: 'Solomon Tesfaye',    email: 'storekeeper@kombolcha.local',role: 'STOREKEEPER',           scope: 'warehouse' },
    { name: 'Hana Worku',         email: 'procurement@kombolcha.local',role: 'PROCUREMENT_OFFICER',   scope: 'organization' },
    { name: 'Dawit Bekele',       email: 'finance@kombolcha.local',    role: 'FINANCE_USER',          scope: 'organization' },
    { name: 'Rahel Desta',        email: 'reporting@kombolcha.local',  role: 'MANAGEMENT_REPORTING',  scope: 'organization' },
  ];

  const userIds = { admin: adminId };
  for (const actor of staffActors) {
    const [[existing]] = await pool.query('SELECT id FROM users WHERE email = ? LIMIT 1', [actor.email]);
    let uid;
    if (existing) {
      uid = existing.id;
      await pool.query('UPDATE users SET name = ?, password_hash = ?, status = "active" WHERE id = ?', [actor.name, pwdHash, uid]);
    } else {
      const [r] = await pool.query(
        'INSERT INTO users (name, email, password_hash, status) VALUES (?, ?, ?, "active")',
        [actor.name, actor.email, pwdHash]
      );
      uid = r.insertId;
    }
    userIds[actor.role] = uid;

    /* Assign role */
    const [[roleRow]] = await pool.query('SELECT id FROM roles WHERE code = ? LIMIT 1', [actor.role]);
    if (roleRow) {
      await pool.query('DELETE FROM user_roles WHERE user_id = ?', [uid]);
      await pool.query('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)', [uid, roleRow.id]);
    }

    /* Assign scope */
    await pool.query('DELETE FROM user_scopes WHERE user_id = ?', [uid]);
    if (actor.scope === 'organization') {
      await pool.query("INSERT INTO user_scopes (user_id, scope_type, organization_id) VALUES (?, 'organization', ?)", [uid, orgId]);
    } else if (actor.scope === 'branch') {
      await pool.query("INSERT INTO user_scopes (user_id, scope_type, organization_id, branch_id) VALUES (?, 'branch', ?, ?)", [uid, orgId, branchId]);
    } else if (actor.scope === 'warehouse') {
      await pool.query("INSERT INTO user_scopes (user_id, scope_type, organization_id, branch_id, warehouse_id) VALUES (?, 'warehouse', ?, ?, ?)", [uid, orgId, branchId, whId]);
    }
  }
  console.log(`[seed-real-data] Created/updated ${staffActors.length} staff users`);

  /* ═══════════════════════════════════════════════════════════════════════
     2. MASTER DATA — brands, generics, dosage forms, routes, categories,
        therapeutic categories, manufacturers, active ingredients, units
  ═══════════════════════════════════════════════════════════════════════ */
  console.log('[seed-real-data] Seeding master data...');

  async function getOrCreateOrgEntity(table, name, code, extra = {}) {
    const [[row]] = await pool.query(`SELECT id FROM ${table} WHERE organization_id = ? AND code = ? LIMIT 1`, [orgId, code]);
    if (row) return row.id;
    const cols = ['organization_id', 'name', 'code', 'status', ...Object.keys(extra)];
    const vals = [orgId, name, code, 'active', ...Object.values(extra)];
    const [r] = await pool.query(
      `INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, vals
    );
    return r.insertId;
  }

  /* Brands */
  const brandIds = {
    panadol:    await getOrCreateOrgEntity('brands', 'Panadol',          'PANADOL'),
    amoxil:     await getOrCreateOrgEntity('brands', 'Amoxil',           'AMOXIL'),
    augmentin:  await getOrCreateOrgEntity('brands', 'Augmentin',        'AUGMENTIN'),
    zyrtec:     await getOrCreateOrgEntity('brands', 'Zyrtec',           'ZYRTEC'),
    prilosec:   await getOrCreateOrgEntity('brands', 'Prilosec',         'PRILOSEC'),
    zithromax:  await getOrCreateOrgEntity('brands', 'Zithromax',        'ZITHROMAX'),
    lantus:     await getOrCreateOrgEntity('brands', 'Lantus',           'LANTUS'),
    norvasc:    await getOrCreateOrgEntity('brands', 'Norvasc',          'NORVASC'),
    metformin:  await getOrCreateOrgEntity('brands', 'Glucophage',       'GLUCOPHAGE'),
    brufen:     await getOrCreateOrgEntity('brands', 'Brufen',           'BRUFEN'),
    ventolin:   await getOrCreateOrgEntity('brands', 'Ventolin',         'VENTOLIN'),
    flagyl:     await getOrCreateOrgEntity('brands', 'Flagyl',           'FLAGYL'),
    cotrimox:   await getOrCreateOrgEntity('brands', 'Cotrimoxazole',    'COTRIMOX'),
    vitamin:    await getOrCreateOrgEntity('brands', 'Supradyn',         'SUPRADYN'),
    ors:        await getOrCreateOrgEntity('brands', 'ORS Sachet',       'ORS-SAC'),
  };

  /* Generics */
  const genericIds = {
    paracetamol:   await getOrCreateOrgEntity('generics', 'Paracetamol',          'PARA'),
    amoxicillin:   await getOrCreateOrgEntity('generics', 'Amoxicillin',          'AMOX'),
    amoxiclav:     await getOrCreateOrgEntity('generics', 'Amoxicillin+Clavulanate','AMOXCLAV'),
    cetirizine:    await getOrCreateOrgEntity('generics', 'Cetirizine',           'CETIR'),
    omeprazole:    await getOrCreateOrgEntity('generics', 'Omeprazole',           'OMEP'),
    azithromycin:  await getOrCreateOrgEntity('generics', 'Azithromycin',         'AZITH'),
    insulinGlar:   await getOrCreateOrgEntity('generics', 'Insulin Glargine',     'INS-GLAR'),
    amlodipine:    await getOrCreateOrgEntity('generics', 'Amlodipine',           'AMLOD'),
    metforminGen:  await getOrCreateOrgEntity('generics', 'Metformin HCl',        'METFORM'),
    ibuprofen:     await getOrCreateOrgEntity('generics', 'Ibuprofen',            'IBUP'),
    salbutamol:    await getOrCreateOrgEntity('generics', 'Salbutamol',           'SALB'),
    metronidazole: await getOrCreateOrgEntity('generics', 'Metronidazole',        'METRO'),
    cotrimoxazole: await getOrCreateOrgEntity('generics', 'Sulfamethoxazole+Trimethoprim','COTRI'),
    multivitamin:  await getOrCreateOrgEntity('generics', 'Multivitamin Complex', 'MULTIVIT'),
    oralRehydration:await getOrCreateOrgEntity('generics','Oral Rehydration Salts','ORS'),
  };

  /* Dosage Forms */
  const dfIds = {
    tab:   await getOrCreateOrgEntity('dosage_forms', 'Tablet',    'TAB'),
    cap:   await getOrCreateOrgEntity('dosage_forms', 'Capsule',   'CAP'),
    syr:   await getOrCreateOrgEntity('dosage_forms', 'Syrup',     'SYR'),
    susp:  await getOrCreateOrgEntity('dosage_forms', 'Suspension','SUSP'),
    inj:   await getOrCreateOrgEntity('dosage_forms', 'Injection', 'INJ'),
    crm:   await getOrCreateOrgEntity('dosage_forms', 'Cream',     'CRM'),
    inh:   await getOrCreateOrgEntity('dosage_forms', 'Inhaler',   'INH'),
    sach:  await getOrCreateOrgEntity('dosage_forms', 'Sachet',    'SACH'),
  };

  /* Routes */
  const routeIds = {
    oral:     await getOrCreateOrgEntity('routes', 'Oral',           'ORAL'),
    iv:       await getOrCreateOrgEntity('routes', 'Intravenous',    'IV'),
    sc:       await getOrCreateOrgEntity('routes', 'Subcutaneous',   'SC'),
    topical:  await getOrCreateOrgEntity('routes', 'Topical',        'TOPICAL'),
    inhaled:  await getOrCreateOrgEntity('routes', 'Inhalation',     'INH'),
  };

  /* Categories */
  const catIds = {
    analg:   await getOrCreateOrgEntity('categories', 'Analgesics & Pain Relief',   'ANALG'),
    antib:   await getOrCreateOrgEntity('categories', 'Antibiotics & Antimicrobials','ANTIB'),
    antih:   await getOrCreateOrgEntity('categories', 'Antihistamines & Allergy',   'ANTIH'),
    gastro:  await getOrCreateOrgEntity('categories', 'Gastrointestinal & Antacids','GASTRO'),
    cardio:  await getOrCreateOrgEntity('categories', 'Cardiovascular & Hypertension','CARDIO'),
    endo:    await getOrCreateOrgEntity('categories', 'Endocrine & Diabetes',       'ENDO'),
    resp:    await getOrCreateOrgEntity('categories', 'Respiratory',                'RESP'),
    vit:     await getOrCreateOrgEntity('categories', 'Vitamins & Nutritional Supplements','VIT'),
    otc:     await getOrCreateOrgEntity('categories', 'OTC General',               'OTC'),
  };

  /* Therapeutic Categories */
  const tcIds = {
    pain:    await getOrCreateOrgEntity('therapeutic_categories', 'Pain Management',      'PAIN'),
    infDis:  await getOrCreateOrgEntity('therapeutic_categories', 'Infectious Diseases',  'INF-DIS'),
    allergy: await getOrCreateOrgEntity('therapeutic_categories', 'Allergy & Immunology', 'ALLERGY'),
    acid:    await getOrCreateOrgEntity('therapeutic_categories', 'Acid Peptic Disorders','ACID-DIS'),
    diab:    await getOrCreateOrgEntity('therapeutic_categories', 'Diabetes Mellitus',    'DIABETES'),
    hyper:   await getOrCreateOrgEntity('therapeutic_categories', 'Hypertension',         'HYPERTENSION'),
    respDis: await getOrCreateOrgEntity('therapeutic_categories', 'Respiratory Disorders','RESP-DIS'),
  };

  /* Manufacturers */
  const mfgIds = {
    cadila:  await getOrCreateOrgEntity('manufacturers', 'Cadila Pharmaceuticals',                    'CADILA',  { country_of_origin: 'India' }),
    epharm:  await getOrCreateOrgEntity('manufacturers', 'Ethiopian Pharmaceuticals (EPHARM)',         'EPHARM',  { country_of_origin: 'Ethiopia' }),
    sanofi:  await getOrCreateOrgEntity('manufacturers', 'Sanofi-Aventis',                           'SANOFI',  { country_of_origin: 'France' }),
    pfizer:  await getOrCreateOrgEntity('manufacturers', 'Pfizer Inc.',                              'PFIZER',  { country_of_origin: 'USA' }),
    gsk:     await getOrCreateOrgEntity('manufacturers', 'GlaxoSmithKline (GSK)',                    'GSK',     { country_of_origin: 'UK' }),
    cipla:   await getOrCreateOrgEntity('manufacturers', 'Cipla Ltd.',                               'CIPLA',   { country_of_origin: 'India' }),
    novartis:await getOrCreateOrgEntity('manufacturers', 'Novartis AG',                             'NOVARTIS',{ country_of_origin: 'Switzerland' }),
    local:   await getOrCreateOrgEntity('manufacturers', 'Dire Dawa Pharmaceuticals',               'DDPHARMA',{ country_of_origin: 'Ethiopia' }),
  };

  /* Active ingredients */
  const aiIds = {
    para:    await getOrCreateOrgEntity('active_ingredients', 'Paracetamol',          'AI-PARA'),
    amox:    await getOrCreateOrgEntity('active_ingredients', 'Amoxicillin',          'AI-AMOX'),
    clav:    await getOrCreateOrgEntity('active_ingredients', 'Clavulanic Acid',      'AI-CLAV'),
    cetir:   await getOrCreateOrgEntity('active_ingredients', 'Cetirizine HCl',       'AI-CETIR'),
    omep:    await getOrCreateOrgEntity('active_ingredients', 'Omeprazole',           'AI-OMEP'),
    azith:   await getOrCreateOrgEntity('active_ingredients', 'Azithromycin',         'AI-AZITH'),
    insGlar: await getOrCreateOrgEntity('active_ingredients', 'Insulin Glargine',     'AI-INGLAR'),
    amlod:   await getOrCreateOrgEntity('active_ingredients', 'Amlodipine Besylate',  'AI-AMLOD'),
    metform: await getOrCreateOrgEntity('active_ingredients', 'Metformin HCl',        'AI-METF'),
    ibup:    await getOrCreateOrgEntity('active_ingredients', 'Ibuprofen',            'AI-IBUP'),
    salb:    await getOrCreateOrgEntity('active_ingredients', 'Salbutamol',           'AI-SALB'),
    metro:   await getOrCreateOrgEntity('active_ingredients', 'Metronidazole',        'AI-METRO'),
  };

  /* Units */
  const unitIds = {
    tab:   await getOrCreateOrgEntity('units', 'Tablet',   'TAB'),
    cap:   await getOrCreateOrgEntity('units', 'Capsule',  'CAP'),
    btl:   await getOrCreateOrgEntity('units', 'Bottle',   'BTL'),
    vial:  await getOrCreateOrgEntity('units', 'Vial',     'VIAL'),
    box:   await getOrCreateOrgEntity('units', 'Box',      'BOX'),
    sach:  await getOrCreateOrgEntity('units', 'Sachet',   'SACH'),
    pcs:   await getOrCreateOrgEntity('units', 'Piece',    'PCS'),
    strip: await getOrCreateOrgEntity('units', 'Strip',    'STP'),
  };

  console.log('[seed-real-data] Master data done');

  /* ═══════════════════════════════════════════════════════════════════════
     3. PRODUCTS (20 medicines)
  ═══════════════════════════════════════════════════════════════════════ */
  console.log('[seed-real-data] Creating products...');

  const productDefs = [
    // ─── OTC / Fast Moving ────────────────────────────────────────────────
    {
      code: 'PARA-500', barcode: '6991234000001', name: 'Paracetamol 500mg Tab',
      classification: 'otc', price: 2.50, unitId: unitIds.tab,
      brand: brandIds.panadol, generic: genericIds.paracetamol,
      df: dfIds.tab, route: routeIds.oral, cat: catIds.analg, tc: tcIds.pain,
      mfg: mfgIds.cadila, min: 200, max: 2000, reorder: 300,
      storage: 'normal', loc: locAisle1,
      ai: [{ id: aiIds.para, strength: '500mg' }],
    },
    {
      code: 'IBUP-400', barcode: '6991234000002', name: 'Ibuprofen 400mg Tab',
      classification: 'otc', price: 3.00, unitId: unitIds.tab,
      brand: brandIds.brufen, generic: genericIds.ibuprofen,
      df: dfIds.tab, route: routeIds.oral, cat: catIds.analg, tc: tcIds.pain,
      mfg: mfgIds.cipla, min: 100, max: 1000, reorder: 150,
      storage: 'normal', loc: locAisle1,
      ai: [{ id: aiIds.ibup, strength: '400mg' }],
    },
    {
      code: 'CETIR-10', barcode: '6991234000003', name: 'Cetirizine 10mg Tab',
      classification: 'otc', price: 4.00, unitId: unitIds.tab,
      brand: brandIds.zyrtec, generic: genericIds.cetirizine,
      df: dfIds.tab, route: routeIds.oral, cat: catIds.antih, tc: tcIds.allergy,
      mfg: mfgIds.gsk, min: 50, max: 500, reorder: 80,
      storage: 'normal', loc: locAisle1,
      ai: [{ id: aiIds.cetir, strength: '10mg' }],
    },
    {
      code: 'PARA-SYR', barcode: '6991234000004', name: 'Paracetamol 125mg/5ml Syrup',
      classification: 'otc', price: 25.00, unitId: unitIds.btl,
      brand: brandIds.panadol, generic: genericIds.paracetamol,
      df: dfIds.syr, route: routeIds.oral, cat: catIds.analg, tc: tcIds.pain,
      mfg: mfgIds.epharm, min: 30, max: 300, reorder: 50,
      storage: 'normal', loc: locAisle1,
      ai: [{ id: aiIds.para, strength: '125mg/5ml' }],
    },
    {
      code: 'ORS-SACH', barcode: '6991234000005', name: 'ORS Sachet 20.5g',
      classification: 'otc', price: 3.50, unitId: unitIds.sach,
      brand: brandIds.ors, generic: genericIds.oralRehydration,
      df: dfIds.sach, route: routeIds.oral, cat: catIds.otc, tc: tcIds.infDis,
      mfg: mfgIds.epharm, min: 100, max: 1000, reorder: 200,
      storage: 'normal', loc: locAisle1,
      ai: [],
    },
    // ─── Prescription / Antibiotics ───────────────────────────────────────
    {
      code: 'AMOX-250', barcode: '6991234000006', name: 'Amoxicillin 250mg Cap',
      classification: 'prescription', price: 6.00, unitId: unitIds.cap,
      brand: brandIds.amoxil, generic: genericIds.amoxicillin,
      df: dfIds.cap, route: routeIds.oral, cat: catIds.antib, tc: tcIds.infDis,
      mfg: mfgIds.epharm, min: 100, max: 1000, reorder: 150,
      storage: 'normal', loc: locAisle2,
      ai: [{ id: aiIds.amox, strength: '250mg' }],
    },
    {
      code: 'AMOX-500', barcode: '6991234000007', name: 'Amoxicillin 500mg Cap',
      classification: 'prescription', price: 10.00, unitId: unitIds.cap,
      brand: brandIds.amoxil, generic: genericIds.amoxicillin,
      df: dfIds.cap, route: routeIds.oral, cat: catIds.antib, tc: tcIds.infDis,
      mfg: mfgIds.cadila, min: 80, max: 800, reorder: 120,
      storage: 'normal', loc: locAisle2,
      ai: [{ id: aiIds.amox, strength: '500mg' }],
    },
    {
      code: 'AUGM-625', barcode: '6991234000008', name: 'Amoxicillin+Clavulanate 625mg Tab',
      classification: 'prescription', price: 32.00, unitId: unitIds.tab,
      brand: brandIds.augmentin, generic: genericIds.amoxiclav,
      df: dfIds.tab, route: routeIds.oral, cat: catIds.antib, tc: tcIds.infDis,
      mfg: mfgIds.gsk, min: 40, max: 400, reorder: 60,
      storage: 'normal', loc: locAisle2,
      ai: [{ id: aiIds.amox, strength: '500mg' }, { id: aiIds.clav, strength: '125mg' }],
    },
    {
      code: 'AZITH-500', barcode: '6991234000009', name: 'Azithromycin 500mg Tab',
      classification: 'prescription', price: 28.00, unitId: unitIds.tab,
      brand: brandIds.zithromax, generic: genericIds.azithromycin,
      df: dfIds.tab, route: routeIds.oral, cat: catIds.antib, tc: tcIds.infDis,
      mfg: mfgIds.pfizer, min: 30, max: 300, reorder: 50,
      storage: 'normal', loc: locAisle2,
      ai: [{ id: aiIds.azith, strength: '500mg' }],
    },
    {
      code: 'METRO-400', barcode: '6991234000010', name: 'Metronidazole 400mg Tab',
      classification: 'prescription', price: 4.50, unitId: unitIds.tab,
      brand: brandIds.flagyl, generic: genericIds.metronidazole,
      df: dfIds.tab, route: routeIds.oral, cat: catIds.antib, tc: tcIds.infDis,
      mfg: mfgIds.epharm, min: 60, max: 600, reorder: 100,
      storage: 'normal', loc: locAisle2,
      ai: [{ id: aiIds.metro, strength: '400mg' }],
    },
    // ─── Gastrointestinal ─────────────────────────────────────────────────
    {
      code: 'OMEP-20', barcode: '6991234000011', name: 'Omeprazole 20mg Cap',
      classification: 'prescription', price: 8.00, unitId: unitIds.cap,
      brand: brandIds.prilosec, generic: genericIds.omeprazole,
      df: dfIds.cap, route: routeIds.oral, cat: catIds.gastro, tc: tcIds.acid,
      mfg: mfgIds.cadila, min: 50, max: 500, reorder: 80,
      storage: 'normal', loc: locAisle2,
      ai: [{ id: aiIds.omep, strength: '20mg' }],
    },
    // ─── Cardiovascular ───────────────────────────────────────────────────
    {
      code: 'AMLOD-5', barcode: '6991234000012', name: 'Amlodipine 5mg Tab',
      classification: 'prescription', price: 5.00, unitId: unitIds.tab,
      brand: brandIds.norvasc, generic: genericIds.amlodipine,
      df: dfIds.tab, route: routeIds.oral, cat: catIds.cardio, tc: tcIds.hyper,
      mfg: mfgIds.pfizer, min: 50, max: 500, reorder: 80,
      storage: 'normal', loc: locAisle2,
      ai: [{ id: aiIds.amlod, strength: '5mg' }],
    },
    {
      code: 'AMLOD-10', barcode: '6991234000013', name: 'Amlodipine 10mg Tab',
      classification: 'prescription', price: 8.00, unitId: unitIds.tab,
      brand: brandIds.norvasc, generic: genericIds.amlodipine,
      df: dfIds.tab, route: routeIds.oral, cat: catIds.cardio, tc: tcIds.hyper,
      mfg: mfgIds.novartis, min: 40, max: 400, reorder: 60,
      storage: 'normal', loc: locAisle2,
      ai: [{ id: aiIds.amlod, strength: '10mg' }],
    },
    // ─── Diabetes ─────────────────────────────────────────────────────────
    {
      code: 'METF-500', barcode: '6991234000014', name: 'Metformin 500mg Tab',
      classification: 'prescription', price: 4.00, unitId: unitIds.tab,
      brand: brandIds.metformin, generic: genericIds.metforminGen,
      df: dfIds.tab, route: routeIds.oral, cat: catIds.endo, tc: tcIds.diab,
      mfg: mfgIds.cipla, min: 60, max: 600, reorder: 100,
      storage: 'normal', loc: locAisle2,
      ai: [{ id: aiIds.metform, strength: '500mg' }],
    },
    {
      code: 'INS-GLAR', barcode: '6991234000015', name: 'Insulin Glargine 100IU/mL Vial',
      classification: 'prescription', price: 650.00, unitId: unitIds.vial,
      brand: brandIds.lantus, generic: genericIds.insulinGlar,
      df: dfIds.inj, route: routeIds.sc, cat: catIds.endo, tc: tcIds.diab,
      mfg: mfgIds.sanofi, min: 10, max: 60, reorder: 15,
      storage: 'refrigerated', loc: locCold,
      ai: [{ id: aiIds.insGlar, strength: '100IU/mL' }],
    },
    // ─── Respiratory ──────────────────────────────────────────────────────
    {
      code: 'SALB-INH', barcode: '6991234000016', name: 'Salbutamol 100mcg/dose Inhaler',
      classification: 'prescription', price: 95.00, unitId: unitIds.pcs,
      brand: brandIds.ventolin, generic: genericIds.salbutamol,
      df: dfIds.inh, route: routeIds.inhaled, cat: catIds.resp, tc: tcIds.respDis,
      mfg: mfgIds.gsk, min: 10, max: 100, reorder: 15,
      storage: 'normal', loc: locAisle2,
      ai: [{ id: aiIds.salb, strength: '100mcg/dose' }],
    },
    // ─── Vitamins / Supplements ───────────────────────────────────────────
    {
      code: 'MULTIVIT', barcode: '6991234000017', name: 'Multivitamin + Minerals Tab',
      classification: 'otc', price: 12.00, unitId: unitIds.tab,
      brand: brandIds.vitamin, generic: genericIds.multivitamin,
      df: dfIds.tab, route: routeIds.oral, cat: catIds.vit, tc: tcIds.pain,
      mfg: mfgIds.local, min: 50, max: 500, reorder: 80,
      storage: 'normal', loc: locAisle1,
      ai: [],
    },
    // ─── Paediatric ───────────────────────────────────────────────────────
    {
      code: 'AMOX-SUSP', barcode: '6991234000018', name: 'Amoxicillin 125mg/5mL Suspension',
      classification: 'prescription', price: 45.00, unitId: unitIds.btl,
      brand: brandIds.amoxil, generic: genericIds.amoxicillin,
      df: dfIds.susp, route: routeIds.oral, cat: catIds.antib, tc: tcIds.infDis,
      mfg: mfgIds.epharm, min: 20, max: 200, reorder: 30,
      storage: 'normal', loc: locAisle2,
      ai: [{ id: aiIds.amox, strength: '125mg/5mL' }],
    },
    // ─── Narcotics / Controlled ───────────────────────────────────────────
    {
      code: 'CODEINO', barcode: '6991234000019', name: 'Codeine Phosphate 30mg Tab',
      classification: 'prescription', price: 18.00, unitId: unitIds.tab,
      brand: brandIds.panadol, generic: genericIds.paracetamol,
      df: dfIds.tab, route: routeIds.oral, cat: catIds.analg, tc: tcIds.pain,
      mfg: mfgIds.cadila, min: 10, max: 100, reorder: 15,
      storage: 'normal', loc: locNarc,
      ai: [],
      controlled: 'controlled',
    },
    {
      code: 'COTRI-480', barcode: '6991234000020', name: 'Cotrimoxazole 480mg Tab',
      classification: 'prescription', price: 3.00, unitId: unitIds.tab,
      brand: brandIds.cotrimox, generic: genericIds.cotrimoxazole,
      df: dfIds.tab, route: routeIds.oral, cat: catIds.antib, tc: tcIds.infDis,
      mfg: mfgIds.epharm, min: 80, max: 800, reorder: 120,
      storage: 'normal', loc: locAisle2,
      ai: [],
    },
  ];

  /* Insert products and their product_units rows */
  const productMap = {}; // code → { id, unitId, price, loc }
  for (const p of productDefs) {
    const [[existing]] = await pool.query(
      'SELECT id FROM products WHERE organization_id = ? AND code = ? LIMIT 1', [orgId, p.code]
    );
    let prodId;
    if (existing) {
      prodId = existing.id;
    } else {
      const [r] = await pool.query(
        `INSERT INTO products
           (organization_id, code, barcode, name, prescription_classification, controlled_classification,
            storage_requirement, selling_price, brand_id, generic_id, dosage_form_id, route_id,
            category_id, therapeutic_category_id, manufacturer_id, min_stock_level, max_stock_level,
            reorder_level, status)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'active')`,
        [
          orgId, p.code, p.barcode, p.name, p.classification,
          p.controlled || 'none', p.storage, p.price,
          p.brand, p.generic, p.df, p.route, p.cat, p.tc, p.mfg,
          p.min, p.max, p.reorder,
        ]
      );
      prodId = r.insertId;

      /* product_units */
      await pool.query(
        'INSERT IGNORE INTO product_units (product_id, unit_id, is_base_unit, is_selling_unit, is_purchase_unit) VALUES (?,?,1,1,1)',
        [prodId, p.unitId]
      );

      /* product_active_ingredients */
      for (const ai of p.ai) {
        await pool.query(
          'INSERT IGNORE INTO product_active_ingredients (product_id, active_ingredient_id, strength) VALUES (?,?,?)',
          [prodId, ai.id, ai.strength]
        );
      }
    }
    productMap[p.code] = { id: prodId, unitId: p.unitId, price: p.price, loc: p.loc };
  }
  console.log(`[seed-real-data] Created/verified ${productDefs.length} products`);

  /* ═══════════════════════════════════════════════════════════════════════
     4. SUPPLIERS
  ═══════════════════════════════════════════════════════════════════════ */
  console.log('[seed-real-data] Creating suppliers...');

  async function getOrCreateSupplier(code, name, country, payTerms) {
    const [[row]] = await pool.query('SELECT id FROM suppliers WHERE organization_id = ? AND code = ? LIMIT 1', [orgId, code]);
    if (row) return row.id;
    const [r] = await pool.query(
      `INSERT INTO suppliers (organization_id, code, name, contact_person, telephone, email, address, country,
         payment_terms, lead_time_days, preferred_currency, status)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,'active')`,
      [orgId, code, name, 'Dr. ' + name.split(' ')[0], '0911' + rand(100000, 999999),
       code.toLowerCase() + '@pharma.et', 'Addis Ababa, Ethiopia',
       country, payTerms, rand(3, 14), 'ETB']
    );
    return r.insertId;
  }

  const supplierIds = {
    meds:   await getOrCreateSupplier('MEDPHARM', 'MedPharm Ethiopia PLC',       'Ethiopia', 'net_30'),
    addis:  await getOrCreateSupplier('ADDISMED', 'Addis Pharmaceuticals SC',    'Ethiopia', 'net_15'),
    global: await getOrCreateSupplier('GLOBMED',  'Global Med Importers Ltd.',   'India',    'net_45'),
  };
  console.log('[seed-real-data] Suppliers done');

  /* ═══════════════════════════════════════════════════════════════════════
     5. CUSTOMERS
  ═══════════════════════════════════════════════════════════════════════ */
  console.log('[seed-real-data] Creating customers...');

  const customerDefs = [
    { code: 'WALKIN',    name: 'Walk-in Cash Customer',          type: 'individual',  credit: 0 },
    { code: 'KOMH001',   name: 'Kombolcha General Hospital',     type: 'institution', credit: 50000 },
    { code: 'DEBREBRHAN',name: 'Debre Birhan Referral Hospital', type: 'institution', credit: 30000 },
    { code: 'HAKIM-PHARM',name: 'Hakim Pharmacy Chain',         type: 'business',    credit: 20000 },
    { code: 'FANA-CLIN', name: 'Fana Clinic',                   type: 'business',    credit: 10000 },
    { code: 'ASTEWAY',   name: 'Asteway Insurance',             type: 'institution', credit: 15000 },
    ...Array.from({ length: 9 }, (_, i) => ({
      code: `IND-${1001 + i}`,
      name: ['Almaz Girma','Tesfaye Kebede','Maryam Ali','Henok Mekonnen',
             'Selamawit Haile','Abebe Negash','Tigist Worku','Dawit Tadesse','Rahel Bekele'][i],
      type: 'individual',
      credit: rand(0, 2) === 0 ? rand(1000, 5000) : 0,
    })),
  ];

  const custMap = {};
  for (const c of customerDefs) {
    const [[row]] = await pool.query('SELECT id FROM customers WHERE organization_id = ? AND code = ? LIMIT 1', [orgId, c.code]);
    if (row) { custMap[c.code] = row.id; continue; }
    const [r] = await pool.query(
      `INSERT INTO customers (organization_id, code, name, customer_type, telephone, credit_limit, status)
       VALUES (?,?,?,?,?,?,'active')`,
      [orgId, c.code, c.name, c.type, '0911' + rand(100000, 999999), c.credit]
    );
    custMap[c.code] = r.insertId;
  }
  console.log('[seed-real-data] Customers done');

  /* ═══════════════════════════════════════════════════════════════════════
     6. PURCHASE ORDERS → GOODS RECEIPTS → INVENTORY
     Six POs covering different product groups, spread over last 5 months.
  ═══════════════════════════════════════════════════════════════════════ */
  console.log('[seed-real-data] Creating purchase orders and goods receipts...');

  const procurementId = userIds.PROCUREMENT_OFFICER;
  const managerId     = userIds.BRANCH_MANAGER;
  const storekeeepId  = userIds.STOREKEEPER;

  /**
   * Full PO → approve → GRN → complete pipeline in a single call.
   * Accepts an array of lines: { code, qty, unitCost }
   */
  async function createPoAndReceive(poNum, supplierId, orderDate, lines) {
    /* Skip if PO already exists (idempotency) */
    const [[existingPo]] = await pool.query(
      'SELECT id FROM purchase_orders WHERE organization_id = ? AND po_number = ? LIMIT 1', [orgId, poNum]
    );
    if (existingPo) {
      /* Still return batch/inventory info from the existing GRN */
      return;
    }

    /* 1. Create PO */
    const totalAmt = lines.reduce((s, l) => s + l.qty * l.unitCost, 0);
    const [poRes] = await pool.query(
      `INSERT INTO purchase_orders
         (organization_id, branch_id, po_number, order_date, expected_delivery_date, status,
          total_amount, currency, created_by, supplier_id)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [orgId, branchId, poNum, orderDate, orderDate,
       'approved', totalAmt, 'ETB', procurementId, supplierId]
    );
    const poId = poRes.insertId;

    /* 2. PO lines */
    for (const l of lines) {
      const p = productMap[l.code];
      if (!p) continue;
      await pool.query(
        `INSERT INTO purchase_order_lines
           (purchase_order_id, product_id, unit_id, ordered_quantity, unit_price, line_total)
         VALUES (?,?,?,?,?,?)`,
        [poId, p.id, p.unitId, l.qty, l.unitCost, l.qty * l.unitCost]
      );
    }

    /* 3. Goods receipt */
    const grnNum = poNum.replace('PO-', 'GRN-');
    const [grnRes] = await pool.query(
      `INSERT INTO goods_receipts
         (organization_id, branch_id, warehouse_id, purchase_order_id, receipt_number,
          receipt_date, status, received_by)
       VALUES (?,?,?,?,?,?,?,?)`,
      [orgId, branchId, whId, poId, grnNum, orderDate, 'completed', storekeeepId]
    );
    const grnId = grnRes.insertId;

    /* Fetch the PO line IDs we just created — needed as FK for GRN lines */
    const [poLineRows] = await pool.query(
      'SELECT id, product_id FROM purchase_order_lines WHERE purchase_order_id = ? ORDER BY id',
      [poId]
    );
    const poLineMap = {}; // product_id → po_line_id
    for (const row of poLineRows) poLineMap[row.product_id] = row.id;

    /* 4. GRN lines + batches + inventory (the core stock increment) */
    for (const l of lines) {
      const p = productMap[l.code];
      if (!p) continue;

      const batchNum = `${l.code}-${orderDate.replace(/-/g, '')}-${rand(100, 999)}`;
      const expiryDate = daysFromNow(rand(180, 540));

      /* Batch */
      let [[bRow]] = await pool.query(
        'SELECT id FROM batches WHERE organization_id = ? AND product_id = ? AND batch_number = ? LIMIT 1',
        [orgId, p.id, batchNum]
      );
      let batchId;
      if (bRow) {
        batchId = bRow.id;
      } else {
        const [br] = await pool.query(
          `INSERT INTO batches (organization_id, product_id, batch_number, expiry_date, status)
           VALUES (?,?,?,?,'active')`,
          [orgId, p.id, batchNum, expiryDate]
        );
        batchId = br.insertId;
      }

      const poLineId = poLineMap[p.id];

      /* GRN line — exact columns from migration 013 and goodsReceiptService.js */
      await pool.query(
        `INSERT INTO goods_receipt_lines
           (goods_receipt_id, purchase_order_line_id, product_id, unit_id,
            ordered_quantity, received_quantity, batch_number, expiry_date,
            storage_location_id)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        [grnId, poLineId, p.id, p.unitId, l.qty, l.qty, batchNum, expiryDate, p.loc]
      );

      /* Inventory row */
      const [[invRow]] = await pool.query(
        `SELECT id FROM inventory
         WHERE organization_id = ? AND branch_id = ? AND warehouse_id = ?
           AND product_id = ? AND batch_id = ? AND status = 'available' LIMIT 1`,
        [orgId, branchId, whId, p.id, batchId]
      );
      if (!invRow) {
        await pool.query(
          `INSERT INTO inventory
             (organization_id, branch_id, warehouse_id, storage_location_id,
              product_id, batch_id, unit_id, status, quantity)
           VALUES (?,?,?,?,?,?,?,'available',?)`,
          [orgId, branchId, whId, p.loc, p.id, batchId, p.unitId, l.qty]
        );
      } else {
        await pool.query(
          'UPDATE inventory SET quantity = quantity + ? WHERE id = ?', [l.qty, invRow.id]
        );
      }

      /* Stock movement */
      await pool.query(
        `INSERT INTO stock_movements
           (organization_id, branch_id, warehouse_id, storage_location_id,
            product_id, batch_id, unit_id, movement_type, quantity_delta,
            reference_type, reference_id, created_by)
         VALUES (?,?,?,?,?,?,?,'purchase_receipt',?,?,?,?)`,
        [orgId, branchId, whId, p.loc,
         p.id, batchId, p.unitId, l.qty,
         'goods_receipt', grnId, storekeeepId]
      );
    }
  }

  /* Six purchase orders spread over 5 months */
  await createPoAndReceive('PO-2026-0501', supplierIds.meds,   daysFromNow(-150), [
    { code: 'PARA-500', qty: 1000, unitCost: 1.80 },
    { code: 'IBUP-400', qty: 500,  unitCost: 2.20 },
    { code: 'CETIR-10', qty: 300,  unitCost: 3.00 },
    { code: 'ORS-SACH', qty: 500,  unitCost: 2.50 },
    { code: 'MULTIVIT', qty: 200,  unitCost: 9.00 },
  ]);

  await createPoAndReceive('PO-2026-0502', supplierIds.addis,  daysFromNow(-130), [
    { code: 'AMOX-250', qty: 600,  unitCost: 4.00 },
    { code: 'AMOX-500', qty: 400,  unitCost: 7.50 },
    { code: 'METRO-400',qty: 300,  unitCost: 3.00 },
    { code: 'COTRI-480',qty: 400,  unitCost: 2.00 },
    { code: 'AMOX-SUSP',qty: 100,  unitCost: 32.00 },
  ]);

  await createPoAndReceive('PO-2026-0503', supplierIds.global, daysFromNow(-110), [
    { code: 'AZITH-500',qty: 200,  unitCost: 20.00 },
    { code: 'AUGM-625', qty: 150,  unitCost: 24.00 },
    { code: 'OMEP-20',  qty: 300,  unitCost: 5.50 },
    { code: 'AMLOD-5',  qty: 250,  unitCost: 3.50 },
    { code: 'AMLOD-10', qty: 150,  unitCost: 5.80 },
  ]);

  await createPoAndReceive('PO-2026-0504', supplierIds.meds,   daysFromNow(-85), [
    { code: 'METF-500', qty: 400,  unitCost: 2.80 },
    { code: 'INS-GLAR', qty: 30,   unitCost: 480.00 },
    { code: 'SALB-INH', qty: 50,   unitCost: 68.00 },
    { code: 'PARA-SYR', qty: 150,  unitCost: 18.00 },
  ]);

  await createPoAndReceive('PO-2026-0505', supplierIds.addis,  daysFromNow(-55), [
    { code: 'PARA-500', qty: 800,  unitCost: 1.80 },
    { code: 'AMOX-500', qty: 300,  unitCost: 7.50 },
    { code: 'CETIR-10', qty: 200,  unitCost: 3.00 },
    { code: 'MULTIVIT', qty: 150,  unitCost: 9.00 },
    { code: 'ORS-SACH', qty: 400,  unitCost: 2.50 },
  ]);

  await createPoAndReceive('PO-2026-0506', supplierIds.global, daysFromNow(-20), [
    { code: 'AZITH-500',qty: 100,  unitCost: 20.00 },
    { code: 'OMEP-20',  qty: 150,  unitCost: 5.50 },
    { code: 'AMLOD-5',  qty: 150,  unitCost: 3.50 },
    { code: 'METF-500', qty: 200,  unitCost: 2.80 },
    { code: 'CODEINO',  qty: 50,   unitCost: 12.00 },
  ]);

  console.log('[seed-real-data] POs and GRNs done');

  /* ═══════════════════════════════════════════════════════════════════════
     7. NEAR-EXPIRY BATCHES (triggers dashboard alerts)
  ═══════════════════════════════════════════════════════════════════════ */
  async function addNearExpiryBatch(productCode, batchNum, daysLeft, qty) {
    const p = productMap[productCode];
    if (!p) return;
    const [[bRow]] = await pool.query(
      'SELECT id FROM batches WHERE organization_id = ? AND product_id = ? AND batch_number = ? LIMIT 1',
      [orgId, p.id, batchNum]
    );
    let bId;
    if (bRow) { bId = bRow.id; }
    else {
      const [r] = await pool.query(
        "INSERT INTO batches (organization_id, product_id, batch_number, expiry_date, status) VALUES (?,?,?,?,'active')",
        [orgId, p.id, batchNum, daysFromNow(daysLeft)]
      );
      bId = r.insertId;
    }
    const [[inv]] = await pool.query(
      'SELECT id FROM inventory WHERE organization_id = ? AND product_id = ? AND batch_id = ? LIMIT 1',
      [orgId, p.id, bId]
    );
    if (!inv) {
      await pool.query(
        "INSERT INTO inventory (organization_id,branch_id,warehouse_id,storage_location_id,product_id,batch_id,unit_id,status,quantity) VALUES (?,?,?,?,?,?,?,'available',?)",
        [orgId, branchId, whId, p.loc, p.id, bId, p.unitId, qty]
      );
    }
  }

  await addNearExpiryBatch('PARA-500',  'NEAR-EXP-001', 12, 180);  // 12 days — critical
  await addNearExpiryBatch('AMOX-500',  'NEAR-EXP-002', 28, 95);   // 28 days — warning
  await addNearExpiryBatch('METRO-400', 'NEAR-EXP-003', 55, 60);   // 55 days — caution
  await addNearExpiryBatch('CETIR-10',  'NEAR-EXP-004', 82, 40);   // 82 days — monitor

  /* ═══════════════════════════════════════════════════════════════════════
     8. SALES TRANSACTIONS — ~90 sales over 180 days
     We insert completed sales with paid_amount = total_amount directly
     (bypassing the full service layer since we want clean historical data).
  ═══════════════════════════════════════════════════════════════════════ */
  console.log('[seed-real-data] Creating sales transactions...');

  const cashierId = userIds.CASHIER;

  /* Template sales: different product combos, quantities, amounts */
  const saleBundles = [
    // OTC bundle — 3 items
    [
      { code: 'PARA-500', qty: 10, disc: 0 },
      { code: 'CETIR-10', qty: 5,  disc: 0 },
      { code: 'ORS-SACH', qty: 3,  disc: 0 },
    ],
    // Acute infection bundle
    [
      { code: 'AMOX-500', qty: 10, disc: 0 },
      { code: 'METRO-400',qty: 10, disc: 0 },
      { code: 'ORS-SACH', qty: 5,  disc: 0 },
    ],
    // Chronic disease refill
    [
      { code: 'METF-500', qty: 30, disc: 0 },
      { code: 'AMLOD-5',  qty: 30, disc: 0 },
    ],
    // Single product OTC
    [{ code: 'IBUP-400', qty: 10, disc: 0 }],
    // Hospital bulk (larger quantity, small discount)
    [
      { code: 'AMOX-250', qty: 100, disc: 0 },
      { code: 'COTRI-480',qty: 50,  disc: 0 },
      { code: 'PARA-500', qty: 200, disc: 50 },
    ],
    // Insulin + Metformin combo
    [
      { code: 'INS-GLAR', qty: 2,  disc: 0 },
      { code: 'METF-500', qty: 60, disc: 0 },
    ],
    // Respiratory
    [
      { code: 'SALB-INH', qty: 2, disc: 0 },
      { code: 'AMOX-500', qty: 10, disc: 0 },
    ],
    // Vitamins
    [
      { code: 'MULTIVIT', qty: 30, disc: 0 },
      { code: 'PARA-500', qty: 20, disc: 0 },
    ],
    // Augmentin + GI
    [
      { code: 'AUGM-625', qty: 7,  disc: 0 },
      { code: 'OMEP-20',  qty: 14, disc: 0 },
    ],
    // Azithromycin course
    [{ code: 'AZITH-500', qty: 3, disc: 0 }],
  ];

  const customerCodes = Object.keys(custMap);

  let salesCreated = 0;
  for (let day = 180; day >= 1; day--) {
    /* 0–3 sales per day */
    const salesThisDay = rand(0, 3);
    for (let s = 0; s < salesThisDay; s++) {
      const bundle = saleBundles[rand(0, saleBundles.length - 1)];
      const custCode = customerCodes[rand(0, customerCodes.length - 1)];
      const custId   = custMap[custCode];
      const saleDate = randomPastDatetime(day, day - 1);
      const saleNum  = nextNum('SALE');

      /* Calculate totals from actual selling prices */
      let subtotal = 0;
      let totalDisc = 0;
      const lineData = [];
      for (const item of bundle) {
        const p = productMap[item.code];
        if (!p) continue;
        const lineSubtotal = p.price * item.qty;
        subtotal  += lineSubtotal;
        totalDisc += item.disc;
        lineData.push({ ...item, productId: p.id, unitId: p.unitId, unitPrice: p.price, lineTotal: lineSubtotal - item.disc });
      }
      if (lineData.length === 0) continue;
      const totalAmount = subtotal - totalDisc;
      if (totalAmount <= 0) continue;

      /* Skip if sale_number already exists */
      const [[existSale]] = await pool.query(
        'SELECT id FROM sales WHERE organization_id = ? AND sale_number = ? LIMIT 1', [orgId, saleNum]
      );
      if (existSale) continue;

      /* Insert sale */
      const [saleRes] = await pool.query(
        `INSERT INTO sales
           (organization_id, branch_id, warehouse_id, customer_id, sale_number, sale_date,
            status, subtotal, discount_amount, total_amount, paid_amount, payment_status, created_by)
         VALUES (?,?,?,?,?,?,'completed',?,?,?,?,?,?)`,
        [orgId, branchId, whId, custId || null, saleNum, saleDate,
         subtotal, totalDisc, totalAmount, totalAmount, 'paid', cashierId]
      );
      const saleId = saleRes.insertId;

      /* Sale lines */
      for (const ld of lineData) {
        await pool.query(
          `INSERT INTO sale_lines (sale_id, product_id, unit_id, quantity, unit_price, discount_amount, line_total)
           VALUES (?,?,?,?,?,?,?)`,
          [saleId, ld.productId, ld.unitId, ld.qty, ld.unitPrice, ld.disc, ld.lineTotal]
        );
      }

      /* Payment record */
      const payNum = saleNum.replace('SALE', 'PAY');
      const method = ['cash', 'card', 'mobile_money', 'bank_transfer'][rand(0, 3)];
      await pool.query(
        `INSERT INTO payments
           (organization_id, branch_id, payment_number, payment_date, payment_method,
            amount, currency, status, customer_id, recorded_by)
         VALUES (?,?,?,?,'${method}',?,'ETB','completed',?,?)`,
        [orgId, branchId, payNum, saleDate, totalAmount, custId || null, cashierId]
      );

      salesCreated++;
    }
  }
  console.log(`[seed-real-data] Created ${salesCreated} sales transactions`);

  /* ═══════════════════════════════════════════════════════════════════════
     9. PATIENTS + PRESCRIPTIONS + DISPENSINGS
  ═══════════════════════════════════════════════════════════════════════ */
  console.log('[seed-real-data] Creating patients and clinical records...');

  const pharmacistId  = userIds.PHARMACIST;
  const technicianId  = userIds.PHARMACY_TECHNICIAN;

  const patientDefs = [
    { num: 'MRN-10001', first: 'Almaz',     last: 'Bekele',   dob: '1980-05-12', gender: 'female', phone: '0911123456', allergies: 'Penicillin', history: 'Hypertension' },
    { num: 'MRN-10002', first: 'Tesfaye',   last: 'Alemu',    dob: '1965-11-30', gender: 'male',   phone: '0922234567', allergies: null, history: 'Type 2 Diabetes' },
    { num: 'MRN-10003', first: 'Maryam',    last: 'Girma',    dob: '1992-03-22', gender: 'female', phone: '0933345678', allergies: null, history: null },
    { num: 'MRN-10004', first: 'Henok',     last: 'Tadesse',  dob: '1975-08-14', gender: 'male',   phone: '0944456789', allergies: 'Sulfonamides', history: 'Asthma' },
    { num: 'MRN-10005', first: 'Selamawit', last: 'Negash',   dob: '1988-01-05', gender: 'female', phone: '0955567890', allergies: null, history: 'Hypertension, Diabetes' },
    { num: 'MRN-10006', first: 'Dawit',     last: 'Haile',    dob: '1950-07-20', gender: 'male',   phone: '0966678901', allergies: null, history: 'Chronic Heart Disease' },
    { num: 'MRN-10007', first: 'Tigist',    last: 'Worku',    dob: '1995-12-10', gender: 'female', phone: '0977789012', allergies: null, history: null },
    { num: 'MRN-10008', first: 'Abebe',     last: 'Kebede',   dob: '1970-04-18', gender: 'male',   phone: '0988890123', allergies: 'Aspirin', history: 'COPD' },
    { num: 'MRN-10009', first: 'Rahel',     last: 'Desta',    dob: '1983-09-25', gender: 'female', phone: '0999901234', allergies: null, history: 'Iron Deficiency Anaemia' },
    { num: 'MRN-10010', first: 'Yohannes',  last: 'Tekle',    dob: '1960-06-08', gender: 'male',   phone: '0911012345', allergies: null, history: 'Type 2 Diabetes, Hypertension' },
    { num: 'MRN-10011', first: 'Birtukan',  last: 'Lema',     dob: '2000-02-14', gender: 'female', phone: '0922123450', allergies: 'Codeine', history: null },
    { num: 'MRN-10012', first: 'Muluken',   last: 'Assefa',   dob: '1945-10-30', gender: 'male',   phone: '0933234561', allergies: null, history: 'Hypertension, Diabetes, Asthma' },
  ];

  const patientIds = {};
  for (const pt of patientDefs) {
    const [[row]] = await pool.query(
      'SELECT id FROM patients WHERE organization_id = ? AND patient_number = ? LIMIT 1', [orgId, pt.num]
    );
    if (row) { patientIds[pt.num] = row.id; continue; }
    const [r] = await pool.query(
      `INSERT INTO patients
         (organization_id, patient_number, first_name, last_name,
          date_of_birth, gender, phone,
          allergies, medical_history, status)
       VALUES (?,?,?,?,?,?,?,?,?,'active')`,
      [orgId, pt.num, pt.first, pt.last, pt.dob, pt.gender, pt.phone, pt.allergies, pt.history]
    );
    patientIds[pt.num] = r.insertId;
  }

  /* Prescribers */
  async function getOrCreatePrescriber(licNum, name, qualification, workplace) {
    const [[row]] = await pool.query(
      'SELECT id FROM prescribers WHERE organization_id = ? AND license_number = ? LIMIT 1', [orgId, licNum]
    );
    if (row) return row.id;
    /* prescriber_number is UNIQUE per org — derive from license number */
    const prescrNum = `PRESC-${licNum.replace(/[^A-Z0-9]/gi, '').slice(-8)}`;
    const [r] = await pool.query(
      `INSERT INTO prescribers
         (organization_id, prescriber_number, name, license_number,
          specialty, workplace, status)
       VALUES (?,?,?,?,?,?,'active')`,
      [orgId, prescrNum, name, licNum, qualification, workplace]
    );
    return r.insertId;
  }

  const prescriberId1 = await getOrCreatePrescriber('ETH-MED-01234', 'Dr. Biruk Alemayehu', 'MD, Internist', 'Kombolcha General Hospital');
  const prescriberId2 = await getOrCreatePrescriber('ETH-MED-05678', 'Dr. Yeshi Mekonnen',  'MD, GP',        'Kombolcha Health Center');
  const prescriberId3 = await getOrCreatePrescriber('ETH-MED-09012', 'Dr. Samuel Girma',    'MD, Endocrinologist', 'Dessie Referral Hospital');

  /* 8 Prescriptions */
  const rxDefs = [
    {
      rxNum: 'RX-2026-0001', patNum: 'MRN-10001', prescrId: prescriberId2,
      date: daysFromNow(-45), expiry: daysFromNow(315),
      diagnosis: 'Community-acquired pneumonia',
      status: 'fully_dispensed',
      lines: [
        { code: 'AZITH-500', qty: 3, dosage: '500mg once daily', freq: 'OD', dur: 3 },
        { code: 'PARA-500',  qty: 10, dosage: '500mg as needed', freq: 'PRN', dur: 5 },
      ],
    },
    {
      rxNum: 'RX-2026-0002', patNum: 'MRN-10002', prescrId: prescriberId3,
      date: daysFromNow(-38), expiry: daysFromNow(322),
      diagnosis: 'Type 2 Diabetes Mellitus — routine review',
      status: 'fully_dispensed',
      lines: [
        { code: 'METF-500',  qty: 60, dosage: '500mg twice daily', freq: 'BD', dur: 30 },
        { code: 'INS-GLAR',  qty: 1,  dosage: '20IU at bedtime',   freq: 'QHS', dur: 30 },
      ],
    },
    {
      rxNum: 'RX-2026-0003', patNum: 'MRN-10004', prescrId: prescriberId1,
      date: daysFromNow(-30), expiry: daysFromNow(330),
      diagnosis: 'Acute exacerbation of asthma',
      status: 'fully_dispensed',
      lines: [
        { code: 'SALB-INH', qty: 1,  dosage: '2 puffs every 4-6h', freq: 'PRN', dur: 14 },
        { code: 'AMOX-500', qty: 14, dosage: '500mg thrice daily', freq: 'TDS', dur: 7 },
      ],
    },
    {
      rxNum: 'RX-2026-0004', patNum: 'MRN-10005', prescrId: prescriberId3,
      date: daysFromNow(-25), expiry: daysFromNow(335),
      diagnosis: 'Hypertension + Diabetes co-management',
      status: 'partially_dispensed',
      lines: [
        { code: 'AMLOD-10', qty: 30, dosage: '10mg once daily', freq: 'OD', dur: 30 },
        { code: 'METF-500', qty: 60, dosage: '500mg twice daily', freq: 'BD', dur: 30 },
      ],
    },
    {
      rxNum: 'RX-2026-0005', patNum: 'MRN-10007', prescrId: prescriberId2,
      date: daysFromNow(-15), expiry: daysFromNow(345),
      diagnosis: 'Acute gastroenteritis with H.pylori suspected',
      status: 'validated',
      lines: [
        { code: 'AUGM-625', qty: 14, dosage: '625mg twice daily',  freq: 'BD', dur: 7 },
        { code: 'OMEP-20',  qty: 14, dosage: '20mg before meals',  freq: 'BD', dur: 7 },
        { code: 'METRO-400',qty: 21, dosage: '400mg thrice daily', freq: 'TDS', dur: 7 },
      ],
    },
    {
      rxNum: 'RX-2026-0006', patNum: 'MRN-10010', prescrId: prescriberId3,
      date: daysFromNow(-10), expiry: daysFromNow(350),
      diagnosis: 'Diabetes + Hypertension follow-up',
      status: 'validated',
      lines: [
        { code: 'METF-500', qty: 60, dosage: '500mg twice daily', freq: 'BD', dur: 30 },
        { code: 'AMLOD-5',  qty: 30, dosage: '5mg once daily',    freq: 'OD', dur: 30 },
      ],
    },
    {
      rxNum: 'RX-2026-0007', patNum: 'MRN-10012', prescrId: prescriberId1,
      date: daysFromNow(-5), expiry: daysFromNow(355),
      diagnosis: 'Acute respiratory infection + acid reflux',
      status: 'draft',
      lines: [
        { code: 'AZITH-500', qty: 3,  dosage: '500mg once daily', freq: 'OD', dur: 3 },
        { code: 'OMEP-20',   qty: 14, dosage: '20mg daily',       freq: 'OD', dur: 14 },
      ],
    },
    {
      rxNum: 'RX-2026-0008', patNum: 'MRN-10009', prescrId: prescriberId2,
      date: daysFromNow(-3), expiry: daysFromNow(357),
      diagnosis: 'Urinary tract infection',
      status: 'validated',
      lines: [
        { code: 'COTRI-480', qty: 14, dosage: '480mg twice daily', freq: 'BD', dur: 7 },
        { code: 'PARA-500',  qty: 10, dosage: '500mg as needed',   freq: 'PRN', dur: 5 },
      ],
    },
  ];

  const rxIds = {};
  for (const rx of rxDefs) {
    const [[existing]] = await pool.query(
      'SELECT id FROM prescriptions WHERE organization_id = ? AND prescription_number = ? LIMIT 1',
      [orgId, rx.rxNum]
    );
    if (existing) { rxIds[rx.rxNum] = existing.id; continue; }

    const [rxRes] = await pool.query(
      `INSERT INTO prescriptions
         (organization_id, branch_id, patient_id, prescriber_id, prescription_number,
          prescription_date, expiry_date, diagnosis, status,
          validated_by, validated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [
        orgId, branchId,
        patientIds[rx.patNum], rx.prescrId, rx.rxNum,
        rx.date, rx.expiry, rx.diagnosis,
        rx.status,
        ['validated', 'fully_dispensed', 'partially_dispensed'].includes(rx.status) ? pharmacistId : null,
        ['validated', 'fully_dispensed', 'partially_dispensed'].includes(rx.status) ? rx.date : null,
      ]
    );
    rxIds[rx.rxNum] = rxRes.insertId;

    for (const line of rx.lines) {
      const p = productMap[line.code];
      if (!p) continue;
      await pool.query(
        `INSERT INTO prescription_lines
           (prescription_id, product_id, unit_id, dosage, frequency,
            duration, quantity_prescribed, quantity_dispensed, quantity_remaining)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        [
          rxRes.insertId, p.id, p.unitId,
          line.dosage, line.freq, String(line.dur) + ' days',
          line.qty,
          ['fully_dispensed'].includes(rx.status) ? line.qty : 0,
          ['fully_dispensed'].includes(rx.status) ? 0 : line.qty,
        ]
      );
    }
  }

  /* 6 Dispensings for the completed/validated Rxs */
  const dispensingRxs = ['RX-2026-0001', 'RX-2026-0002', 'RX-2026-0003',
                          'RX-2026-0004', 'RX-2026-0005', 'RX-2026-0006'];

  for (const rxNum of dispensingRxs) {
    const rxDef = rxDefs.find((r) => r.rxNum === rxNum);
    if (!rxDef) continue;
    const rxId = rxIds[rxNum];
    if (!rxId) continue;

    const dispNum = rxNum.replace('RX-', 'DISP-');
    const [[existDisp]] = await pool.query(
      'SELECT id FROM dispensings WHERE organization_id = ? AND dispensing_number = ? LIMIT 1',
      [orgId, dispNum]
    );
    if (existDisp) continue;

    const isCompleted = ['RX-2026-0001','RX-2026-0002','RX-2026-0003'].includes(rxNum);
    const isVerified  = ['RX-2026-0004','RX-2026-0005'].includes(rxNum);

    let dispStatus = 'stock_allocated';
    if (isCompleted) dispStatus = 'completed';
    if (isVerified)  dispStatus = 'pending_verification';

    /* Total amount for the dispensing */
    let dispTotal = 0;
    for (const line of rxDef.lines) {
      const p = productMap[line.code];
      if (p) dispTotal += p.price * line.qty;
    }

    const [dispRes] = await pool.query(
      `INSERT INTO dispensings
         (organization_id, branch_id, warehouse_id, prescription_id, patient_id,
          dispensing_number, dispensing_date, status,
          subtotal, discount_amount, total_amount,
          paid_amount, payment_status, created_by, verified_by, verified_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        orgId, branchId, whId, rxId,
        patientIds[rxDef.patNum],
        dispNum, rxDef.date,
        dispStatus,
        dispTotal, 0, dispTotal,
        isCompleted ? dispTotal : 0,
        isCompleted ? 'paid' : 'unpaid',
        technicianId,
        isCompleted ? pharmacistId : null,
        isCompleted ? rxDef.date : null,
      ]
    );
    const dispId = dispRes.insertId;

    /* Fetch prescription_line ids for this Rx — needed as FK */
    const [rxLineRows] = await pool.query(
      'SELECT id, product_id FROM prescription_lines WHERE prescription_id = ? ORDER BY id',
      [rxId]
    );
    const rxLineMap = {}; // product_id → prescription_line_id
    for (const row of rxLineRows) rxLineMap[row.product_id] = row.id;

    /* Dispensing lines */
    for (const line of rxDef.lines) {
      const p = productMap[line.code];
      if (!p) continue;
      const rxLineId = rxLineMap[p.id];
      if (!rxLineId) continue; // safety guard

      await pool.query(
        `INSERT INTO dispensing_lines
           (dispensing_id, prescription_line_id, product_id, unit_id,
            quantity_requested, quantity_allocated, quantity_dispensed,
            unit_price, discount_amount, line_total)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [
          dispId, rxLineId, p.id, p.unitId,
          line.qty,
          isCompleted ? line.qty : 0,
          isCompleted ? line.qty : 0,
          p.price, 0, p.price * line.qty,
        ]
      );
    }

    /* Payment for completed dispensings */
    if (isCompleted && dispTotal > 0) {
      await pool.query(
        `INSERT INTO payments
           (organization_id, branch_id, payment_number, payment_date, payment_method,
            amount, currency, status, customer_id, recorded_by)
         VALUES (?,?,?,?,'cash',?,'ETB','completed',?,?)`,
        [orgId, branchId, dispNum.replace('DISP-', 'DPAY-'), rxDef.date,
         dispTotal, patientIds[rxDef.patNum] || null, cashierId]
      );
    }
  }

  console.log('[seed-real-data] Clinical records done');

  /* ═══════════════════════════════════════════════════════════════════════
     10. QUARANTINE CASE
  ═══════════════════════════════════════════════════════════════════════ */
  const [[existQuar]] = await pool.query(
    "SELECT id FROM quarantine_cases WHERE organization_id = ? AND quarantine_number = 'QH-2026-001' LIMIT 1", [orgId]
  );
  if (!existQuar) {
    const p = productMap['AMOX-500'];
    /* Pick an existing batch for the product */
    const [[batchRow]] = await pool.query(
      'SELECT b.id FROM batches b JOIN inventory inv ON inv.batch_id = b.id WHERE b.organization_id = ? AND b.product_id = ? LIMIT 1',
      [orgId, p.id]
    );
    if (batchRow) {
      await pool.query(
        `INSERT INTO quarantine_cases
           (organization_id, branch_id, warehouse_id, storage_location_id, product_id, batch_id,
            unit_id, quarantine_number, quantity, source_type, reason, status, created_by)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          orgId, branchId, whId, p.loc, p.id, batchRow.id,
          p.unitId, 'QH-2026-001', 25, 'manual',
          'Temperature excursion detected during storage audit — batch on hold pending investigation.',
          'quarantined', storekeeepId,
        ]
      );
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════
     11. STOCK COUNT (submitted + approved)
  ═══════════════════════════════════════════════════════════════════════ */
  const [[existCount]] = await pool.query(
    "SELECT id FROM stock_counts WHERE organization_id = ? AND count_number = 'CNT-2026-001' LIMIT 1", [orgId]
  );
  if (!existCount) {
    const [countRes] = await pool.query(
      `INSERT INTO stock_counts
         (organization_id, branch_id, warehouse_id, count_number,
          count_type, status, created_by, approved_by, approved_at, notes)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [
        orgId, branchId, whId, 'CNT-2026-001',
        'full', 'completed', storekeeepId, managerId,
        daysFromNow(-30),
        'Monthly cycle count — Kombolcha Central Warehouse.',
      ]
    );
    const countId = countRes.insertId;

    /* Count lines for 5 products */
    const countProducts = ['PARA-500', 'AMOX-500', 'CETIR-10', 'OMEP-20', 'METF-500'];
    for (const pCode of countProducts) {
      const p = productMap[pCode];
      if (!p) continue;
      const [[invRow]] = await pool.query(
        "SELECT id, quantity, batch_id FROM inventory WHERE organization_id = ? AND product_id = ? AND status = 'available' LIMIT 1",
        [orgId, p.id]
      );
      if (!invRow) continue;

      const systemQty  = Number(invRow.quantity);
      const countedQty = Math.max(0, systemQty + rand(-5, 5));
      const variance   = countedQty - systemQty;

      await pool.query(
        `INSERT INTO stock_count_lines
           (stock_count_id, product_id, batch_id, storage_location_id, unit_id,
            inventory_status, system_quantity, counted_quantity, is_counted,
            variance_quantity, variance_reason, notes)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          countId, p.id, invRow.batch_id,
          p.loc, p.unitId, 'available',
          systemQty, countedQty, 1,
          variance || 0,
          variance !== 0 ? 'Minor variance within acceptable tolerance' : null,
          variance === 0 ? 'Exact match' : null,
        ]
      );
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════
     12. NOTIFICATIONS — seed a few unread system alerts
  ═══════════════════════════════════════════════════════════════════════ */
  const notifDefs = [
    {
      key: 'LOW-STOCK-INS-GLAR',
      type: 'low_stock',
      title: 'Low Stock Alert: Insulin Glargine 100IU',
      message: 'Insulin Glargine 100IU has fallen below the reorder level (15 vials). Current stock: 8 vials.',
      severity: 'danger',
      resource_type: 'inventory', resource_id: null, action_url: '/inventory/stock',
    },
    {
      key: 'NEAR-EXPIRY-PARA-500',
      type: 'near_expiry',
      title: 'Near-Expiry: Paracetamol 500mg (Batch NEAR-EXP-001)',
      message: 'Batch NEAR-EXP-001 of Paracetamol 500mg expires in 12 days (180 units on hand). Consider segregation.',
      severity: 'danger',
      resource_type: 'batch', resource_id: null, action_url: '/inventory/expiry',
    },
    {
      key: 'NEAR-EXPIRY-AMOX-500',
      type: 'near_expiry',
      title: 'Near-Expiry: Amoxicillin 500mg (Batch NEAR-EXP-002)',
      message: 'Batch NEAR-EXP-002 of Amoxicillin 500mg expires in 28 days (95 units on hand).',
      severity: 'warning',
      resource_type: 'batch', resource_id: null, action_url: '/inventory/expiry',
    },
    {
      key: 'PENDING-DISPENSE-RX005',
      type: 'pending_dispensing',
      title: 'Dispensing Pending Verification: DISP-2026-0005',
      message: 'Dispensing DISP-2026-0005 for patient Tigist Worku is awaiting pharmacist clinical verification.',
      severity: 'info',
      resource_type: 'dispensing', resource_id: null, action_url: '/clinical/dispensings',
    },
    {
      key: 'QUARANTINE-AMOX',
      type: 'quarantine_created',
      title: 'Quarantine Hold Created: QH-2026-001',
      message: '25 units of Amoxicillin 500mg placed on quarantine hold following temperature excursion. Manager review required.',
      severity: 'warning',
      resource_type: 'quarantine', resource_id: null, action_url: '/inventory/quarantines',
    },
  ];

  for (const notif of notifDefs) {
    await pool.query(
      `INSERT IGNORE INTO notifications
         (organization_id, branch_id, type, title, message, severity,
          resource_type, action_url, is_read, dedup_key)
       VALUES (?,?,?,?,?,?,?,?,0,?)`,
      [
        orgId, branchId,
        notif.type, notif.title, notif.message, notif.severity,
        notif.resource_type, notif.action_url,
        `${notif.key}-${orgId}`,
      ]
    );
  }

  /* ═══════════════════════════════════════════════════════════════════════
     Done
  ═══════════════════════════════════════════════════════════════════════ */
  console.log('\n╔══════════════════════════════════════════════════════════╗');
  console.log('║   REAL DATA SEED COMPLETED SUCCESSFULLY                 ║');
  console.log('╚══════════════════════════════════════════════════════════╝');
  console.log(`  Organization  : Kombolcha City Pharmacy (ID: ${orgId})`);
  console.log(`  Branch        : Kombolcha Main Branch  (ID: ${branchId})`);
  console.log(`  Products      : ${productDefs.length} pharmaceutical products`);
  console.log(`  Suppliers     : 3`);
  console.log(`  Customers     : ${customerDefs.length}`);
  console.log(`  Purchase Orders: 6 (fully received)`);
  console.log(`  Sales         : ~${salesCreated} completed transactions (6 months)`);
  console.log(`  Patients      : ${patientDefs.length}`);
  console.log(`  Prescriptions : ${rxDefs.length} (various statuses)`);
  console.log(`  Dispensings   : 6`);
  console.log(`  Near-expiry   : 4 batches (12, 28, 55, 82 days)`);
  console.log(`  Quarantine    : 1 case`);
  console.log(`  Stock count   : 1 completed session`);
  console.log(`  Notifications : ${notifDefs.length} unread alerts`);
  console.log('');
  console.log('  Login credentials (all roles use same password):');
  console.log(`  Admin     : semredemssie83@gmail.com / Admin@12345`);
  console.log(`  All staff : <role>@kombolcha.local  / ${DEMO_PASSWORD}`);
  console.log('  e.g. manager@kombolcha.local, pharmacist@kombolcha.local');
  console.log('');
}

/* ── CLI entry ──────────────────────────────────────────────────────────────── */
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  (async () => {
    try {
      await runMigrations();      // ensure schema is current
      await seedRealData();
      await closePool();
      process.exit(0);
    } catch (err) {
      console.error('\n[seed-real-data] FAILED:', err.message);
      console.error(err.stack);
      await closePool().catch(() => {});
      process.exit(1);
    }
  })();
}
