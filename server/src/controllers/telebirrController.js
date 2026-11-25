import telebirrService from '../services/telebirrService.js';

async function getConfig(req, res, next) {
  try {
    const config = telebirrService.getConfig();
    res.json({ success: true, data: config });
  } catch (err) {
    next(err);
  }
}

async function initialize(req, res, next) {
  try {
    const result = await telebirrService.initializeTransaction(req.body ?? {}, req.user.id);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function verify(req, res, next) {
  try {
    const result = await telebirrService.verifyTransaction(req.params.merchOrderId, req.user.id);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function webhook(req, res, next) {
  try {
    const result = await telebirrService.handleWebhook(req.body, req.headers);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function getTransactions(req, res, next) {
  try {
    const { referenceType, referenceId } = req.query;
    const result = await telebirrService.getTransactionsByReference(referenceType, referenceId, req.user.id);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export default {
  getConfig,
  initialize,
  verify,
  webhook,
  getTransactions,
};
