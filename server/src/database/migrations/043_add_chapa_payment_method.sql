-- Migration 043: Add Chapa payment gateway support and transaction log table

ALTER TABLE payments MODIFY COLUMN payment_method ENUM('cash', 'card', 'bank_transfer', 'mobile_money', 'chapa') NOT NULL;
ALTER TABLE refunds MODIFY COLUMN refund_method ENUM('cash', 'card', 'bank_transfer', 'mobile_money', 'credit_adjustment', 'chapa') NOT NULL;

CREATE TABLE IF NOT EXISTS chapa_transactions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  organization_id INT UNSIGNED NOT NULL,
  branch_id INT UNSIGNED NOT NULL,
  tx_ref VARCHAR(100) NOT NULL,
  reference_type ENUM('sale', 'dispensing', 'receivable') NOT NULL,
  reference_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  currency VARCHAR(3) NOT NULL DEFAULT 'ETB',
  status ENUM('pending', 'success', 'failed') NOT NULL DEFAULT 'pending',
  checkout_url VARCHAR(500) NULL,
  chapa_reference VARCHAR(100) NULL,
  payment_id BIGINT UNSIGNED NULL,
  customer_id INT UNSIGNED NULL,
  customer_email VARCHAR(255) NULL,
  customer_name VARCHAR(255) NULL,
  customer_phone VARCHAR(50) NULL,
  raw_response JSON NULL,
  created_by INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_chapa_tx_ref (tx_ref),
  KEY idx_chapa_ref (reference_type, reference_id),
  KEY idx_chapa_status (status),
  KEY idx_chapa_payment_id (payment_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
