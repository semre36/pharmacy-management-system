import { Router } from 'express';
import importShipmentController from '../controllers/importShipmentController.js';
import authenticate from '../middleware/authenticate.js';
import requirePermission from '../middleware/requirePermission.js';

const router = Router();

router.use(authenticate);

router.get('/import-shipments', requirePermission('import_shipment.view'), importShipmentController.list);
router.get('/import-shipments/:id', requirePermission('import_shipment.view'), importShipmentController.getById);
router.post('/import-shipments', requirePermission('import_shipment.manage'), importShipmentController.create);
router.patch('/import-shipments/:id', requirePermission('import_shipment.manage'), importShipmentController.update);

export default router;
