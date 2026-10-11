import logger from '../utils/logger.js';
import notificationService from './notificationService.js';
import { getPool } from '../database/pool.js';

let intervalTimer = null;
let isScanInProgress = false;
let lastScanTimestamp = null;
let lastScanSummary = null;

/**
 * Execute one scan iteration across all active organizations.
 * Exported directly for unit/integration testing without waiting for timer.
 */
export async function runScheduledScanOnce() {
  if (isScanInProgress) {
    logger.warn('[scheduledAlertRunner] Previous scan iteration is still running; skipping overlapping cycle.');
    return { skipped: true, reason: 'CONCURRENT_EXECUTION_BLOCKED' };
  }

  isScanInProgress = true;
  const startTime = Date.now();
  let totalLowStock = 0;
  let totalExpiry = 0;
  let scannedOrganizations = 0;

  try {
    const pool = getPool();
    const [orgRows] = await pool.query(
      "SELECT id, name FROM organizations WHERE status = 'active' ORDER BY id ASC"
    ).catch(() => [[]]);

    const organizations = orgRows.length > 0 ? orgRows : [{ id: 1, name: 'Default Organization' }];

    for (const org of organizations) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const result = await notificationService.scanInventoryAndExpiryAlerts({
          organizationId: org.id,
        });
        totalLowStock += result.lowStockAlerts || 0;
        totalExpiry += result.expiryAlerts || 0;
        scannedOrganizations += 1;
      } catch (orgErr) {
        // Log cleanly without exposing sensitive data
        logger.error('[scheduledAlertRunner] Failed scanning alerts for organization', {
          organizationId: org.id,
          errorMessage: orgErr.message,
        });
      }
    }

    const durationMs = Date.now() - startTime;
    lastScanTimestamp = new Date();
    lastScanSummary = {
      scannedOrganizations,
      totalLowStock,
      totalExpiry,
      durationMs,
    };

    logger.info('[scheduledAlertRunner] Scan completed', lastScanSummary);
    return { skipped: false, ...lastScanSummary };
  } catch (err) {
    logger.error('[scheduledAlertRunner] Unexpected failure during scheduled scan', {
      errorMessage: err.message,
    });
    return { skipped: false, error: err.message };
  } finally {
    isScanInProgress = false;
  }
}

/**
 * Start background timer for periodic scans.
 */
export function startScheduledAlertScanner({
  intervalMs = Number(process.env.ALERT_SCAN_INTERVAL_MS) || 3600000,
  enabled = process.env.ENABLE_SCHEDULED_ALERTS !== 'false' && process.env.NODE_ENV !== 'test',
} = {}) {
  if (intervalTimer) {
    clearInterval(intervalTimer);
    intervalTimer = null;
  }

  if (!enabled) {
    logger.info('[scheduledAlertRunner] Scheduled alert runner is disabled for this environment');
    return null;
  }

  logger.info('[scheduledAlertRunner] Starting background alert scanner', { intervalMs });
  intervalTimer = setInterval(() => {
    runScheduledScanOnce().catch((err) => {
      logger.error('[scheduledAlertRunner] Unhandled scan rejection', { errorMessage: err.message });
    });
  }, intervalMs);

  if (intervalTimer.unref) {
    intervalTimer.unref();
  }

  return intervalTimer;
}

/**
 * Stop background timer cleanly on server shutdown.
 */
export function stopScheduledAlertScanner() {
  if (intervalTimer) {
    clearInterval(intervalTimer);
    intervalTimer = null;
    logger.info('[scheduledAlertRunner] Background alert scanner stopped');
  }
}

/**
 * Return current state for monitoring & tests.
 */
export function getRunnerState() {
  return {
    isScanInProgress,
    isActive: intervalTimer !== null,
    lastScanTimestamp,
    lastScanSummary,
  };
}

export default {
  runScheduledScanOnce,
  startScheduledAlertScanner,
  stopScheduledAlertScanner,
  getRunnerState,
};
