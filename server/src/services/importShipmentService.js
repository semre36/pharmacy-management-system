import AppError from '../errors/AppError.js';
import ValidationError from '../errors/ValidationError.js';
import authorizationService from './authorizationService.js';
import auditService from './auditService.js';
import notificationService from './notificationService.js';
import importShipmentRepository from '../repositories/importShipmentRepository.js';
import purchaseOrderRepository from '../procurement/purchaseOrderRepository.js';
import { getPool } from '../database/pool.js';

const VALID_STATUSES = new Set(['in_transit', 'customs_hold', 'arrived_at_port', 'cleared', 'delivered', 'cancelled']);
const VALID_CUSTOMS_STATUSES = new Set(['pending', 'under_review', 'cleared', 'held', 'rejected']);

async function getAccessibleOrgIds(userId) {
  const scope = await authorizationService.getUserScope(userId);
  const orgIds = new Set(scope.organizationIds);

  if (scope.branchIds.size > 0) {
    const branchArr = [...scope.branchIds];
    const [bRows] = await getPool().query(
      `SELECT DISTINCT organization_id FROM branches WHERE id IN (${branchArr.map(() => '?').join(',')})`,
      branchArr,
    );
    bRows.forEach((r) => orgIds.add(Number(r.organization_id)));
  }

  if (scope.warehouseIds.size > 0) {
    const whArr = [...scope.warehouseIds];
    const [wRows] = await getPool().query(
      `SELECT DISTINCT b.organization_id FROM warehouses w JOIN branches b ON w.branch_id = b.id WHERE w.id IN (${whArr.map(() => '?').join(',')})`,
      whArr,
    );
    wRows.forEach((r) => orgIds.add(Number(r.organization_id)));
  }

  if (orgIds.size === 0) {
    const [uRows] = await getPool().query('SELECT organization_id FROM users WHERE id = ?', [userId]);
    if (uRows[0]?.organization_id) orgIds.add(Number(uRows[0].organization_id));
  }

  return [...orgIds];
}

async function generateShipmentNumber(organizationId) {
  const now = new Date();
  const dateStr = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const rand = Math.floor(1000 + Math.random() * 9000);
    const candidate = `SHP-${organizationId}-${dateStr}-${rand}`;
    // eslint-disable-next-line no-await-in-loop
    const exists = await importShipmentRepository.findByShipmentNumber(organizationId, candidate);
    if (!exists) return candidate;
  }
  throw new AppError('Could not allocate a shipment number, please retry', { statusCode: 500, code: 'SHIPMENT_NUMBER_CONFLICT' });
}

async function list(userId, filters = {}) {
  const accessibleOrgIds = await getAccessibleOrgIds(userId);
  return importShipmentRepository.list({ ...filters, accessibleOrgIds });
}

async function getById(id, userId) {
  const shipment = await importShipmentRepository.findById(id);
  if (!shipment) {
    throw new AppError('Import shipment not found', { statusCode: 404, code: 'SHIPMENT_NOT_FOUND' });
  }

  const accessibleOrgIds = await getAccessibleOrgIds(userId);
  if (!accessibleOrgIds.includes(Number(shipment.organization_id))) {
    throw new AppError('You do not have access to this shipment scope.', { statusCode: 403, code: 'FORBIDDEN' });
  }

  return shipment;
}

