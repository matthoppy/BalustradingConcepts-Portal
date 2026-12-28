-- Handrail line (Dec 2026): placeholder parts with no price yet.
-- The handrail calculator flags them as missing prices until real costs are entered.
INSERT OR IGNORE INTO components (code, description, unit) VALUES
  ('HR-COAT-M', 'Powder coat handrail tube, per metre (placeholder, price to confirm)', 'm'),
  ('HR-FIX-WALL', 'Wall bracket fixing set (placeholder, price to confirm)', 'each'),
  ('HR-ANCHOR-M10', 'M10 anchor for handrail baseplate (placeholder, price to confirm)', 'each'),
  ('HR-BEND-SS', 'Bend in stainless handrail tube (placeholder, price to confirm)', 'each');
INSERT OR IGNORE INTO profiles (code, description, library, classification, stock_length_mm) VALUES
  ('HR-SS38-M', 'Stainless handrail tube 38.1 satin (placeholder, price to confirm)', 'HANDRAIL', 'ROUND T', 6000),
  ('HR-SS51-M', 'Stainless handrail tube 50.8 satin (placeholder, price to confirm)', 'HANDRAIL', 'ROUND T', 6000);
