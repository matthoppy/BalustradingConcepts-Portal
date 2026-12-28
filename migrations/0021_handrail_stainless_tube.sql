-- Handrail line: stainless tube costs from Stainless Products Ltd, the supplier Matt named
-- (24 Dec 2026). Prices are their public web list on that day, per metre excl. GST, sold in
-- full 6 m lengths ("Handrail Tube T304L", A554). A trade account may be cheaper.
--   TW403815HR  1.1/2" x 1.5  $19.20 a metre
--   TW405115HR  2" x 1.5      $25.50 a metre (replaces the Opus list price of $56.90 in 0017)
-- For reference, 316 in the same sizes is $30.20 and $42.90, and 1.3/4" x 1.5 in 304 is $26.85.
UPDATE profiles
   SET description = 'Stainless handrail tube 38.1 x 1.5 T304 (Stainless Products TW403815HR, 6 m lengths)'
 WHERE code = 'HR-SS38-M';
UPDATE profiles
   SET description = 'Stainless handrail tube 50.8 x 1.5 T304 (Stainless Products TW405115HR, 6 m lengths)'
 WHERE code = 'HR-SS51-M';

INSERT INTO profile_prices (profile_id, finish_group, cost_per_m, price_list_name, effective_from)
  SELECT id, 'LENGTH', 19.2, 'Stainless Products web list 2026-12-24', '2026-12-24' FROM profiles WHERE code = 'HR-SS38-M'
  AND NOT EXISTS (SELECT 1 FROM profile_prices pp WHERE pp.profile_id = profiles.id);
UPDATE profile_prices
   SET cost_per_m = 25.5, price_list_name = 'Stainless Products web list 2026-12-24'
 WHERE profile_id = (SELECT id FROM profiles WHERE code = 'HR-SS51-M')
   AND effective_to IS NULL;
