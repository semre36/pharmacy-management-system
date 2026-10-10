import { getPool } from '../database/pool.js';

const SHIPMENT_FIELDS = `
  s.id, s.organization_id, s.purchase_order_id, s.shipment_number, s.tracking_number,
  s.carrier, s.port_of_entry, s.customs_status, s.status, s.eta, s.actual_arrival_date,
  s.customs_declaration_number, s.notes, s.created_by, s.created_at, s.updated_at,
  po.po_number, po.currency, po.total_amount,
  sup.name AS supplier_name,
  u.name AS created_by_name
`;

async function list({
  organizationId,
  purchaseOrderId,
  status,
  customsStatus,
  search,
  page = 1,
  limit = 20,
  accessibleOrgIds,
}) {
  const where = [];
  const params = [];

  if (!accessibleOrgIds || accessibleOrgIds.length === 0) {
    return { items: [], total: 0, page: Number(page) || 1, limit: Number(limit) || 20 };
  }

  where.push(`s.organization_id IN (${accessibleOrgIds.map(() => '?').join(',')})`);
  params.push(...accessibleOrgIds);

  if (organizationId) {
    where.push('s.organization_id = ?');
    params.push(Number(organizationId));
  }
  if (purchaseOrderId) {
    where.push('s.purchase_order_id = ?');
    params.push(Number(purchaseOrderId));
  }
  if (status) {
    where.push('s.status = ?');
    params.push(status);
  }
  if (customsStatus) {
    where.push('s.customs_status = ?');
    params.push(customsStatus);
  }
  if (search) {
    where.push('(s.shipment_number LIKE ? OR s.tracking_number LIKE ? OR s.carrier LIKE ? OR po.po_number LIKE ?)');
    const term = `%${search}%`;
    params.push(term, term, term, term);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
  const offset = (pageNum - 1) * limitNum;

  const [countRows] = await getPool().query(
    `SELECT COUNT(*) AS total
     FROM import_shipments s
     JOIN purchase_orders po ON po.id = s.purchase_order_id
     JOIN suppliers sup ON sup.id = po.supplier_id
     ${whereSql}`,
    params,
  );

  const [items] = await getPool().query(
    `SELECT ${SHIPMENT_FIELDS}
     FROM import_shipments s
     JOIN purchase_orders po ON po.id = s.purchase_order_id
     JOIN suppliers sup ON sup.id = po.supplier_id
     LEFT JOIN users u ON u.id = s.created_by
     ${whereSql}
     ORDER BY s.created_at DESC LIMIT ? OFFSET ?`,
    [...params, limitNum, offset],
  );

  return { items, total: countRows[0].total, page: pageNum, limit: limitNum };
}

async function findById(id) {
  const [rows] = await getPool().query(
    `SELECT ${SHIPMENT_FIELDS}
     FROM import_shipments s
     JOIN purchase_orders po ON po.id = s.purchase_order_id
     JOIN suppliers sup ON sup.id = po.supplier_id
     LEFT JOIN users u ON u.id = s.created_by
     WHERE s.id = ? LIMIT 1`,
    [id],
  );
  return rows[0] || null;
}

async function findByShipmentNumber(organizationId, shipmentNumber) {
  const [rows] = await getPool().query(
    'SELECT id FROM import_shipments WHERE organization_id = ? AND shipment_number = ? LIMIT 1',
    [organizationId, shipmentNumber],
  );
  return rows[0] || null;
}

async function create(data) {
  const [res] = await getPool().query(
    `INSERT INTO import_shipments (
       organization_id, purchase_order_id, shipment_number, tracking_number,
       carrier, port_of_entry, customs_status, status, eta, actual_arrival_date,
       customs_declaration_number, notes, created_by
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.organizationId,
      data.purchaseOrderId,
      data.shipmentNumber,
      data.trackingNumber ?? null,
      data.carrier ?? null,
      data.portOfEntry ?? null,
      data.customsStatus || 'pending',
      data.status || 'in_transit',
      data.eta ?? null,
      data.actualArrivalDate ?? null,
      data.customsDeclarationNumber ?? null,
      data.notes ?? null,
      data.createdBy,
    ],
  );
  return res.insertId;
}

async function update(id, data) {
  const fields = [];
  const params = [];

  const mappings = {
    trackingNumber: 'tracking_number',
    carrier: 'carrier',
    portOfEntry: 'port_of_entry',
    customsStatus: 'customs_status',
    status: 'status',
    eta: 'eta',
    actualArrivalDate: 'actual_arrival_date',
    customsDeclarationNumber: 'customs_declaration_number',
    notes: 'notes',
  };

  for (const [key, col] of Object.entries(mappings)) {
    if (data[key] !== undefined) {
      fields.push(`${col} = ?`);
      params.push(data[key]);
    }
  }

  if (fields.length === 0) return;

  params.push(id);
  await getPool().query(`UPDATE import_shipments SET ${fields.join(', ')} WHERE id = ?`, params);
}

export default {
  list,
  findById,
  findByShipmentNumber,
  create,
  update,
};
