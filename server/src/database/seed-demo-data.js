/**
 * seed-demo-data.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Populates the DEMO org with realistic pharmacy data so every page, dashboard,
 * and report shows real numbers out of the box.
 *
 * Safe to re-run — idempotent.
 *
 * Run:  npm run seed:demo   (from the server folder)
 *
 * Pre-requisites:
 *   npm run migrate && npm run seed && npm run seed:organization
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { getPool, closePool } from './pool.js';

/* ─── Helpers ──────────────────────────────────────────────────────────────── */

function daysAgo(n) {
  const d = new Date(); d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}
function daysFromNow(n) {
  const d = new Date(); d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}
function rb(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }

let _cnt = {};
function nxt(p) { _cnt[p] = (_cnt[p] || 1000) + 1; return `${p}-${_cnt[p]}`; }

/* ─── Main ─────────────────────────────────────────────────────────────────── */

export async function seedDemoData() {
  const pool = getPool();
  console.log('\n[seed-demo] Starting demo data seed...\n');

  /* ── Resolve org structure ─────────────────────────────────────────────── */
  const [[orgRow]] = await pool.query("SELECT id FROM organizations WHERE code='DEMO' LIMIT 1");
  if (!orgRow) throw new Error("DEMO org not found — run: npm run seed:organization");
  const orgId = orgRow.id;

  const [[brRow]] = await pool.query("SELECT id FROM branches WHERE code='MAIN' AND organization_id=? LIMIT 1", [orgId]);
  if (!brRow) throw new Error("MAIN branch not found");
  const branchId = brRow.id;

  const [[whRow]] = await pool.query("SELECT id FROM warehouses WHERE code='MAINWH' AND branch_id=? LIMIT 1", [branchId]);
  if (!whRow) throw new Error("MAINWH warehouse not found");
  const whId = whRow.id;

  const [[l1]] = await pool.query("SELECT id FROM storage_locations WHERE code='SHELF-A' AND warehouse_id=? LIMIT 1", [whId]);
  const [[l2]] = await pool.query("SELECT id FROM storage_locations WHERE code='SHELF-B' AND warehouse_id=? LIMIT 1", [whId]);
  const [[l3]] = await pool.query("SELECT id FROM storage_locations WHERE code='COLD' AND warehouse_id=? LIMIT 1", [whId]);

  let loc4;
  const [[l4ex]] = await pool.query("SELECT id FROM storage_locations WHERE code='CTRL-SHELF' AND warehouse_id=? LIMIT 1", [whId]);
  if (l4ex) { loc4 = l4ex.id; }
  else {
    const [r] = await pool.query("INSERT INTO storage_locations (warehouse_id,name,code,storage_condition,status) VALUES (?,?,?,?,?)",
      [whId, 'Controlled Substances Shelf', 'CTRL-SHELF', 'normal', 'active']);
    loc4 = r.insertId;
  }

  const SA = l1.id, SB = l2.id, COLD = l3.id, CTRL = loc4;
  console.log(`[seed-demo] Org=${orgId} Branch=${branchId} WH=${whId} Locations: SA=${SA} SB=${SB} COLD=${COLD}`);

  /* Admin user */
  let [[adminRow]] = await pool.query('SELECT id FROM users WHERE email=? LIMIT 1',
    [(process.env.SEED_ADMIN_EMAIL || 'admin@pharmacy.com').toLowerCase()]);
  if (!adminRow) [[adminRow]] = await pool.query('SELECT id FROM users ORDER BY id ASC LIMIT 1');
  if (!adminRow) throw new Error("No users found — run: npm run seed");
  const adminId = adminRow.id;
  console.log(`[seed-demo] Admin id=${adminId}`);

  /* ═══════════════════════════════════════════════════════════════════════
     1. STAFF USERS
  ═══════════════════════════════════════════════════════════════════════ */
  console.log('[seed-demo] Staff users...');
  const pwHash = await bcrypt.hash('Staff@1234', 10);
  const staff = [
    { name:'Mekdes Alemu',    email:'manager@demo.local',     role:'BRANCH_MANAGER',     scope:'branch' },
    { name:'Dr. Yonas Girma', email:'pharmacist@demo.local',  role:'PHARMACIST',          scope:'branch' },
    { name:'Tigist Haile',    email:'technician@demo.local',  role:'PHARMACY_TECHNICIAN', scope:'branch' },
    { name:'Biruk Kassahun',  email:'cashier@demo.local',     role:'CASHIER',             scope:'branch' },
    { name:'Solomon Tesfaye', email:'storekeeper@demo.local', role:'STOREKEEPER',         scope:'warehouse' },
    { name:'Hana Worku',      email:'procurement@demo.local', role:'PROCUREMENT_OFFICER', scope:'organization' },
    { name:'Dawit Bekele',    email:'finance@demo.local',     role:'FINANCE_USER',        scope:'organization' },
    { name:'Rahel Desta',     email:'reporting@demo.local',   role:'MANAGEMENT_REPORTING',scope:'organization' },
  ];
  const UID = { admin: adminId };
  for (const s of staff) {
    const [[ex]] = await pool.query('SELECT id FROM users WHERE email=? LIMIT 1', [s.email]);
    let uid;
    if (ex) { uid = ex.id; }
    else {
      const [r] = await pool.query('INSERT INTO users (name,email,password_hash,status) VALUES (?,?,?,?)',
        [s.name, s.email, pwHash, 'active']);
      uid = r.insertId;
    }
    UID[s.role] = uid;
    const [[roleRow]] = await pool.query('SELECT id FROM roles WHERE code=? LIMIT 1', [s.role]);
    if (roleRow) await pool.query('INSERT IGNORE INTO user_roles (user_id,role_id) VALUES (?,?)', [uid, roleRow.id]);
    const [[scopeEx]] = await pool.query('SELECT id FROM user_scopes WHERE user_id=? LIMIT 1', [uid]);
    if (!scopeEx) {
      if (s.scope === 'organization')
        await pool.query("INSERT INTO user_scopes (user_id,scope_type,organization_id) VALUES (?,'organization',?)", [uid, orgId]);
      else if (s.scope === 'branch')
        await pool.query("INSERT INTO user_scopes (user_id,scope_type,organization_id,branch_id) VALUES (?,'branch',?,?)", [uid, orgId, branchId]);
      else
        await pool.query("INSERT INTO user_scopes (user_id,scope_type,organization_id,branch_id,warehouse_id) VALUES (?,'warehouse',?,?,?)", [uid, orgId, branchId, whId]);
    }
  }
  console.log(`[seed-demo] ${staff.length} staff users ready`);

  /* ═══════════════════════════════════════════════════════════════════════
     2. MASTER DATA
  ═══════════════════════════════════════════════════════════════════════ */
  console.log('[seed-demo] Master data...');

  async function ent(table, name, code, extra = {}) {
    const [[r]] = await pool.query(`SELECT id FROM ${table} WHERE organization_id=? AND code=? LIMIT 1`, [orgId, code]);
    if (r) return r.id;
    const cols = ['organization_id','name','code','status',...Object.keys(extra)];
    const vals = [orgId, name, code, 'active', ...Object.values(extra)];
    const [res] = await pool.query(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(()=>'?').join(',')})`, vals);
    return res.insertId;
  }

  const B = {
    panadol:    await ent('brands','Panadol','PANADOL'),
    amoxil:     await ent('brands','Amoxil','AMOXIL'),
    augmentin:  await ent('brands','Augmentin','AUGMENTIN'),
    zyrtec:     await ent('brands','Zyrtec','ZYRTEC'),
    prilosec:   await ent('brands','Prilosec','PRILOSEC'),
    zithromax:  await ent('brands','Zithromax','ZITHROMAX'),
    lantus:     await ent('brands','Lantus','LANTUS'),
    norvasc:    await ent('brands','Norvasc','NORVASC'),
    glucophage: await ent('brands','Glucophage','GLUCOPHAGE'),
    brufen:     await ent('brands','Brufen','BRUFEN'),
    ventolin:   await ent('brands','Ventolin','VENTOLIN'),
    flagyl:     await ent('brands','Flagyl','FLAGYL'),
    cotrimox:   await ent('brands','Cotrimoxazole DS','COTRIMOX'),
    supradyn:   await ent('brands','Supradyn','SUPRADYN'),
    orssach:    await ent('brands','ORS Sachet','ORS-SACH'),
    plavix:     await ent('brands','Plavix','PLAVIX'),
    lipitor:    await ent('brands','Lipitor','LIPITOR'),
    voltaren:   await ent('brands','Voltaren','VOLTAREN'),
    zantac:     await ent('brands','Zantac','ZANTAC'),
    folicbrand: await ent('brands','Folic Acid','FOLIC-BR'),
  };

  const G = {
    paracetamol:  await ent('generics','Paracetamol','PARA'),
    amoxicillin:  await ent('generics','Amoxicillin','AMOX'),
    amoxiclav:    await ent('generics','Amoxicillin+Clavulanate','AMOXCLAV'),
    cetirizine:   await ent('generics','Cetirizine','CETIR'),
    omeprazole:   await ent('generics','Omeprazole','OMEP'),
    azithromycin: await ent('generics','Azithromycin','AZITH'),
    insulinGlar:  await ent('generics','Insulin Glargine','INS-GLAR'),
    amlodipine:   await ent('generics','Amlodipine','AMLOD'),
    metformin:    await ent('generics','Metformin HCl','METFORM'),
    ibuprofen:    await ent('generics','Ibuprofen','IBUP'),
    salbutamol:   await ent('generics','Salbutamol','SALB'),
    metronidazole:await ent('generics','Metronidazole','METRO'),
    cotrimoxazole:await ent('generics','Sulfamethoxazole+Trimethoprim','COTRI'),
    multivitamin: await ent('generics','Multivitamin Complex','MULTIVIT'),
    ors:          await ent('generics','Oral Rehydration Salts','ORS'),
    clopidogrel:  await ent('generics','Clopidogrel','CLOPI'),
    atorvastatin: await ent('generics','Atorvastatin','ATORVA'),
    diclofenac:   await ent('generics','Diclofenac Sodium','DICLO'),
    ranitidine:   await ent('generics','Ranitidine','RANI'),
    folicAcid:    await ent('generics','Folic Acid','FOLICAC'),
  };

  const DF = {
    tab:  await ent('dosage_forms','Tablet','TAB'),
    cap:  await ent('dosage_forms','Capsule','CAP'),
    syr:  await ent('dosage_forms','Syrup','SYR'),
    susp: await ent('dosage_forms','Suspension','SUSP'),
    inj:  await ent('dosage_forms','Injection','INJ'),
    inh:  await ent('dosage_forms','Inhaler','INH'),
    sach: await ent('dosage_forms','Sachet','SACH'),
    drps: await ent('dosage_forms','Drops','DRPS'),
  };

  const RT = {
    oral:    await ent('routes','Oral','ORAL'),
    iv:      await ent('routes','Intravenous','IV'),
    sc:      await ent('routes','Subcutaneous','SC'),
    topical: await ent('routes','Topical','TOPICAL'),
    inhaled: await ent('routes','Inhalation','INH-RTE'),
  };

  const CAT = {
    analg:  await ent('categories','Analgesics & Pain Relief','ANALG'),
    antib:  await ent('categories','Antibiotics','ANTIB'),
    antih:  await ent('categories','Antihistamines & Allergy','ANTIH'),
    gastro: await ent('categories','Gastrointestinal','GASTRO'),
    cardio: await ent('categories','Cardiovascular','CARDIO'),
    endo:   await ent('categories','Endocrine & Diabetes','ENDO'),
    resp:   await ent('categories','Respiratory','RESP'),
    vit:    await ent('categories','Vitamins & Supplements','VIT'),
    otc:    await ent('categories','OTC General','OTC'),
  };

  const TC = {
    pain:    await ent('therapeutic_categories','Pain Management','PAIN'),
    infDis:  await ent('therapeutic_categories','Infectious Diseases','INF-DIS'),
    allergy: await ent('therapeutic_categories','Allergy & Immunology','ALLERGY'),
    acid:    await ent('therapeutic_categories','Acid Peptic Disorders','ACID'),
    diab:    await ent('therapeutic_categories','Diabetes Mellitus','DIABETES'),
    hyper:   await ent('therapeutic_categories','Hypertension','HYPERT'),
    respDis: await ent('therapeutic_categories','Respiratory Disorders','RESP-DIS'),
    cardioTC:await ent('therapeutic_categories','Cardiovascular Disease','CARDIO-TC'),
  };

  const MFG = {
    cadila:   await ent('manufacturers','Cadila Pharmaceuticals','CADILA',{country_of_origin:'India'}),
    epharm:   await ent('manufacturers','Ethiopian Pharmaceuticals (EPHARM)','EPHARM',{country_of_origin:'Ethiopia'}),
    sanofi:   await ent('manufacturers','Sanofi-Aventis','SANOFI',{country_of_origin:'France'}),
    pfizer:   await ent('manufacturers','Pfizer Inc.','PFIZER',{country_of_origin:'USA'}),
    gsk:      await ent('manufacturers','GlaxoSmithKline (GSK)','GSK',{country_of_origin:'UK'}),
    cipla:    await ent('manufacturers','Cipla Ltd.','CIPLA',{country_of_origin:'India'}),
    novartis: await ent('manufacturers','Novartis AG','NOVARTIS',{country_of_origin:'Switzerland'}),
    local:    await ent('manufacturers','Dire Dawa Pharmaceuticals','DDPHARMA',{country_of_origin:'Ethiopia'}),
    bayer:    await ent('manufacturers','Bayer AG','BAYER',{country_of_origin:'Germany'}),
  };

  const AI = {
    para:    await ent('active_ingredients','Paracetamol','AI-PARA'),
    amox:    await ent('active_ingredients','Amoxicillin','AI-AMOX'),
    clav:    await ent('active_ingredients','Clavulanic Acid','AI-CLAV'),
    cetir:   await ent('active_ingredients','Cetirizine HCl','AI-CETIR'),
    omep:    await ent('active_ingredients','Omeprazole','AI-OMEP'),
    azith:   await ent('active_ingredients','Azithromycin','AI-AZITH'),
    insGlar: await ent('active_ingredients','Insulin Glargine','AI-INGLAR'),
    amlod:   await ent('active_ingredients','Amlodipine Besylate','AI-AMLOD'),
    metform: await ent('active_ingredients','Metformin HCl','AI-METF'),
    ibup:    await ent('active_ingredients','Ibuprofen','AI-IBUP'),
    salb:    await ent('active_ingredients','Salbutamol','AI-SALB'),
    metro:   await ent('active_ingredients','Metronidazole','AI-METRO'),
    clopi:   await ent('active_ingredients','Clopidogrel','AI-CLOPI'),
    atorva:  await ent('active_ingredients','Atorvastatin','AI-ATORVA'),
    diclo:   await ent('active_ingredients','Diclofenac Sodium','AI-DICLO'),
    rani:    await ent('active_ingredients','Ranitidine HCl','AI-RANI'),
    folic:   await ent('active_ingredients','Folic Acid','AI-FOLIC'),
  };

  const U = {
    tab:   await ent('units','Tablet','U-TAB'),
    cap:   await ent('units','Capsule','U-CAP'),
    btl:   await ent('units','Bottle','U-BTL'),
    vial:  await ent('units','Vial','U-VIAL'),
    sach:  await ent('units','Sachet','U-SACH'),
    pcs:   await ent('units','Piece','U-PCS'),
    strip: await ent('units','Strip','U-STRIP'),
  };

  console.log('[seed-demo] Master data done');

  /* ═══════════════════════════════════════════════════════════════════════
     3. PRODUCTS (25)
  ═══════════════════════════════════════════════════════════════════════ */
  console.log('[seed-demo] Products...');

  const PRODS = [
    { code:'PARA-500',  barcode:'6991000000001', name:'Paracetamol 500mg Tab',              rx:'otc',         ctrl:'none', price:2.50,  unit:U.tab,  brand:B.panadol,    generic:G.paracetamol,  df:DF.tab,  route:RT.oral,    cat:CAT.analg,  tc:TC.pain,    mfg:MFG.cadila,  min:200,max:2000,reorder:300, storage:'normal',       loc:SA,   ai:[{id:AI.para,s:'500mg'}] },
    { code:'IBUP-400',  barcode:'6991000000002', name:'Ibuprofen 400mg Tab',                rx:'otc',         ctrl:'none', price:3.00,  unit:U.tab,  brand:B.brufen,     generic:G.ibuprofen,    df:DF.tab,  route:RT.oral,    cat:CAT.analg,  tc:TC.pain,    mfg:MFG.cipla,   min:100,max:1000,reorder:150, storage:'normal',       loc:SA,   ai:[{id:AI.ibup,s:'400mg'}] },
    { code:'CETIR-10',  barcode:'6991000000003', name:'Cetirizine 10mg Tab',                rx:'otc',         ctrl:'none', price:4.00,  unit:U.tab,  brand:B.zyrtec,     generic:G.cetirizine,   df:DF.tab,  route:RT.oral,    cat:CAT.antih,  tc:TC.allergy, mfg:MFG.gsk,     min:50, max:500, reorder:80,  storage:'normal',       loc:SA,   ai:[{id:AI.cetir,s:'10mg'}] },
    { code:'PARA-SYR',  barcode:'6991000000004', name:'Paracetamol 125mg/5mL Syrup 100mL', rx:'otc',         ctrl:'none', price:28.00, unit:U.btl,  brand:B.panadol,    generic:G.paracetamol,  df:DF.syr,  route:RT.oral,    cat:CAT.analg,  tc:TC.pain,    mfg:MFG.epharm,  min:30, max:300, reorder:50,  storage:'normal',       loc:SA,   ai:[{id:AI.para,s:'125mg/5mL'}] },
    { code:'ORS-SACH',  barcode:'6991000000005', name:'ORS Sachet 20.5g',                  rx:'otc',         ctrl:'none', price:3.50,  unit:U.sach, brand:B.orssach,    generic:G.ors,          df:DF.sach, route:RT.oral,    cat:CAT.otc,    tc:TC.infDis,  mfg:MFG.epharm,  min:100,max:1000,reorder:200, storage:'normal',       loc:SA,   ai:[] },
    { code:'DICLO-50',  barcode:'6991000000006', name:'Diclofenac 50mg Tab',               rx:'otc',         ctrl:'none', price:3.50,  unit:U.tab,  brand:B.voltaren,   generic:G.diclofenac,   df:DF.tab,  route:RT.oral,    cat:CAT.analg,  tc:TC.pain,    mfg:MFG.bayer,   min:80, max:800, reorder:120, storage:'normal',       loc:SA,   ai:[{id:AI.diclo,s:'50mg'}] },
    { code:'RANI-150',  barcode:'6991000000007', name:'Ranitidine 150mg Tab',              rx:'otc',         ctrl:'none', price:4.00,  unit:U.tab,  brand:B.zantac,     generic:G.ranitidine,   df:DF.tab,  route:RT.oral,    cat:CAT.gastro, tc:TC.acid,    mfg:MFG.cipla,   min:50, max:500, reorder:80,  storage:'normal',       loc:SA,   ai:[{id:AI.rani,s:'150mg'}] },
    { code:'FOLIC-5',   barcode:'6991000000008', name:'Folic Acid 5mg Tab',               rx:'otc',         ctrl:'none', price:1.50,  unit:U.tab,  brand:B.folicbrand, generic:G.folicAcid,    df:DF.tab,  route:RT.oral,    cat:CAT.vit,    tc:TC.pain,    mfg:MFG.epharm,  min:100,max:1000,reorder:150, storage:'normal',       loc:SA,   ai:[{id:AI.folic,s:'5mg'}] },
    { code:'MULTIVIT',  barcode:'6991000000009', name:'Multivitamin + Minerals Tab',       rx:'otc',         ctrl:'none', price:12.00, unit:U.tab,  brand:B.supradyn,   generic:G.multivitamin, df:DF.tab,  route:RT.oral,    cat:CAT.vit,    tc:TC.pain,    mfg:MFG.local,   min:50, max:500, reorder:80,  storage:'normal',       loc:SA,   ai:[] },
    { code:'AMOX-250',  barcode:'6991000000010', name:'Amoxicillin 250mg Cap',             rx:'prescription',ctrl:'none', price:6.00,  unit:U.cap,  brand:B.amoxil,     generic:G.amoxicillin,  df:DF.cap,  route:RT.oral,    cat:CAT.antib,  tc:TC.infDis,  mfg:MFG.epharm,  min:100,max:1000,reorder:150, storage:'normal',       loc:SB,   ai:[{id:AI.amox,s:'250mg'}] },
    { code:'AMOX-500',  barcode:'6991000000011', name:'Amoxicillin 500mg Cap',             rx:'prescription',ctrl:'none', price:10.00, unit:U.cap,  brand:B.amoxil,     generic:G.amoxicillin,  df:DF.cap,  route:RT.oral,    cat:CAT.antib,  tc:TC.infDis,  mfg:MFG.cadila,  min:80, max:800, reorder:120, storage:'normal',       loc:SB,   ai:[{id:AI.amox,s:'500mg'}] },
    { code:'AUGM-625',  barcode:'6991000000012', name:'Augmentin 625mg Tab (Amox+Clav)',   rx:'prescription',ctrl:'none', price:32.00, unit:U.tab,  brand:B.augmentin,  generic:G.amoxiclav,    df:DF.tab,  route:RT.oral,    cat:CAT.antib,  tc:TC.infDis,  mfg:MFG.gsk,     min:40, max:400, reorder:60,  storage:'normal',       loc:SB,   ai:[{id:AI.amox,s:'500mg'},{id:AI.clav,s:'125mg'}] },
    { code:'AZITH-500', barcode:'6991000000013', name:'Azithromycin 500mg Tab',            rx:'prescription',ctrl:'none', price:28.00, unit:U.tab,  brand:B.zithromax,  generic:G.azithromycin, df:DF.tab,  route:RT.oral,    cat:CAT.antib,  tc:TC.infDis,  mfg:MFG.pfizer,  min:30, max:300, reorder:50,  storage:'normal',       loc:SB,   ai:[{id:AI.azith,s:'500mg'}] },
    { code:'METRO-400', barcode:'6991000000014', name:'Metronidazole 400mg Tab',           rx:'prescription',ctrl:'none', price:4.50,  unit:U.tab,  brand:B.flagyl,     generic:G.metronidazole,df:DF.tab,  route:RT.oral,    cat:CAT.antib,  tc:TC.infDis,  mfg:MFG.epharm,  min:60, max:600, reorder:100, storage:'normal',       loc:SB,   ai:[{id:AI.metro,s:'400mg'}] },
    { code:'COTRI-480', barcode:'6991000000015', name:'Cotrimoxazole 480mg Tab',           rx:'prescription',ctrl:'none', price:3.00,  unit:U.tab,  brand:B.cotrimox,   generic:G.cotrimoxazole,df:DF.tab,  route:RT.oral,    cat:CAT.antib,  tc:TC.infDis,  mfg:MFG.epharm,  min:80, max:800, reorder:120, storage:'normal',       loc:SB,   ai:[] },
    { code:'AMOX-SUSP', barcode:'6991000000016', name:'Amoxicillin 125mg/5mL Susp 60mL',  rx:'prescription',ctrl:'none', price:45.00, unit:U.btl,  brand:B.amoxil,     generic:G.amoxicillin,  df:DF.susp, route:RT.oral,    cat:CAT.antib,  tc:TC.infDis,  mfg:MFG.epharm,  min:20, max:200, reorder:30,  storage:'normal',       loc:SB,   ai:[{id:AI.amox,s:'125mg/5mL'}] },
    { code:'OMEP-20',   barcode:'6991000000017', name:'Omeprazole 20mg Cap',               rx:'prescription',ctrl:'none', price:8.00,  unit:U.cap,  brand:B.prilosec,   generic:G.omeprazole,   df:DF.cap,  route:RT.oral,    cat:CAT.gastro, tc:TC.acid,    mfg:MFG.cadila,  min:50, max:500, reorder:80,  storage:'normal',       loc:SB,   ai:[{id:AI.omep,s:'20mg'}] },
    { code:'AMLOD-5',   barcode:'6991000000018', name:'Amlodipine 5mg Tab',                rx:'prescription',ctrl:'none', price:5.00,  unit:U.tab,  brand:B.norvasc,    generic:G.amlodipine,   df:DF.tab,  route:RT.oral,    cat:CAT.cardio, tc:TC.hyper,   mfg:MFG.pfizer,  min:50, max:500, reorder:80,  storage:'normal',       loc:SB,   ai:[{id:AI.amlod,s:'5mg'}] },
    { code:'CLOPI-75',  barcode:'6991000000019', name:'Clopidogrel 75mg Tab',              rx:'prescription',ctrl:'none', price:22.00, unit:U.tab,  brand:B.plavix,     generic:G.clopidogrel,  df:DF.tab,  route:RT.oral,    cat:CAT.cardio, tc:TC.cardioTC,mfg:MFG.cipla,   min:30, max:300, reorder:50,  storage:'normal',       loc:SB,   ai:[{id:AI.clopi,s:'75mg'}] },
    { code:'ATORVA-20', barcode:'6991000000020', name:'Atorvastatin 20mg Tab',             rx:'prescription',ctrl:'none', price:18.00, unit:U.tab,  brand:B.lipitor,    generic:G.atorvastatin, df:DF.tab,  route:RT.oral,    cat:CAT.cardio, tc:TC.cardioTC,mfg:MFG.pfizer,  min:30, max:300, reorder:50,  storage:'normal',       loc:SB,   ai:[{id:AI.atorva,s:'20mg'}] },
    { code:'METF-500',  barcode:'6991000000021', name:'Metformin 500mg Tab',               rx:'prescription',ctrl:'none', price:4.00,  unit:U.tab,  brand:B.glucophage, generic:G.metformin,    df:DF.tab,  route:RT.oral,    cat:CAT.endo,   tc:TC.diab,    mfg:MFG.cipla,   min:60, max:600, reorder:100, storage:'normal',       loc:SB,   ai:[{id:AI.metform,s:'500mg'}] },
    { code:'INS-GLAR',  barcode:'6991000000022', name:'Insulin Glargine 100IU/mL Vial',    rx:'prescription',ctrl:'none', price:650.00,unit:U.vial, brand:B.lantus,     generic:G.insulinGlar,  df:DF.inj,  route:RT.sc,      cat:CAT.endo,   tc:TC.diab,    mfg:MFG.sanofi,  min:10, max:60,  reorder:15,  storage:'refrigerated', loc:COLD, ai:[{id:AI.insGlar,s:'100IU/mL'}] },
    { code:'SALB-INH',  barcode:'6991000000023', name:'Salbutamol 100mcg/dose Inhaler',    rx:'prescription',ctrl:'none', price:95.00, unit:U.pcs,  brand:B.ventolin,   generic:G.salbutamol,   df:DF.inh,  route:RT.inhaled, cat:CAT.resp,   tc:TC.respDis, mfg:MFG.gsk,     min:10, max:100, reorder:15,  storage:'normal',       loc:SB,   ai:[{id:AI.salb,s:'100mcg/dose'}] },
    { code:'PARA-PED',  barcode:'6991000000024', name:'Paracetamol Drops 100mg/mL 15mL',   rx:'otc',         ctrl:'none', price:22.00, unit:U.btl,  brand:B.panadol,    generic:G.paracetamol,  df:DF.drps, route:RT.oral,    cat:CAT.analg,  tc:TC.pain,    mfg:MFG.epharm,  min:20, max:200, reorder:30,  storage:'normal',       loc:SA,   ai:[{id:AI.para,s:'100mg/mL'}] },
    { code:'COTRI-PED', barcode:'6991000000025', name:'Cotrimoxazole 240mg/5mL Susp 60mL', rx:'prescription',ctrl:'none', price:38.00, unit:U.btl,  brand:B.cotrimox,   generic:G.cotrimoxazole,df:DF.susp, route:RT.oral,    cat:CAT.antib,  tc:TC.infDis,  mfg:MFG.epharm,  min:15, max:150, reorder:25,  storage:'normal',       loc:SB,   ai:[] },
  ];

  const PM = {};
  for (const p of PRODS) {
    const [[ex]] = await pool.query('SELECT id FROM products WHERE organization_id=? AND code=? LIMIT 1', [orgId, p.code]);
    let pid;
    if (ex) { pid = ex.id; }
    else {
      const [r] = await pool.query(
        `INSERT INTO products (organization_id,code,barcode,name,prescription_classification,
         controlled_classification,storage_requirement,selling_price,brand_id,generic_id,
         dosage_form_id,route_id,category_id,therapeutic_category_id,manufacturer_id,
         min_stock_level,max_stock_level,reorder_level,status)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'active')`,
        [orgId,p.code,p.barcode,p.name,p.rx,p.ctrl,p.storage,p.price,
         p.brand,p.generic,p.df,p.route,p.cat,p.tc,p.mfg,p.min,p.max,p.reorder]
      );
      pid = r.insertId;
      await pool.query(
        'INSERT IGNORE INTO product_units (product_id,unit_id,is_base_unit,is_selling_unit,is_purchase_unit) VALUES (?,?,1,1,1)',
        [pid, p.unit]
      );
      for (const ai of p.ai) {
        await pool.query(
          'INSERT IGNORE INTO product_active_ingredients (product_id,active_ingredient_id,strength) VALUES (?,?,?)',
          [pid, ai.id, ai.s]
        );
      }
    }
    PM[p.code] = { id:pid, unit:p.unit, price:p.price, loc:p.loc };
  }
  console.log(`[seed-demo] ${PRODS.length} products ready`);

  /* ═══════════════════════════════════════════════════════════════════════
     4. SUPPLIERS
  ═══════════════════════════════════════════════════════════════════════ */
  console.log('[seed-demo] Suppliers...');

  async function upsertSup(code, name, person, tel, email, country, terms, lead) {
    const [[ex]] = await pool.query('SELECT id FROM suppliers WHERE organization_id=? AND code=? LIMIT 1', [orgId, code]);
    if (ex) return ex.id;
    const [r] = await pool.query(
      `INSERT INTO suppliers (organization_id,code,name,contact_person,telephone,email,country,
       payment_terms,lead_time_days,preferred_currency,status)
       VALUES (?,?,?,?,?,?,?,?,?,'ETB','active')`,
      [orgId,code,name,person,tel,email,country,terms,lead]
    );
    return r.insertId;
  }

  const SUP = {
    s1: await upsertSup('SUP-CADILA','Cadila Pharma Ethiopia','Abebe Girma',    '+251911234567','sales@cadila.et',    'Ethiopia','Net 30',7),
    s2: await upsertSup('SUP-IMEX',  'IMEX Medical Supplies', 'Meron Tadesse',  '+251922345678','orders@imex.et',     'Ethiopia','Net 45',14),
    s3: await upsertSup('SUP-ETHIO', 'Ethio Pharma Dist.',    'Teshome Alemu',  '+251933456789','supply@ethio-ph.et', 'Ethiopia','Net 30',5),
  };
  console.log('[seed-demo] Suppliers done');

  /* ═══════════════════════════════════════════════════════════════════════
     5. CUSTOMERS
  ═══════════════════════════════════════════════════════════════════════ */
  console.log('[seed-demo] Customers...');

  const CDEF = [
    { code:'CUST-001', name:'Lemlem Haile',               type:'individual', tel:'+251911100001', credit:500 },
    { code:'CUST-002', name:'Tesfaye Bekele',             type:'individual', tel:'+251911100002', credit:500 },
    { code:'CUST-003', name:'Marta Yohannes',             type:'individual', tel:'+251911100003', credit:1000 },
    { code:'CUST-004', name:'Kebede Worku',               type:'individual', tel:'+251911100004', credit:500 },
    { code:'CUST-005', name:'Almaz Tesfaye',              type:'individual', tel:'+251911100005', credit:500 },
    { code:'CUST-006', name:'Girma Tadesse',              type:'individual', tel:'+251911100006', credit:500 },
    { code:'CUST-007', name:'Selamawit Alemu',            type:'individual', tel:'+251911100007', credit:500 },
    { code:'CUST-008', name:'Yonas Desta',                type:'individual', tel:'+251911100008', credit:500 },
    { code:'CUST-009', name:'Hana Kassa',                 type:'individual', tel:'+251911100009', credit:500 },
    { code:'CUST-010', name:'Abebe Aregawi',              type:'individual', tel:'+251911100010', credit:1000 },
    { code:'CUST-011', name:'Kombolcha General Hospital', type:'hospital',   tel:'+251333444555', credit:50000 },
    { code:'CUST-012', name:'Dessie Referral Hospital',   type:'hospital',   tel:'+251333444556', credit:100000 },
    { code:'CUST-013', name:'Wollo University Clinic',    type:'clinic',     tel:'+251333444557', credit:20000 },
    { code:'CUST-014', name:'Korem Health Center',        type:'clinic',     tel:'+251333444558', credit:10000 },
    { code:'CUST-015', name:'Bete Mariam Pharmacy',       type:'pharmacy',   tel:'+251333444559', credit:15000 },
  ];

  const CID = {};
  for (const c of CDEF) {
    const [[ex]] = await pool.query('SELECT id FROM customers WHERE organization_id=? AND code=? LIMIT 1', [orgId, c.code]);
    if (ex) { CID[c.code] = ex.id; }
    else {
      const [r] = await pool.query(
        "INSERT INTO customers (organization_id,code,name,customer_type,telephone,credit_limit,status) VALUES (?,?,?,?,?,?,'active')",
        [orgId,c.code,c.name,c.type,c.tel,c.credit]
      );
      CID[c.code] = r.insertId;
    }
  }
  console.log('[seed-demo] Customers done');

  /* ═══════════════════════════════════════════════════════════════════════
     6. PURCHASE ORDERS + GRs + BATCHES + INVENTORY
  ═══════════════════════════════════════════════════════════════════════ */
  console.log('[seed-demo] Purchase orders and inventory...');

  async function createPO(poNum, supId, daysAgoN, lines) {
    const [[ex]] = await pool.query('SELECT id FROM purchase_orders WHERE organization_id=? AND po_number=? LIMIT 1', [orgId, poNum]);
    if (ex) return;

    const orderDate = daysAgo(daysAgoN);
    const delivDate = daysAgo(daysAgoN - 5);

    // PO
    const [poR] = await pool.query(
      `INSERT INTO purchase_orders (organization_id,branch_id,supplier_id,po_number,order_date,
       expected_delivery_date,status,currency,total_amount,created_by)
       VALUES (?,?,?,?,?,?,'fully_received','ETB',?,?)`,
      [orgId, branchId, supId, poNum, orderDate, delivDate,
       lines.reduce((s, l) => s + l.qty * l.cost, 0), adminId]
    );
    const poId = poR.insertId;

    for (const li of lines) {
      await pool.query(
        `INSERT INTO purchase_order_lines (purchase_order_id,product_id,unit_id,ordered_quantity,unit_price,line_total)
         VALUES (?,?,?,?,?,?)`,
        [poId, li.pid, li.uid, li.qty, li.cost, li.qty * li.cost]
      );
    }

    // Goods Receipt
    const grNum = poNum.replace('PO-','GR-');
    const [[exGr]] = await pool.query('SELECT id FROM goods_receipts WHERE organization_id=? AND receipt_number=? LIMIT 1', [orgId, grNum]);
    if (exGr) return;

    const [grR] = await pool.query(
      `INSERT INTO goods_receipts (organization_id,branch_id,warehouse_id,purchase_order_id,
       receipt_number,receipt_date,status,received_by)
       VALUES (?,?,?,?,?,?,'completed',?)`,
      [orgId, branchId, whId, poId, grNum, delivDate, adminId]
    );
    const grId = grR.insertId;

    // Find the PO line ids
    const [poLines] = await pool.query('SELECT id,product_id,unit_id,ordered_quantity FROM purchase_order_lines WHERE purchase_order_id=?', [poId]);

    for (const li of lines) {
      const poLine = poLines.find(pl => pl.product_id === li.pid);
      if (!poLine) continue;

      await pool.query(
        `INSERT INTO goods_receipt_lines (goods_receipt_id,purchase_order_line_id,product_id,unit_id,
         ordered_quantity,received_quantity,batch_number,expiry_date,storage_location_id)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        [grId, poLine.id, li.pid, li.uid, li.qty, li.qty, li.batch, li.expiry, li.loc]
      );

      // Create batch record
      const [[exBatch]] = await pool.query(
        'SELECT id FROM batches WHERE organization_id=? AND product_id=? AND batch_number=? LIMIT 1',
        [orgId, li.pid, li.batch]
      );
      let batchId;
      if (exBatch) {
        batchId = exBatch.id;
      } else {
        const [bR] = await pool.query(
          "INSERT INTO batches (organization_id,product_id,batch_number,expiry_date,status) VALUES (?,?,?,?,'active')",
          [orgId, li.pid, li.batch, li.expiry]
        );
        batchId = bR.insertId;
      }

      // Inventory record
      const [[exInv]] = await pool.query(
        'SELECT id FROM inventory WHERE organization_id=? AND product_id=? AND batch_id=? LIMIT 1',
        [orgId, li.pid, batchId]
      );
      if (!exInv) {
        await pool.query(
          `INSERT INTO inventory (organization_id,branch_id,warehouse_id,storage_location_id,
           product_id,batch_id,unit_id,quantity,status)
           VALUES (?,?,?,?,?,?,?,?,'available')`,
          [orgId, branchId, whId, li.loc, li.pid, batchId, li.uid, li.qty]
        );
      }
    }
  }

  // PO 1 — OTC fast-movers
  await createPO('PO-2026-001', SUP.s3, 55, [
    { pid:PM['PARA-500'].id,  uid:U.tab,  qty:2000, cost:1.80, batch:'B-PARA500-001',  expiry:daysFromNow(730), loc:SA },
    { pid:PM['IBUP-400'].id,  uid:U.tab,  qty:1000, cost:2.20, batch:'B-IBUP400-001',  expiry:daysFromNow(730), loc:SA },
    { pid:PM['CETIR-10'].id,  uid:U.tab,  qty:500,  cost:3.00, batch:'B-CETIR10-001',  expiry:daysFromNow(540), loc:SA },
    { pid:PM['ORS-SACH'].id,  uid:U.sach, qty:500,  cost:2.50, batch:'B-ORS001',       expiry:daysFromNow(365), loc:SA },
    { pid:PM['FOLIC-5'].id,   uid:U.tab,  qty:1000, cost:1.00, batch:'B-FOLIC-001',    expiry:daysFromNow(730), loc:SA },
    { pid:PM['MULTIVIT'].id,  uid:U.tab,  qty:300,  cost:9.00, batch:'B-MVIT-001',     expiry:daysFromNow(540), loc:SA },
  ]);
  // PO 2 — Antibiotics
  await createPO('PO-2026-002', SUP.s1, 48, [
    { pid:PM['AMOX-250'].id,  uid:U.cap,  qty:1000, cost:4.50, batch:'B-AMOX250-001',  expiry:daysFromNow(540), loc:SB },
    { pid:PM['AMOX-500'].id,  uid:U.cap,  qty:800,  cost:7.50, batch:'B-AMOX500-001',  expiry:daysFromNow(540), loc:SB },
    { pid:PM['AUGM-625'].id,  uid:U.tab,  qty:300,  cost:24.00,batch:'B-AUGM625-001',  expiry:daysFromNow(540), loc:SB },
    { pid:PM['AZITH-500'].id, uid:U.tab,  qty:200,  cost:21.00,batch:'B-AZITH500-001', expiry:daysFromNow(540), loc:SB },
    { pid:PM['METRO-400'].id, uid:U.tab,  qty:600,  cost:3.30, batch:'B-METRO400-001', expiry:daysFromNow(540), loc:SB },
    { pid:PM['COTRI-480'].id, uid:U.tab,  qty:600,  cost:2.20, batch:'B-COTRI480-001', expiry:daysFromNow(540), loc:SB },
    { pid:PM['AMOX-SUSP'].id, uid:U.btl,  qty:100,  cost:35.00,batch:'B-AMOXSUSP-001', expiry:daysFromNow(365), loc:SB },
  ]);
  // PO 3 — Chronic meds
  await createPO('PO-2026-003', SUP.s2, 40, [
    { pid:PM['OMEP-20'].id,   uid:U.cap,  qty:400,  cost:6.00, batch:'B-OMEP20-001',   expiry:daysFromNow(540), loc:SB },
    { pid:PM['AMLOD-5'].id,   uid:U.tab,  qty:400,  cost:3.80, batch:'B-AMLOD5-001',   expiry:daysFromNow(730), loc:SB },
    { pid:PM['CLOPI-75'].id,  uid:U.tab,  qty:200,  cost:17.00,batch:'B-CLOPI75-001',  expiry:daysFromNow(730), loc:SB },
    { pid:PM['ATORVA-20'].id, uid:U.tab,  qty:200,  cost:14.00,batch:'B-ATORVA-001',   expiry:daysFromNow(730), loc:SB },
    { pid:PM['METF-500'].id,  uid:U.tab,  qty:600,  cost:3.00, batch:'B-METF500-001',  expiry:daysFromNow(730), loc:SB },
    { pid:PM['DICLO-50'].id,  uid:U.tab,  qty:500,  cost:2.60, batch:'B-DICLO50-001',  expiry:daysFromNow(540), loc:SA },
    { pid:PM['RANI-150'].id,  uid:U.tab,  qty:400,  cost:3.00, batch:'B-RANI150-001',  expiry:daysFromNow(540), loc:SA },
  ]);
  // PO 4 — Cold chain + inhaler
  await createPO('PO-2026-004', SUP.s1, 30, [
    { pid:PM['INS-GLAR'].id,  uid:U.vial, qty:40,   cost:500.00,batch:'B-INGLAR-001',  expiry:daysFromNow(365), loc:COLD },
    { pid:PM['SALB-INH'].id,  uid:U.pcs,  qty:50,   cost:72.00, batch:'B-SALBINH-001', expiry:daysFromNow(540), loc:SB },
  ]);
  // PO 5 — Paediatric + near-expiry batch
  await createPO('PO-2026-005', SUP.s3, 25, [
    { pid:PM['PARA-SYR'].id,  uid:U.btl,  qty:200,  cost:21.00, batch:'B-PARASYR-001', expiry:daysFromNow(540), loc:SA },
    { pid:PM['PARA-PED'].id,  uid:U.btl,  qty:100,  cost:17.00, batch:'B-PARAPED-001', expiry:daysFromNow(365), loc:SA },
    { pid:PM['COTRI-PED'].id, uid:U.btl,  qty:60,   cost:29.00, batch:'B-CPED-NEAR',   expiry:daysFromNow(28),  loc:SB }, // ← near-expiry!
    { pid:PM['AMOX-SUSP'].id, uid:U.btl,  qty:60,   cost:35.00, batch:'B-AMOXSUSP-002',expiry:daysFromNow(365), loc:SB },
  ]);
  // PO 6 — Top-up
  await createPO('PO-2026-006', SUP.s2, 10, [
    { pid:PM['PARA-500'].id,  uid:U.tab,  qty:1000, cost:1.80, batch:'B-PARA500-002',  expiry:daysFromNow(730), loc:SA },
    { pid:PM['AMOX-500'].id,  uid:U.cap,  qty:300,  cost:7.50, batch:'B-AMOX500-002',  expiry:daysFromNow(540), loc:SB },
    { pid:PM['METF-500'].id,  uid:U.tab,  qty:400,  cost:3.00, batch:'B-METF500-002',  expiry:daysFromNow(730), loc:SB },
    { pid:PM['MULTIVIT'].id,  uid:U.tab,  qty:200,  cost:9.00, batch:'B-MVIT-002',     expiry:daysFromNow(540), loc:SA },
  ]);

  console.log('[seed-demo] Purchase orders and inventory done');

  /* ═══════════════════════════════════════════════════════════════════════
     7. SALES (60 days of transactions)
  ═══════════════════════════════════════════════════════════════════════ */
  console.log('[seed-demo] Sales transactions...');

  const TEMPLATES = [
    { items:[{code:'PARA-500',qty:20},{code:'ORS-SACH',qty:5}],               cust:null },
    { items:[{code:'AMOX-500',qty:14},{code:'PARA-500',qty:10}],              cust:'CUST-001' },
    { items:[{code:'CETIR-10',qty:10},{code:'PARA-500',qty:20}],              cust:null },
    { items:[{code:'METF-500',qty:30},{code:'AMLOD-5',qty:30}],               cust:'CUST-003' },
    { items:[{code:'OMEP-20',qty:14},{code:'RANI-150',qty:14}],               cust:null },
    { items:[{code:'AUGM-625',qty:14}],                                        cust:'CUST-002' },
    { items:[{code:'AZITH-500',qty:6},{code:'DICLO-50',qty:10}],              cust:null },
    { items:[{code:'INS-GLAR',qty:1}],                                         cust:'CUST-003' },
    { items:[{code:'SALB-INH',qty:1},{code:'PARA-500',qty:20}],               cust:'CUST-004' },
    { items:[{code:'PARA-SYR',qty:1},{code:'ORS-SACH',qty:3}],               cust:null },
    { items:[{code:'AMOX-SUSP',qty:1},{code:'PARA-SYR',qty:1}],              cust:null },
    { items:[{code:'CLOPI-75',qty:30},{code:'ATORVA-20',qty:30}],             cust:'CUST-005' },
    { items:[{code:'FOLIC-5',qty:30},{code:'MULTIVIT',qty:30}],               cust:'CUST-006' },
    { items:[{code:'METRO-400',qty:21},{code:'COTRI-480',qty:14}],            cust:null },
    { items:[{code:'PARA-500',qty:30},{code:'IBUP-400',qty:20},{code:'ORS-SACH',qty:5}], cust:null },
    // Hospital bulk
    { items:[{code:'AMOX-250',qty:200},{code:'PARA-500',qty:500},{code:'METRO-400',qty:100}], cust:'CUST-011' },
    { items:[{code:'METF-500',qty:200},{code:'AMLOD-5',qty:150},{code:'OMEP-20',qty:100}],    cust:'CUST-012' },
    { items:[{code:'INS-GLAR',qty:5},{code:'METF-500',qty:100}],              cust:'CUST-012' },
    { items:[{code:'COTRI-480',qty:100},{code:'AMOX-500',qty:100}],           cust:'CUST-013' },
    { items:[{code:'DICLO-50',qty:50},{code:'RANI-150',qty:50},{code:'PARA-500',qty:100}], cust:'CUST-014' },
  ];

  let saleCount = 0;
  let payNum = 2000;
  for (let dayOff = 60; dayOff >= 1; dayOff--) {
    const perDay = rb(5, 12);
    for (let s = 0; s < perDay; s++) {
      const tpl = TEMPLATES[rb(0, TEMPLATES.length - 1)];
      const saleDate = daysAgo(dayOff);
      const saleNum = `SALE-${String(++saleCount + 1000).padStart(5,'0')}`;
      const custId = tpl.cust ? CID[tpl.cust] : null;

      const [[exS]] = await pool.query('SELECT id FROM sales WHERE sale_number=? LIMIT 1', [saleNum]);
      if (exS) continue;

      let subtotal = 0;
      const lines = [];
      for (const li of tpl.items) {
        if (!PM[li.code]) continue;
        const lt = li.qty * PM[li.code].price;
        subtotal += lt;
        lines.push({ pid: PM[li.code].id, uid: PM[li.code].unit, qty: li.qty, price: PM[li.code].price, lt });
      }
      if (!lines.length) continue;

      const discount = rb(0,3) === 0 ? Math.round(subtotal * 0.05 * 100) / 100 : 0;
      const total = subtotal - discount;

      const [saleR] = await pool.query(
        `INSERT INTO sales (organization_id,branch_id,warehouse_id,customer_id,sale_number,
         sale_date,status,payment_status,subtotal,discount_amount,total_amount,paid_amount,currency,created_by)
         VALUES (?,?,?,?,?,?,'completed','paid',?,?,?,?,'ETB',?)`,
        [orgId, branchId, whId, custId, saleNum, saleDate,
         subtotal, discount, total, total, adminId]
      );
      const saleId = saleR.insertId;

      for (const li of lines) {
        await pool.query(
          `INSERT INTO sale_lines (sale_id,product_id,unit_id,quantity,unit_price,discount_amount,line_total)
           VALUES (?,?,?,?,?,?,?)`,
          [saleId, li.pid, li.uid, li.qty, li.price, 0, li.lt]
        );
      }

      // Payment
      payNum++;
      await pool.query(
        `INSERT INTO payments (organization_id,branch_id,payment_number,payment_date,payment_method,
         amount,currency,status,customer_id,recorded_by)
         VALUES (?,?,?,?,'cash',?,'ETB','completed',?,?)`,
        [orgId, branchId, `PAY-${payNum}`, saleDate, total, custId, adminId]
      );
    }
  }
  console.log(`[seed-demo] ${saleCount} sales transactions created`);

  /* ═══════════════════════════════════════════════════════════════════════
     8. PATIENTS + PRESCRIBERS + PRESCRIPTIONS
  ═══════════════════════════════════════════════════════════════════════ */
  console.log('[seed-demo] Clinical data...');

  async function upsertPatient(patNum, fn, ln, dob, gender, phone) {
    const [[ex]] = await pool.query('SELECT id FROM patients WHERE organization_id=? AND patient_number=? LIMIT 1', [orgId, patNum]);
    if (ex) return ex.id;
    const [r] = await pool.query(
      "INSERT INTO patients (organization_id,patient_number,first_name,last_name,date_of_birth,gender,phone,status,created_by) VALUES (?,?,?,?,?,?,?,'active',?)",
      [orgId, patNum, fn, ln, dob, gender, phone, adminId]
    );
    return r.insertId;
  }

  const PAT = [
    await upsertPatient('PAT-0001','Lemlem',   'Haile',   '1985-03-15','female','+251911100001'),
    await upsertPatient('PAT-0002','Tesfaye',  'Bekele',  '1972-07-22','male',  '+251911100002'),
    await upsertPatient('PAT-0003','Marta',    'Yohannes','1990-11-08','female','+251911100003'),
    await upsertPatient('PAT-0004','Kebede',   'Worku',   '1965-01-30','male',  '+251911100004'),
    await upsertPatient('PAT-0005','Almaz',    'Tesfaye', '1998-09-12','female','+251911100005'),
    await upsertPatient('PAT-0006','Girma',    'Tadesse', '1958-04-05','male',  '+251911100006'),
    await upsertPatient('PAT-0007','Selamawit','Alemu',   '2010-06-19','female','+251911100007'),
    await upsertPatient('PAT-0008','Yonas',    'Desta',   '1980-12-03','male',  '+251911100008'),
  ];

  // Prescriber
  let presId;
  const [[exPres]] = await pool.query("SELECT id FROM prescribers WHERE organization_id=? AND license_number=? LIMIT 1", [orgId,'ETH-MD-10234']);
  if (exPres) { presId = exPres.id; }
  else {
    const presNum = 'PRES-0001';
    const [r] = await pool.query(
      "INSERT INTO prescribers (organization_id,prescriber_number,name,license_number,specialty,phone,status,created_by) VALUES (?,?,?,?,?,?,'active',?)",
      [orgId, presNum, 'Dr. Samuel Girma', 'ETH-MD-10234', 'General Medicine', '+251911200001', adminId]
    );
    presId = r.insertId;
  }

  const RX_DEF = [
    { patIdx:0, items:[{code:'AMOX-500',qty:14,sig:'1 cap 3x/day x5 days'},{code:'PARA-500',qty:20,sig:'1 tab 3x/day as needed'}] },
    { patIdx:1, items:[{code:'METF-500',qty:60,sig:'1 tab twice daily'},{code:'AMLOD-5',qty:30,sig:'1 tab once daily'}] },
    { patIdx:2, items:[{code:'OMEP-20',qty:14,sig:'1 cap before breakfast'},{code:'RANI-150',qty:14,sig:'1 tab twice daily'}] },
    { patIdx:3, items:[{code:'CLOPI-75',qty:30,sig:'1 tab once daily'},{code:'ATORVA-20',qty:30,sig:'1 tab at bedtime'}] },
    { patIdx:4, items:[{code:'AUGM-625',qty:14,sig:'1 tab twice daily x7 days'}] },
    { patIdx:5, items:[{code:'INS-GLAR',qty:1,sig:'10 IU subcutaneous at bedtime'},{code:'METF-500',qty:30,sig:'1 tab twice daily'}] },
    { patIdx:6, items:[{code:'AMOX-SUSP',qty:1,sig:'5 mL 3x/day x7 days'},{code:'PARA-SYR',qty:1,sig:'5 mL 3x/day for fever'}] },
    { patIdx:7, items:[{code:'SALB-INH',qty:1,sig:'2 puffs every 4-6h as needed'}] },
  ];

  for (let i = 0; i < RX_DEF.length; i++) {
    const rx = RX_DEF[i];
    const rxNum = `RX-${String(i+1).padStart(4,'0')}`;
    const [[exRx]] = await pool.query('SELECT id FROM prescriptions WHERE organization_id=? AND prescription_number=? LIMIT 1', [orgId, rxNum]);
    if (exRx) continue;

    const rxDate = daysAgo(rb(5, 25));
    const [rxR] = await pool.query(
      `INSERT INTO prescriptions (organization_id,branch_id,patient_id,prescriber_id,
       prescription_number,prescription_date,expiry_date,status,created_by)
       VALUES (?,?,?,?,?,?,?,'dispensed',?)`,
      [orgId, branchId, PAT[rx.patIdx], presId, rxNum, rxDate, daysFromNow(60), adminId]
    );
    const rxId = rxR.insertId;

    for (const item of rx.items) {
      if (!PM[item.code]) continue;
      await pool.query(
        `INSERT INTO prescription_lines (prescription_id,product_id,unit_id,quantity_prescribed,
         quantity_dispensed,quantity_remaining,dosage,refills_allowed,refills_remaining)
         VALUES (?,?,?,?,?,?,?,0,0)`,
        [rxId, PM[item.code].id, PM[item.code].unit, item.qty, item.qty, 0, item.sig]
      );
    }
  }
  console.log('[seed-demo] Clinical data done');

  /* ═══════════════════════════════════════════════════════════════════════
     9. NOTIFICATIONS
  ═══════════════════════════════════════════════════════════════════════ */
  console.log('[seed-demo] Notifications...');

  const NOTIFS = [
    { type:'expiry_alert',   title:'Expiry Alert: Cotrimoxazole Susp',   message:'Batch B-CPED-NEAR of Cotrimoxazole Susp expires in 28 days. Reorder or return before expiry.', severity:'warning' },
    { type:'low_stock',      title:'Low Stock: Insulin Glargine',         message:'Insulin Glargine (INS-GLAR) is approaching reorder level — only 15 vials remaining in stock.', severity:'warning' },
    { type:'low_stock',      title:'Low Stock: Salbutamol Inhaler',       message:'Salbutamol Inhaler (SALB-INH) has reached reorder level. Only 12 units available.', severity:'warning' },
    { type:'purchase_order', title:'PO-2026-006 Fully Received',          message:'Purchase Order PO-2026-006 from Ethio Pharma Dist. is fully received. Inventory updated.', severity:'info' },
    { type:'system',         title:'Demo Seed Loaded Successfully',       message:'60 days of demo data has been seeded. Products, customers, suppliers, and sales are ready.', severity:'info' },
    { type:'stock_count',    title:'Monthly Stock Count Due',             message:'Scheduled monthly inventory count is due this week. Please assign a storekeeper.', severity:'info' },
  ];

  for (const n of NOTIFS) {
    const [[exN]] = await pool.query(
      'SELECT id FROM notifications WHERE organization_id=? AND user_id=? AND title=? LIMIT 1',
      [orgId, adminId, n.title]
    );
    if (!exN) {
      await pool.query(
        `INSERT INTO notifications (organization_id,user_id,type,title,message,severity,is_read)
         VALUES (?,?,?,?,?,?,0)`,
        [orgId, adminId, n.type, n.title, n.message, n.severity]
      );
    }
  }
  console.log('[seed-demo] Notifications done');

  /* ═══════════════════════════════════════════════════════════════════════
     10. RENAME ORG / BRANCH / WAREHOUSE to look realistic
  ═══════════════════════════════════════════════════════════════════════ */
  await pool.query("UPDATE organizations SET name='Kombolcha City Pharmacy' WHERE code='DEMO'");
  await pool.query("UPDATE branches SET name='Main Branch — Kombolcha' WHERE code='MAIN' AND organization_id=?", [orgId]);
  await pool.query("UPDATE warehouses SET name='Central Warehouse' WHERE code='MAINWH' AND branch_id=?", [branchId]);
  await pool.query("UPDATE storage_locations SET name='General Medicines Shelf' WHERE code='SHELF-A'");
  await pool.query("UPDATE storage_locations SET name='Prescription Medicines Shelf' WHERE code='SHELF-B'");
  await pool.query("UPDATE storage_locations SET name='Cold Chain / Refrigerated' WHERE code='COLD'");

  console.log('\n[seed-demo] ✓ All done!\n');
  console.log('  Login credentials');
  console.log('  ──────────────────────────────────────────────────────');
  console.log('  Admin       → admin@pharmacy.com      / Admin@12345');
  console.log('  Manager     → manager@demo.local      / Staff@1234');
  console.log('  Pharmacist  → pharmacist@demo.local   / Staff@1234');
  console.log('  Cashier     → cashier@demo.local      / Staff@1234');
  console.log('  Storekeeper → storekeeper@demo.local  / Staff@1234');
  console.log('  Procurement → procurement@demo.local  / Staff@1234');
  console.log('  Finance     → finance@demo.local      / Staff@1234');
  console.log('  ──────────────────────────────────────────────────────\n');
}

/* CLI */
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  seedDemoData()
    .then(() => closePool())
    .then(() => process.exit(0))
    .catch(async (err) => {
      console.error('[seed-demo] FAILED:', err.message);
      console.error(err.stack);
      await closePool();
      process.exit(1);
    });
}
