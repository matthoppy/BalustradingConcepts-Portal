-- Handrail line (Dec 2026): placeholder parts with no price yet.
-- The handrail calculator flags them as missing prices until real costs are entered.
INSERT OR IGNORE INTO components (code, description, unit) VALUES
  ('HR-COAT-M', 'Powder coat handrail tube, per metre (placeholder, price to confirm)', 'm'),
  ('HR-FIX-WALL', 'Wall bracket fixing set (placeholder, price to confirm)', 'each'),
  ('HR-ANCHOR-M10', 'M10 anchor for handrail baseplate (placeholder, price to confirm)', 'each');
