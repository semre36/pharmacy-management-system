import { Telebirr, Config } from '@melakudemeke/telebirr-js';
import env from '../config/env.js';
import AppError from '../errors/AppError.js';
import ValidationError from '../errors/ValidationError.js';
import { getPool } from '../database/pool.js';
import authorizationService from './authorizationService.js';
import { paymentService } from './paymentService.js';
import logger from '../utils/logger.js';

function roundTo2(num) {
  return Math.round((Number(num) + Number.EPSILON) * 100) / 100;
}

async function getScopeSets(userId) {
  const scope = await authorizationService.getUserScope(userId);
  return {
    orgIds: [...scope.organizationIds],
    branchIds: [...scope.branchIds],
    warehouseIds: [...scope.warehouseIds],
  };
}

async function getAccessibleOrgIds(sets, connection) {
  const runner = connection || getPool();
  const orgIds = new Set(sets.orgIds);
  if (sets.branchIds.length > 0) {
    const [bRows] = await runner.query(
      `SELECT DISTINCT organization_id FROM branches WHERE id IN (${sets.branchIds.map(() => '?').join(',')})`,
      sets.branchIds,
    );
    bRows.forEach((r) => orgIds.add(Number(r.organization_id)));
  }
  return orgIds;
}

let telebirrClientInstance = null;

function getTelebirrClient() {
  if (telebirrClientInstance) return telebirrClientInstance;

  const { fabricAppId, appSecret, merchantAppId, shortCode, privateKey, environment } = env.telebirr;
  if (!fabricAppId || !appSecret || !merchantAppId || !shortCode || !privateKey) {
    return null;
  }

  const notifyUrl = `${env.clientUrl ? env.clientUrl.replace(/\/+$/, '') : 'http://localhost:5000'}/api/v1/payments/telebirr/webhook`;
  const redirectUrl = `${env.clientUrl ? env.clientUrl.replace(/\/+$/, '') : 'http://localhost:5173'}/payments/telebirr/success`;

  const config = new Config({
    environment: environment || 'test',
    fabricAppId,
    appSecret,
    merchantAppId,
    merchantCode: shortCode,
    privateKey,
    notifyUrl,
    redirectUrl,
    verifySsl: false,
  });

  telebirrClientInstance = new Telebirr(config);
  return telebirrClientInstance;
}

