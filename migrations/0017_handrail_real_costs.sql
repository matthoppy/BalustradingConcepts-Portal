-- Handrail line: real costs found in the office mailbox (24 Dec 2026).
--
-- Wall bracket: ABLinox proforma invoice WJ2025105331 (21 Oct 2025, revised 10 Dec 2025),
-- 500 custom brackets in satin 304 at US$4.00 each ex works. The balance paid in March 2026
-- points to about US$0.34 each for freight, so about US$4.34 landed, NZ$7.40 at 1.70 NZD/USD.
-- NZ clearance fees are not in this figure. The sell price stays set in src/handrail/engine.ts.
UPDATE component_prices
   SET cost_each = 7.4, price_list_name = 'ABLinox PI WJ2025105331'
 WHERE component_id = (SELECT id FROM components WHERE code = 'HR-BRKT-WALL')
   AND effective_to IS NULL;

-- 51 mm satin stainless tube: Opus Hardware wholesale price list (Section 2, version 1 2025),
-- RT50H-SS at $330.00 per 5.8 m length, which is $56.90 a metre. The only NZ price found so far;
-- replace it if the tube is bought elsewhere. 38 mm stainless still has no price.
UPDATE profiles
   SET description = 'Stainless handrail tube 50.8 satin (Opus RT50H-SS, sold in 5.8 m lengths)'
 WHERE code = 'HR-SS51-M';
INSERT INTO profile_prices (profile_id, finish_group, cost_per_m, price_list_name, effective_from)
  SELECT id, 'LENGTH', 56.9, 'Opus wholesale v1 2025', '2026-12-24' FROM profiles WHERE code = 'HR-SS51-M'
  AND NOT EXISTS (SELECT 1 FROM profile_prices pp WHERE pp.profile_id = profiles.id);
