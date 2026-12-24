-- Handrail line: corners in stainless wall rail are made with fitted elbows and angle joints,
-- tacked underneath by our welder where needed (Matt, 24 Dec 2026). The stainless elbows do
-- not suit the aluminium tube, which is still bent.
--
-- 90° elbow: ABLinox proforma invoice WJ2025105331, 300 x CC68T in satin 316 "for 44.5 x 1.5 mm
-- tube" at US$4.20 each ex works. With about US$0.34 each for freight (same reading as the
-- bracket in 0017) that is US$4.54, NZ$7.70 at 1.70 NZD/USD. NZ clearance fees are not in it.
-- The sell price is set in src/handrail/engine.ts.
INSERT OR IGNORE INTO components (code, description, unit) VALUES
  ('HR-ELBOW-90', 'Handrail 90° elbow, satin stainless, for stainless tube (ABLinox CC68T)', 'each'),
  ('HR-ELBOW-ANG', 'Handrail angle joint, stainless, for a level end on a stair rail (no supplier price yet)', 'each');
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from)
  SELECT id, 7.7, 'ABLinox PI WJ2025105331', '2026-12-24' FROM components WHERE code = 'HR-ELBOW-90'
  AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
