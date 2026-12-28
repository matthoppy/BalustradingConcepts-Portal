-- Handrail line: parts for 38.1 and 50.8 x 1.5 stainless tube, to come from China (Matt, 28 Dec 2026:
-- "I will get components from china"). The Unex cap and joiner used until now are made for Unex
-- rail and do not fit this tube, and the 300 elbows bought on WJ2025105331 fit 44.5 x 1.5 tube only.
--
-- Costs are ESTIMATES, not quotes, landed excl. GST at US$0.54: ABLinox's online price ranges and our
-- last elbow price, plus a share of NZ$1,800 for freight, customs and delivery on a US$3,470 order.
--   90° elbow US$4.50, adjustable joint US$5.50, end cap US$1.50, joiner US$2.20
-- Replace them when ABLinox quote. The sell prices are set in src/handrail/engine.ts.
UPDATE components
   SET description = 'Handrail 90° elbow, satin stainless, for 38.1 and 50.8 x 1.5 tube (China, estimated cost)'
 WHERE code = 'HR-ELBOW-90';
UPDATE components
   SET description = 'Handrail adjustable joint, stainless, for a level end on a stair rail (China, estimated cost)'
 WHERE code = 'HR-ELBOW-ANG';
INSERT OR IGNORE INTO components (code, description, unit) VALUES
  ('HR-CAP-SS38', 'Handrail end cap, satin stainless, for 38.1 x 1.5 tube (China, estimated cost)', 'each'),
  ('HR-CAP-SS51', 'Handrail end cap, satin stainless, for 50.8 x 1.5 tube (China, estimated cost)', 'each'),
  ('HR-JOIN-SS', 'Handrail straight joiner, stainless, for 38.1 and 50.8 x 1.5 tube (China, estimated cost)', 'each');

UPDATE component_prices
   SET cost_each = 10.67, price_list_name = 'China estimate 2026-12-28'
 WHERE component_id = (SELECT id FROM components WHERE code = 'HR-ELBOW-90')
   AND effective_to IS NULL;
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from)
  SELECT id, 13.04, 'China estimate 2026-12-28', '2026-12-28' FROM components WHERE code = 'HR-ELBOW-ANG'
  AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from)
  SELECT id, 3.56, 'China estimate 2026-12-28', '2026-12-28' FROM components WHERE code IN ('HR-CAP-SS38', 'HR-CAP-SS51')
  AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from)
  SELECT id, 5.22, 'China estimate 2026-12-28', '2026-12-28' FROM components WHERE code = 'HR-JOIN-SS'
  AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
