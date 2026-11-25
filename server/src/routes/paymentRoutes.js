import { Router } from 'express';
import authenticate from '../middleware/authenticate.js';
import requirePermission from '../middleware/requirePermission.js';
import paymentController from '../controllers/paymentController.js';
import chapaController from '../controllers/chapaController.js';
import telebirrController from '../controllers/telebirrController.js';

const router = Router();

// Payment Webhooks (called directly by payment providers without ERP session cookies)
router.post('/payments/chapa/webhook', chapaController.webhook);
router.post('/payments/telebirr/webhook', telebirrController.webhook);

router.use(authenticate);

// Chapa Gateway Endpoints
router.get('/payments/chapa/config', chapaController.getConfig);
router.get('/payments/chapa/transactions', requirePermission('payment.view'), chapaController.getTransactions);
router.post('/payments/chapa/initialize', requirePermission('payment.create'), chapaController.initialize);
router.post('/payments/chapa/verify/:txRef', requirePermission('payment.create'), chapaController.verify);

// Telebirr Gateway Endpoints
router.get('/payments/telebirr/config', telebirrController.getConfig);
router.get('/payments/telebirr/transactions', requirePermission('payment.view'), telebirrController.getTransactions);
router.post('/payments/telebirr/initialize', requirePermission('payment.create'), telebirrController.initialize);
router.post('/payments/telebirr/verify/:merchOrderId', requirePermission('payment.create'), telebirrController.verify);

router.get('/payments', requirePermission('payment.view'), paymentController.list);
router.get('/payments/:id', requirePermission('payment.view'), paymentController.getById);
router.get('/payments/:id/receipt', requirePermission('payment.view'), paymentController.getReceipt);

router.post('/payments', requirePermission('payment.create'), paymentController.create);
router.post('/payments/:id/verify', requirePermission('payment.verify'), paymentController.verify);
router.post('/payments/:id/cancel', requirePermission('payment.cancel'), paymentController.cancel);
router.post('/payments/:id/refund', requirePermission('payment.refund'), paymentController.refund);

export default router;
