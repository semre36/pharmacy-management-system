-- Task: Extend procurement with supplier trade fields and import shipments tracking

ALTER TABLE suppliers
  ADD COLUMN IF NOT EXISTS payment_terms VARCHAR(100) NULL AFTER notes,
  ADD COLUMN IF NOT EXISTS lead_time_days INT UNSIGNED NULL AFTER payment_terms,
  ADD COLUMN IF NOT EXISTS preferred_currency VARCHAR(3) NOT NULL DEFAULT 'ETB' AFTER lead_time_days;

CREATE TABLE IF NOT EXISTS import_shipments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  organization_id INT UNSIGNED NOT NULL,
  purchase_order_id INT UNSIGNED NOT NULL,
  shipment_number VARCHAR(60) NOT NULL,
  tracking_number VARCHAR(100) NULL,
  carrier VARCHAR(100) NULL,
  port_of_entry VARCHAR(100) NULL,
  customs_status ENUM('pending', 'under_review', 'cleared', 'held', 'rejected') NOT NULL DEFAULT 'pending',
  status ENUM('in_transit', 'customs_hold', 'arrived_at_port', 'cleared', 'delivered', 'cancelled') NOT NULL DEFAULT 'in_transit',
  eta DATE NULL,
  actual_arrival_date DATE NULL,
  customs_declaration_number VARCHAR(100) NULL,
  notes TEXT NULL,
  created_by INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_shipment_org_number (organization_id, shipment_number),
  KEY idx_shipment_po (purchase_order_id),
  KEY idx_shipment_status (status),
  KEY idx_shipment_customs (customs_status),
  CONSTRAINT fk_shipment_org FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_shipment_po FOREIGN KEY (purchase_order_id) REFERENCES purchase_orders (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_shipment_creator FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
