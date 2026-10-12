import crypto from 'node:crypto';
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

export const chapaService = {
  getConfig() {
    return {
      publicKey: env.chapa.publicKey,
      enabled: Boolean(env.chapa.secretKey),
      baseUrl: env.chapa.baseUrl,
    };
  },

  async initializeTransaction(input, userId) {
    if (!env.chapa.secretKey) {
      throw new AppError('Chapa payment gateway is not configured on the server', {
        statusCode: 503,
        code: 'CHAPA_NOT_CONFIGURED',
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
    let customerEmail = input.customerEmail || '';
    let customerPhone = input.customerPhone || '';

    // Verify target reference and permissions
    if (referenceType === 'sale') {
      const [rows] = await pool.query(
        'SELECT s.*, c.name AS customer_name, c.email AS customer_email, c.telephone AS customer_phone FROM sales s LEFT JOIN customers c ON s.customer_id = c.id WHERE s.id = ?',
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
      if (!customerEmail && sale.customer_email) customerEmail = sale.customer_email;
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
        'SELECT cr.*, c.name AS customer_name, c.email AS customer_email, c.telephone AS customer_phone FROM customer_receivables cr LEFT JOIN customers c ON cr.customer_id = c.id WHERE cr.id = ?',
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
      if (!customerEmail && rec.customer_email) customerEmail = rec.customer_email;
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

    if (!targetOrgId) {
      targetOrgId = sets.orgIds[0] || Array.from(orgIds)[0] || 1;
    }
    if (!targetBranchId) {
      targetBranchId = sets.branchIds[0] || 1;
    }

    const txRef = `CHAPA-${targetOrgId}-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const splitName = (customerName || 'Valued Customer').trim().split(/\s+/);
    const firstName = splitName[0] || 'Valued';
    const lastName = splitName.slice(1).join(' ') || 'Customer';

    // Validate email format
    const isValidEmail = (val) => typeof val === 'string' && /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(val.trim());
    let emailToUse = (customerEmail || '').trim();
    if (emailToUse && !isValidEmail(emailToUse)) {
      throw new ValidationError('Validation failed', [
        { field: 'customerEmail', message: 'Please enter a valid email address (e.g. name@gmail.com)' },
      ]);
    }
    if (!emailToUse) {
      emailToUse = `customer-${Date.now()}@gmail.com`;
    }

    const callbackUrl = `${env.clientUrl ? env.clientUrl.replace(/\/+$/, '') : 'http://localhost:5000'}/api/v1/payments/chapa/webhook`;
    const defaultSuccessUrl = `${env.clientUrl ? env.clientUrl.replace(/\/+$/, '') : 'http://localhost:5173'}/payments/chapa/success?tx_ref=${txRef}`;
    let returnUrl = defaultSuccessUrl;
    if (input.returnUrl && !input.returnUrl.includes('placeholder')) {
      const baseReturn = input.returnUrl.trim();
      returnUrl = baseReturn.includes('tx_ref=')
        ? baseReturn
        : `${baseReturn}${baseReturn.includes('?') ? '&' : '?'}tx_ref=${txRef}`;
    }

    const safeDesc = `Payment ${referenceType.toUpperCase()} ${String(referenceNumber || referenceId).replace(/[^a-zA-Z0-9-_. ]/g, '')}`.slice(0, 100);

    const chapaPayload = {
      amount: String(amount),
      currency: 'ETB',
      email: emailToUse,
      first_name: firstName,
      last_name: lastName,
      phone_number: customerPhone || undefined,
      tx_ref: txRef,
      callback_url: callbackUrl,
      return_url: returnUrl,
      customization: {
        title: 'Pharmacy ERP',
        description: safeDesc,
      },
    };

    let checkoutUrl = '';
    let rawResponse = null;

    try {
      const resp = await fetch(`${env.chapa.baseUrl}/transaction/initialize`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.chapa.secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(chapaPayload),
      });

      const data = await resp.json();
      rawResponse = data;

      if (data && data.status === 'success' && data.data?.checkout_url) {
        checkoutUrl = data.data.checkout_url;
      } else {
        logger.warn('Chapa initialize returned non-success response', { data });
        // Format error response nicely
        let errDetail = '';
        if (typeof data?.message === 'string') {
          errDetail = data.message;
        } else if (typeof data?.message === 'object' && data.message !== null) {
          errDetail = Object.entries(data.message)
            .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
            .join('; ');
        }
        throw new AppError(`Chapa gateway error: ${errDetail || 'Payment initialization rejected by Chapa'}`, {
          statusCode: 400,
          code: 'CHAPA_API_ERROR',
        });
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
      logger.error('Failed to communicate with Chapa API', { error: err.message });
      throw new AppError(`Unable to reach Chapa payment service: ${err.message}`, {
        statusCode: 502,
        code: 'CHAPA_GATEWAY_UNAVAILABLE',
      });
    }

    // Insert into chapa_transactions
    await pool.query(
      `INSERT INTO chapa_transactions
        (organization_id, branch_id, tx_ref, reference_type, reference_id, amount, currency, status, checkout_url, customer_id, customer_email, customer_name, customer_phone, raw_response, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 'ETB', 'pending', ?, ?, ?, ?, ?, ?, ?)`,
      [
        targetOrgId,
        targetBranchId,
        txRef,
        referenceType,
        referenceId,
        amount,
        checkoutUrl,
        targetCustomerId,
        emailToUse,
        `${firstName} ${lastName}`,
        customerPhone || null,
        JSON.stringify(rawResponse),
        userId,
      ],
    );

    logger.info('Chapa transaction initialized', { txRef, amount, checkoutUrl });

    return {
      txRef,
      checkoutUrl,
      amount,
      currency: 'ETB',
      referenceType,
      referenceId,
      status: 'pending',
    };
  },

  async verifyTransaction(txRef, userId) {
    if (!env.chapa.secretKey) {
      throw new AppError('Chapa payment gateway is not configured on the server', {
        statusCode: 503,
        code: 'CHAPA_NOT_CONFIGURED',
      });
    }

    const pool = getPool();
    const [rows] = await pool.query(
      'SELECT * FROM chapa_transactions WHERE tx_ref = ? LIMIT 1',
      [txRef],
    );
    const tx = rows[0];
    if (!tx) {
      throw new AppError('Chapa transaction reference not found', {
        statusCode: 404,
        code: 'TX_NOT_FOUND',
      });
    }

    // If already verified and payment created, return idempotently
    if (tx.status === 'success' && tx.payment_id) {
      const existingPayment = await paymentService.getPaymentById(tx.payment_id, userId);
      return {
        verified: true,
        status: 'success',
        alreadyProcessed: true,
        payment: existingPayment,
      };
    }

    // Call Chapa verify endpoint
    let chapaData = null;
    try {
      const resp = await fetch(`${env.chapa.baseUrl}/transaction/verify/${txRef}`, {
        headers: {
          Authorization: `Bearer ${env.chapa.secretKey}`,
        },
      });
      const data = await resp.json();
      chapaData = data;
    } catch (err) {
      logger.error('Failed to verify with Chapa API', { txRef, error: err.message });
      throw new AppError(`Chapa verification connection failed: ${err.message}`, {
        statusCode: 502,
        code: 'CHAPA_GATEWAY_UNAVAILABLE',
      });
    }

    const isSuccess = chapaData?.status === 'success' && chapaData?.data?.status === 'success';

    if (isSuccess) {
      const verifiedAmount = Number(chapaData.data.amount || tx.amount);
      const chapaReference = chapaData.data.reference || txRef;

      // Create ERP completed payment
      const paymentResult = await paymentService.createPayment(
        {
          branchId: tx.branch_id,
          referenceType: tx.reference_type,
          referenceId: tx.reference_id,
          amount: verifiedAmount,
          paymentMethod: 'chapa',
          status: 'completed',
          externalReference: chapaReference,
          notes: `Paid online via Chapa Gateway (Ref: ${chapaReference}, tx_ref: ${txRef})`,
          customerId: tx.customer_id,
        },
        userId || tx.created_by,
      );

      // Update transaction status
      await pool.query(
        `UPDATE chapa_transactions
         SET status = 'success',
             chapa_reference = ?,
             payment_id = ?,
             raw_response = ?
         WHERE id = ?`,
        [chapaReference, paymentResult.id, JSON.stringify(chapaData), tx.id],
      );

      logger.info('Chapa transaction successfully verified and settled', {
        txRef,
        paymentId: paymentResult.id,
      });

      return {
        verified: true,
        status: 'success',
        payment: paymentResult,
        chapaReference,
      };
    }

    // If still pending or failed
    const currentStatus = chapaData?.data?.status || (chapaData?.status === 'failed' ? 'failed' : 'pending');
    if (currentStatus === 'failed') {
      await pool.query(
        'UPDATE chapa_transactions SET status = "failed", raw_response = ? WHERE id = ?',
        [JSON.stringify(chapaData), tx.id],
      );
    }

    return {
      verified: false,
      status: currentStatus,
      message: chapaData?.message || `Transaction is currently ${currentStatus}`,
    };
  },

  async handleWebhook(body, headers) {
    const txRef = body?.tx_ref;
    if (!txRef) {
      return { received: false, error: 'No tx_ref in webhook body' };
    }

    // Optional signature check if provided
    const signature = headers?.['x-chapa-signature'];
    if (signature && env.chapa.encryptionKey) {
      const hash = crypto
        .createHmac('sha256', env.chapa.encryptionKey)
        .update(typeof body === 'string' ? body : JSON.stringify(body))
        .digest('hex');
      if (hash !== signature && env.isProduction) {
        logger.warn('Chapa webhook signature mismatch', { signature, hash });
      }
    }

    const pool = getPool();
    const [rows] = await pool.query('SELECT created_by FROM chapa_transactions WHERE tx_ref = ? LIMIT 1', [txRef]);
    const fallbackUserId = rows[0]?.created_by || 1;

    return this.verifyTransaction(txRef, fallbackUserId);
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
      'SELECT id, organization_id, branch_id, tx_ref, reference_type, reference_id, amount, currency, status, checkout_url, chapa_reference, payment_id, created_at, updated_at FROM chapa_transactions WHERE reference_type = ? AND reference_id = ? ORDER BY id DESC LIMIT 10',
      [String(referenceType).toLowerCase(), Number(referenceId)],
    );
    return rows;
  },
};

export default chapaService;
