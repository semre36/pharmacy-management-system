-- Task: Import Shipment tracking permissions

INSERT INTO permissions (id, code, module, resource, action, description) VALUES
(193, 'import_shipment.view',   'procurement', 'import_shipment', 'view',   'View import shipments and customs clearance status'),
(194, 'import_shipment.manage', 'procurement', 'import_shipment', 'manage', 'Create and update import shipment tracking and milestones')
ON DUPLICATE KEY UPDATE description = VALUES(description);

-- Grant to System Administrator
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'SYSTEM_ADMINISTRATOR' AND p.id IN (193, 194);

-- Grant to Procurement Officer and Storekeeper
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code IN ('PROCUREMENT_OFFICER', 'STOREKEEPER', 'BRANCH_MANAGER') AND p.id IN (193, 194);
