-- Handrail line: China wall bracket, estimated landed cost (12 Dec 2026).
-- Supplier range US$4.52 to US$4.90 each at 500 off, about NZ$7.70 to NZ$8.35 at 1.70 NZD/USD,
-- plus an allowance for sea freight, clearance and levies. NZ$10.00 each until a real quote lands.
INSERT OR IGNORE INTO components (code, description, unit) VALUES
  ('HR-BRKT-WALL', 'Handrail wall bracket, China import (estimated landed cost)', 'each');
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from)
  SELECT id, 10.0, 'Handrail estimate 2026-12', '2026-12-12' FROM components WHERE code = 'HR-BRKT-WALL'
  AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
