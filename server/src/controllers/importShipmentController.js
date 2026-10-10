import importShipmentService from '../services/importShipmentService.js';
import { parseIdParam } from '../utils/parseId.js';

async function list(req, res, next) {
  try {
    const data = await importShipmentService.list(req.user.id, {
      organizationId: req.query.organizationId,
      purchaseOrderId: req.query.purchaseOrderId,
      status: req.query.status,
      customsStatus: req.query.customsStatus,
      search: req.query.search,
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function getById(req, res, next) {
  try {
    const shipment = await importShipmentService.getById(parseIdParam(req.params.id), req.user.id);
    res.json({ success: true, data: { shipment } });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const shipment = await importShipmentService.create(req.body ?? {}, req.user.id);
    res.status(201).json({ success: true, data: { shipment } });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const shipment = await importShipmentService.update(parseIdParam(req.params.id), req.body ?? {}, req.user.id);
    res.json({ success: true, data: { shipment } });
  } catch (err) {
    next(err);
  }
}

export default {
  list,
  getById,
  create,
  update,
};