async function create(payload, userId) {
  const {
    purchaseOrderId,
    trackingNumber,
    carrier,
    portOfEntry,
    customsStatus = 'pending',
    status = 'in_transit',
    eta,
    customsDeclarationNumber,
    notes,
  } = payload;

  const details = [];
  if (!Number.isInteger(Number(purchaseOrderId)) || Number(purchaseOrderId) <= 0) {
    details.push({ field: 'purchaseOrderId', message: 'A valid purchaseOrderId is required' });
  }
  if (status && !VALID_STATUSES.has(status)) {
    details.push({ field: 'status', message: `Status must be one of: ${[...VALID_STATUSES].join(', ')}` });
  }
  if (customsStatus && !VALID_CUSTOMS_STATUSES.has(customsStatus)) {
    details.push({ field: 'customsStatus', message: `Customs status must be one of: ${[...VALID_CUSTOMS_STATUSES].join(', ')}` });
  }
  if (eta && Number.isNaN(new Date(eta).getTime())) {
    details.push({ field: 'eta', message: 'Invalid estimated arrival date (ETA)' });
  }
  if (details.length > 0) throw new ValidationError('Validation failed', details);

  const po = await purchaseOrderRepository.findById(Number(purchaseOrderId));
  if (!po) {
    throw new AppError('Purchase order not found', { statusCode: 404, code: 'PURCHASE_ORDER_NOT_FOUND' });
  }

  const accessibleOrgIds = await getAccessibleOrgIds(userId);
  if (!accessibleOrgIds.includes(Number(po.organization_id))) {
    throw new AppError('You do not have access to this purchase order scope.', { statusCode: 403, code: 'FORBIDDEN' });
  }

  const shipmentNumber = await generateShipmentNumber(po.organization_id);

  const shipmentId = await importShipmentRepository.create({
    organizationId: po.organization_id,
    purchaseOrderId: po.id,
    shipmentNumber,
    trackingNumber: trackingNumber ? String(trackingNumber).trim() : null,
    carrier: carrier ? String(carrier).trim() : null,
    portOfEntry: portOfEntry ? String(portOfEntry).trim() : null,
    customsStatus,
    status,
    eta: eta || null,
    customsDeclarationNumber: customsDeclarationNumber ? String(customsDeclarationNumber).trim() : null,
    notes: notes ? String(notes).trim() : null,
    createdBy: userId,
  });

  const created = await getById(shipmentId, userId);

  await auditService.log({
    organizationId: po.organization_id,
    branchId: po.branch_id,
    actorUserId: userId,
    action: 'import_shipment.created',
    resourceType: 'import_shipment',
    resourceId: shipmentId,
    resourceReference: shipmentNumber,
    details: { purchaseOrderId: po.id, carrier, trackingNumber, portOfEntry, eta },
  }).catch(() => {});

  return created;
}

async function update(id, payload, userId) {
  const existing = await getById(id, userId);

  const details = [];
  if (payload.status !== undefined && !VALID_STATUSES.has(payload.status)) {
    details.push({ field: 'status', message: `Status must be one of: ${[...VALID_STATUSES].join(', ')}` });
  }
  if (payload.customsStatus !== undefined && !VALID_CUSTOMS_STATUSES.has(payload.customsStatus)) {
    details.push({ field: 'customsStatus', message: `Customs status must be one of: ${[...VALID_CUSTOMS_STATUSES].join(', ')}` });
  }
  if (payload.eta !== undefined && payload.eta !== null && Number.isNaN(new Date(payload.eta).getTime())) {
    details.push({ field: 'eta', message: 'Invalid estimated arrival date (ETA)' });
  }
  if (payload.actualArrivalDate !== undefined && payload.actualArrivalDate !== null && Number.isNaN(new Date(payload.actualArrivalDate).getTime())) {
    details.push({ field: 'actualArrivalDate', message: 'Invalid actual arrival date' });
  }
  if (details.length > 0) throw new ValidationError('Validation failed', details);

  await importShipmentRepository.update(id, payload);

  const updated = await getById(id, userId);

  await auditService.log({
    organizationId: updated.organization_id,
    actorUserId: userId,
    action: 'import_shipment.updated',
    resourceType: 'import_shipment',
    resourceId: updated.id,
    resourceReference: updated.shipment_number,
    beforeValues: { status: existing.status, customsStatus: existing.customs_status, eta: existing.eta },
    afterValues: { status: updated.status, customsStatus: updated.customs_status, eta: updated.eta },
  }).catch(() => {});

  if (payload.status === 'arrived_at_port' || payload.customsStatus === 'cleared') {
    await notificationService.notifyByPermission({
      organizationId: updated.organization_id,
      permission: 'goods_receipt.create',
      type: 'shipment_cleared',
      title: `Import Shipment ${updated.shipment_number} ${payload.customsStatus === 'cleared' ? 'Customs Cleared' : 'Arrived at Port'}`,
      message: `Shipment ${updated.shipment_number} for PO ${updated.po_number} is ready for receipt/inspection.`,
      severity: 'info',
      resourceType: 'import_shipment',
      resourceId: updated.id,
      resourceReference: updated.shipment_number,
      actionUrl: `/procurement/shipments/${updated.id}`,
      dedupKey: `shipment:${updated.id}:${payload.status || payload.customsStatus}`,
    }).catch(() => {});
  }

  return updated;
}

export default {
  list,
  getById,
  create,
  update,
};