export const telebirrService = {
  getConfig() {
    const isConfigured = Boolean(
      env.telebirr.fabricAppId &&
      env.telebirr.appSecret &&
      env.telebirr.merchantAppId &&
      env.telebirr.shortCode &&
      env.telebirr.privateKey
    );
    return {
      enabled: isConfigured,
      environment: env.telebirr.environment || 'test',
      shortCode: env.telebirr.shortCode || '',
      merchantAppId: env.telebirr.merchantAppId || '',
    };
  },

  async initializeTransaction(input, userId) {
    const client = getTelebirrClient();
    if (!client) {
      throw new AppError('Telebirr payment gateway is not configured on the server', {
        statusCode: 503,
        code: 'TELEBIRR_NOT_CONFIGURED',
      });
    }

    const referenceType = String(input.referenceType || '').toLowerCase();
    const referenceId = Number(input.referenceId);
    if (!['sale', 'dispensing', 'receivable'].includes(referenceType) || !referenceId) {
      throw new ValidationError('Validation failed', [
        { field: 'referenceType', message: 'Valid referenceType (sale, dispensing, receivable) and referenceId are required' },
      ]);
    }

    const amount = roundTo2(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new ValidationError('Validation failed', [
        { field: 'amount', message: 'Payment amount must be greater than zero' },
      ]);
    }

    const pool = getPool();
    let targetOrgId = null;
    let targetBranchId = null;
    let targetCustomerId = null;
    let referenceNumber = '';
    let customerName = input.customerName || '';
    let customerPhone = input.customerPhone || '';

    // Verify target reference and permissions
    if (referenceType === 'sale') {
      const [rows] = await pool.query(
        'SELECT s.*, c.name AS customer_name, c.telephone AS customer_phone FROM sales s LEFT JOIN customers c ON s.customer_id = c.id WHERE s.id = ?',
        [referenceId],
      );
      const sale = rows[0];
      if (!sale) throw new AppError('Sale not found', { statusCode: 404, code: 'SALE_NOT_FOUND' });
      if (sale.status === 'cancelled' || sale.status === 'voided') {
        throw new AppError(`Cannot initiate payment against ${sale.status} sale`, { statusCode: 409, code: 'PAYMENT_NOT_ELIGIBLE' });
      }

      const outstanding = roundTo2(Number(sale.total_amount) - Number(sale.paid_amount || 0));
      if (outstanding <= 0.000001) {
        throw new AppError('Sale is already fully settled', { statusCode: 409, code: 'PAYMENT_ALREADY_PROCESSED' });
      }
      if (amount > outstanding) {
        throw new AppError(`Amount (${amount} ETB) exceeds outstanding balance (${outstanding} ETB)`, {
          statusCode: 400,
          code: 'PAYMENT_AMOUNT_INVALID',
        });
      }

      targetOrgId = sale.organization_id;
      targetBranchId = sale.branch_id;
      targetCustomerId = sale.customer_id;
      referenceNumber = sale.sale_number;
      if (!customerName && sale.customer_name) customerName = sale.customer_name;
      if (!customerPhone && sale.customer_phone) customerPhone = sale.customer_phone;
    } else if (referenceType === 'dispensing') {
      const [rows] = await pool.query(
        'SELECT d.*, p.first_name, p.last_name, p.phone FROM dispensings d LEFT JOIN patients p ON d.patient_id = p.id WHERE d.id = ?',
        [referenceId],
      );
      const dispensing = rows[0];
      if (!dispensing) throw new AppError('Dispensing not found', { statusCode: 404, code: 'DISPENSING_NOT_FOUND' });
      if (dispensing.status !== 'verified' && dispensing.status !== 'payment_pending') {
        throw new AppError('Dispensing must be verified before payment', { statusCode: 409, code: 'PAYMENT_NOT_ELIGIBLE' });
      }

      const outstanding = roundTo2(Number(dispensing.total_amount) - Number(dispensing.paid_amount || 0));
      if (outstanding <= 0.000001) {
        throw new AppError('Dispensing is already fully settled', { statusCode: 409, code: 'PAYMENT_ALREADY_PROCESSED' });
      }
      if (amount > outstanding) {
        throw new AppError(`Amount (${amount} ETB) exceeds outstanding balance (${outstanding} ETB)`, {
          statusCode: 400,
          code: 'PAYMENT_AMOUNT_INVALID',
        });
      }

      targetOrgId = dispensing.organization_id;
      targetBranchId = dispensing.branch_id;
      referenceNumber = dispensing.dispensing_number;
      if (!customerName && dispensing.first_name) customerName = `${dispensing.first_name} ${dispensing.last_name || ''}`.trim();
      if (!customerPhone && dispensing.phone) customerPhone = dispensing.phone;
    } else if (referenceType === 'receivable') {
      const [rows] = await pool.query(
        'SELECT cr.*, c.name AS customer_name, c.telephone AS customer_phone FROM customer_receivables cr LEFT JOIN customers c ON cr.customer_id = c.id WHERE cr.id = ?',
        [referenceId],
      );
      const rec = rows[0];
      if (!rec) throw new AppError('Receivable not found', { statusCode: 404, code: 'RECEIVABLE_NOT_FOUND' });
      if (rec.status === 'paid' || rec.status === 'cancelled') {
        throw new AppError(`Receivable is already ${rec.status}`, { statusCode: 409, code: 'PAYMENT_ALREADY_PROCESSED' });
      }

      const outstanding = roundTo2(Number(rec.balance_amount));
      if (amount > outstanding) {
        throw new AppError(`Amount (${amount} ETB) exceeds receivable balance (${outstanding} ETB)`, {
          statusCode: 400,
          code: 'PAYMENT_AMOUNT_INVALID',
        });
      }

      targetOrgId = rec.organization_id;
      targetBranchId = rec.branch_id;
      targetCustomerId = rec.customer_id;
      referenceNumber = rec.receivable_number;
      if (!customerName && rec.customer_name) customerName = rec.customer_name;
      if (!customerPhone && rec.customer_phone) customerPhone = rec.customer_phone;
    }

    // Verify scope access
    const sets = await getScopeSets(userId);
    const orgIds = await getAccessibleOrgIds(sets);

    if (targetOrgId && !orgIds.has(Number(targetOrgId))) {
      throw new AppError('You do not have access to this organization', { statusCode: 403, code: 'FORBIDDEN' });
    }
    if (
      targetBranchId &&
      sets.branchIds.length > 0 &&
      !sets.branchIds.includes(Number(targetBranchId)) &&
      !sets.orgIds.includes(Number(targetOrgId))
    ) {
      throw new AppError('You do not have access to this branch', { statusCode: 403, code: 'FORBIDDEN' });
    }

    if (!targetOrgId) targetOrgId = sets.orgIds[0] || Array.from(orgIds)[0] || 1;
    if (!targetBranchId) targetBranchId = sets.branchIds[0] || 1;

    // Generate strict alphanumeric merchOrderId for Telebirr
    const merchOrderId = `TB${targetOrgId}${Date.now()}${Math.floor(100 + Math.random() * 900)}`;
    const title = `PharmacyOrder${referenceType.charAt(0).toUpperCase() + referenceType.slice(1)}`;

    let checkoutResult = null;
    try {
      checkoutResult = await client.createCheckoutUrl(
        title,
        amount.toFixed(2),
        merchOrderId,
      );
    } catch (err) {
      logger.error('Failed to communicate with Telebirr API', { error: err.message, stack: err.stack });
      throw new AppError(`Telebirr gateway error: ${err.message}`, {
        statusCode: 502,
        code: 'TELEBIRR_GATEWAY_ERROR',
      });
    }

    const checkoutUrl = checkoutResult.checkoutUrl;
    const prepayId = checkoutResult.prepayId || null;

    // Insert into telebirr_transactions
    await pool.query(
      `INSERT INTO telebirr_transactions
        (organization_id, branch_id, merch_order_id, reference_type, reference_id, amount, currency, status, checkout_url, prepay_id, customer_id, customer_name, customer_phone, raw_response, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 'ETB', 'pending', ?, ?, ?, ?, ?, ?, ?)`,
      [
        targetOrgId,
        targetBranchId,
        merchOrderId,
        referenceType,
        referenceId,
        amount,
        checkoutUrl,
        prepayId,
        targetCustomerId,
        customerName || null,
        customerPhone || null,
        JSON.stringify(checkoutResult),
        userId,
      ],
    );

    logger.info('Telebirr transaction initialized', { merchOrderId, amount, checkoutUrl, prepayId });

    return {
      merchOrderId,
      checkoutUrl,
      prepayId,
      amount,
      currency: 'ETB',
      referenceType,
      referenceId,
      status: 'pending',
    };
  },

  async verifyTransaction(merchOrderId, userId) {
    const client = getTelebirrClient();
    if (!client) {
      throw new AppError('Telebirr payment gateway is not configured on the server', {
        statusCode: 503,
        code: 'TELEBIRR_NOT_CONFIGURED',
      });
    }

    const pool = getPool();
    const [rows] = await pool.query(
      'SELECT * FROM telebirr_transactions WHERE merch_order_id = ? LIMIT 1',
      [merchOrderId],
    );
    const tx = rows[0];
    if (!tx) {
      throw new AppError('Telebirr transaction reference not found', {
        statusCode: 404,
        code: 'TX_NOT_FOUND',
      });
    }

    // Idempotent return if already succeeded
    if (tx.status === 'success' && tx.payment_id) {
      const existingPayment = await paymentService.getPaymentById(tx.payment_id, userId);
      return {
        verified: true,
        status: 'success',
        alreadyProcessed: true,
        payment: existingPayment,
      };
    }

    let orderStatus = null;
    try {
      orderStatus = await client.getOrderStatus(merchOrderId);
    } catch (err) {
      logger.error('Failed to query Telebirr order status', { merchOrderId, error: err.message });
      throw new AppError(`Telebirr verification connection failed: ${err.message}`, {
        statusCode: 502,
        code: 'TELEBIRR_GATEWAY_UNAVAILABLE',
      });
    }

    if (orderStatus.paid) {
      const verifiedAmount = Number(orderStatus.amount || tx.amount);
      const telebirrRef = orderStatus.transId || orderStatus.paymentOrderId || merchOrderId;

      // Create ERP completed payment
      const paymentResult = await paymentService.createPayment(
        {
          branchId: tx.branch_id,
          referenceType: tx.reference_type,
          referenceId: tx.reference_id,
          amount: verifiedAmount,
          paymentMethod: 'telebirr',
          status: 'completed',
          externalReference: telebirrRef,
          notes: `Paid online via Telebirr Gateway (TransId: ${orderStatus.transId || 'N/A'}, Order: ${merchOrderId})`,
          customerId: tx.customer_id,
        },
        userId || tx.created_by,
      );

      // Update transaction status
      await pool.query(
        `UPDATE telebirr_transactions
         SET status = 'success',
             trans_id = ?,
             payment_order_id = ?,
             payment_id = ?,
             raw_response = ?
         WHERE id = ?`,
        [
          orderStatus.transId || null,
          orderStatus.paymentOrderId || null,
          paymentResult.id,
          JSON.stringify(orderStatus),
          tx.id,
        ],
      );

      logger.info('Telebirr transaction successfully verified and settled', {
        merchOrderId,
        paymentId: paymentResult.id,
      });

      return {
        verified: true,
        status: 'success',
        payment: paymentResult,
        transId: orderStatus.transId,
      };
    }

    if (orderStatus.failed || orderStatus.cancelled) {
      const statusToSet = orderStatus.cancelled ? 'failed' : 'failed';
      await pool.query(
        'UPDATE telebirr_transactions SET status = ?, raw_response = ? WHERE id = ?',
        [statusToSet, JSON.stringify(orderStatus), tx.id],
      );
    }

    return {
      verified: false,
      status: orderStatus.tradeStatus || 'WAIT_PAY',
      message: `Transaction is currently ${orderStatus.tradeStatus || 'WAIT_PAY'}`,
    };
  },

  async handleWebhook(body, headers) {
    const client = getTelebirrClient();
    if (!client) {
      return { received: false, error: 'Telebirr client not configured' };
    }

    let merchOrderId = body?.merch_order_id || body?.out_trade_no;
    if (!merchOrderId && typeof body === 'string') {
      try {
        const parsed = JSON.parse(body);
        merchOrderId = parsed?.merch_order_id || parsed?.out_trade_no;
      } catch {
        // ignore parse error
      }
    }

    if (!merchOrderId) {
      return { received: false, error: 'No merch_order_id found in webhook notification' };
    }

    const pool = getPool();
    const [rows] = await pool.query('SELECT created_by FROM telebirr_transactions WHERE merch_order_id = ? LIMIT 1', [merchOrderId]);
    const fallbackUserId = rows[0]?.created_by || 1;

    return this.verifyTransaction(merchOrderId, fallbackUserId);
  },

  async getTransactionsByReference(referenceType, referenceId, userId) {
    if (!referenceType || !referenceId) {
      throw new ValidationError('Validation failed', [
        { field: 'referenceType', message: 'referenceType is required' },
        { field: 'referenceId', message: 'referenceId is required' },
      ]);
    }
    const pool = getPool();
    const [rows] = await pool.query(
      'SELECT id, organization_id, branch_id, merch_order_id, reference_type, reference_id, amount, currency, status, checkout_url, prepay_id, trans_id, payment_order_id, payment_id, created_at, updated_at FROM telebirr_transactions WHERE reference_type = ? AND reference_id = ? ORDER BY id DESC LIMIT 10',
      [String(referenceType).toLowerCase(), Number(referenceId)],
    );
    return rows;
  },
};

export default telebirrService;
