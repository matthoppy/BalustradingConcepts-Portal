-- Handrail line: China wall bracket cost (Matt, 22 Dec 2026).
-- "Around 5 for us to buy", replacing the NZ$10.00 landed estimate in 0013.
-- Freight, duty and GST on import are not confirmed as included; revise when the first shipment is costed.
-- The sell price is set in src/handrail/engine.ts (HANDRAIL_FIXED_SELL), not by the hardware markup.
UPDATE component_prices
   SET cost_each = 5.0, price_list_name = 'Handrail estimate 2026-12-22'
 WHERE component_id = (SELECT id FROM components WHERE code = 'HR-BRKT-WALL')
   AND effective_to IS NULL;
