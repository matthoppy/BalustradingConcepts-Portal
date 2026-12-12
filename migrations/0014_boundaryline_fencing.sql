-- Boundaryline fencing (12 Dec 2026): supply-only prices ex GST from the public estimator
-- on boundaryline.co.nz product pages (bay = one panel with its post and brackets; POST = the extra end post).
-- Retail prices, not trade: replace with trade prices when Matt has an account.
INSERT OR IGNORE INTO components (code, description, unit) VALUES
  ('BL-DELTA-950-BAY', 'Boundaryline durapanel-delta 950 bay, 2300 mm (panel, post, brackets)', 'each'),
  ('BL-DELTA-950-POST', 'Boundaryline durapanel-delta 950 end post and cap', 'each'),
  ('BL-DELTA-1200-BAY', 'Boundaryline durapanel-delta 1200 bay, 2300 mm (panel, post, brackets)', 'each'),
  ('BL-DELTA-1200-POST', 'Boundaryline durapanel-delta 1200 end post and cap', 'each'),
  ('BL-VECTA-1200-BAY', 'Boundaryline durapanel-vecta 1200 bay, 2300 mm (panel, post, brackets)', 'each'),
  ('BL-VECTA-1200-POST', 'Boundaryline durapanel-vecta 1200 end post and cap', 'each'),
  ('BL-VECTA-1500-BAY', 'Boundaryline durapanel-vecta 1500 bay, 2300 mm (panel, post, brackets)', 'each'),
  ('BL-VECTA-1500-POST', 'Boundaryline durapanel-vecta 1500 end post and cap', 'each'),
  ('BL-POLO-1200-BAY', 'Boundaryline durapanel-polo 1200 bay, 2300 mm (panel, post, brackets)', 'each'),
  ('BL-POLO-1200-POST', 'Boundaryline durapanel-polo 1200 end post and cap', 'each'),
  ('BL-POLO-1500-BAY', 'Boundaryline durapanel-polo 1500 bay, 2300 mm (panel, post, brackets)', 'each'),
  ('BL-POLO-1500-POST', 'Boundaryline durapanel-polo 1500 end post and cap', 'each'),
  ('BL-POLO-1800-BAY', 'Boundaryline durapanel-polo 1800 bay, 2315 mm (panel, post, brackets)', 'each'),
  ('BL-POLO-1800-POST', 'Boundaryline durapanel-polo 1800 end post and cap', 'each'),
  ('BL-AXIS-1200-BAY', 'Boundaryline durapanel-axis 1200 bay, 2275 mm (panel, post, brackets)', 'each'),
  ('BL-AXIS-1200-POST', 'Boundaryline durapanel-axis 1200 end post and cap', 'each'),
  ('BL-TITAN-1200-BAY', 'Boundaryline durapanel-titan-safety-fencing 1200 bay, 2395 mm (panel, post, brackets)', 'each'),
  ('BL-TITAN-1200-POST', 'Boundaryline durapanel-titan-safety-fencing 1200 end post and cap', 'each'),
  ('BL-ARC-950-BAY', 'Boundaryline modepanel-arc-aluminium-fin-fence 950 bay, 2437 mm (panel, post, brackets)', 'each'),
  ('BL-ARC-950-POST', 'Boundaryline modepanel-arc-aluminium-fin-fence 950 end post and cap', 'each'),
  ('BL-ARC-1200-BAY', 'Boundaryline modepanel-arc-aluminium-fin-fence 1200 bay, 2437 mm (panel, post, brackets)', 'each'),
  ('BL-ARC-1200-POST', 'Boundaryline modepanel-arc-aluminium-fin-fence 1200 end post and cap', 'each'),
  ('BL-ARC-1500-BAY', 'Boundaryline modepanel-arc-aluminium-fin-fence 1500 bay, 2437 mm (panel, post, brackets)', 'each'),
  ('BL-ARC-1500-POST', 'Boundaryline modepanel-arc-aluminium-fin-fence 1500 end post and cap', 'each'),
  ('BL-ARC-1800-BAY', 'Boundaryline modepanel-arc-aluminium-fin-fence 1800 bay, 2437 mm (panel, post, brackets)', 'each'),
  ('BL-ARC-1800-POST', 'Boundaryline modepanel-arc-aluminium-fin-fence 1800 end post and cap', 'each'),
  ('BL-ATLAS-950-BAY', 'Boundaryline picketpanel-atlas 950 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-ATLAS-950-POST', 'Boundaryline picketpanel-atlas 950 end post and cap', 'each'),
  ('BL-ATLAS-1200-BAY', 'Boundaryline picketpanel-atlas 1200 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-ATLAS-1200-POST', 'Boundaryline picketpanel-atlas 1200 end post and cap', 'each'),
  ('BL-ATLAS-1500-BAY', 'Boundaryline picketpanel-atlas 1500 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-ATLAS-1500-POST', 'Boundaryline picketpanel-atlas 1500 end post and cap', 'each'),
  ('BL-ATLAS-1800-BAY', 'Boundaryline picketpanel-atlas 1800 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-ATLAS-1800-POST', 'Boundaryline picketpanel-atlas 1800 end post and cap', 'each'),
  ('BL-JUNO-950-BAY', 'Boundaryline picketpanel-juno 950 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-JUNO-950-POST', 'Boundaryline picketpanel-juno 950 end post and cap', 'each'),
  ('BL-JUNO-1200-BAY', 'Boundaryline picketpanel-juno 1200 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-JUNO-1200-POST', 'Boundaryline picketpanel-juno 1200 end post and cap', 'each'),
  ('BL-JUNO-1500-BAY', 'Boundaryline picketpanel-juno 1500 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-JUNO-1500-POST', 'Boundaryline picketpanel-juno 1500 end post and cap', 'each'),
  ('BL-JUNO-1800-BAY', 'Boundaryline picketpanel-juno 1800 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-JUNO-1800-POST', 'Boundaryline picketpanel-juno 1800 end post and cap', 'each'),
  ('BL-OPUS-950-BAY', 'Boundaryline picketpanel-opus 950 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-OPUS-950-POST', 'Boundaryline picketpanel-opus 950 end post and cap', 'each'),
  ('BL-OPUS-1200-BAY', 'Boundaryline picketpanel-opus 1200 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-OPUS-1200-POST', 'Boundaryline picketpanel-opus 1200 end post and cap', 'each'),
  ('BL-OPUS-1500-BAY', 'Boundaryline picketpanel-opus 1500 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-OPUS-1500-POST', 'Boundaryline picketpanel-opus 1500 end post and cap', 'each'),
  ('BL-OPUS-1800-BAY', 'Boundaryline picketpanel-opus 1800 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-OPUS-1800-POST', 'Boundaryline picketpanel-opus 1800 end post and cap', 'each'),
  ('BL-RONDO-950-BAY', 'Boundaryline picketpanel-rondo 950 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-RONDO-950-POST', 'Boundaryline picketpanel-rondo 950 end post and cap', 'each'),
  ('BL-RONDO-1200-BAY', 'Boundaryline picketpanel-rondo 1200 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-RONDO-1200-POST', 'Boundaryline picketpanel-rondo 1200 end post and cap', 'each'),
  ('BL-RONDO-1500-BAY', 'Boundaryline picketpanel-rondo 1500 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-RONDO-1500-POST', 'Boundaryline picketpanel-rondo 1500 end post and cap', 'each'),
  ('BL-RONDO-1800-BAY', 'Boundaryline picketpanel-rondo 1800 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-RONDO-1800-POST', 'Boundaryline picketpanel-rondo 1800 end post and cap', 'each'),
  ('BL-FORTE-950-BAY', 'Boundaryline picketpanel-forte 950 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-FORTE-950-POST', 'Boundaryline picketpanel-forte 950 end post and cap', 'each'),
  ('BL-FORTE-1200-BAY', 'Boundaryline picketpanel-forte 1200 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-FORTE-1200-POST', 'Boundaryline picketpanel-forte 1200 end post and cap', 'each'),
  ('BL-FORTE-1500-BAY', 'Boundaryline picketpanel-forte 1500 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-FORTE-1500-POST', 'Boundaryline picketpanel-forte 1500 end post and cap', 'each'),
  ('BL-FORTE-1800-BAY', 'Boundaryline picketpanel-forte 1800 bay, 2480 mm (panel, post, brackets)', 'each'),
  ('BL-FORTE-1800-POST', 'Boundaryline picketpanel-forte 1800 end post and cap', 'each'),
  ('BL-SWSLAT-1200-BAY', 'Boundaryline sleekwall-slat 1200 bay, 1865 mm (panel, post, brackets)', 'each'),
  ('BL-SWSLAT-1200-POST', 'Boundaryline sleekwall-slat 1200 end post and cap', 'each'),
  ('BL-SWSLAT-1500-BAY', 'Boundaryline sleekwall-slat 1500 bay, 1865 mm (panel, post, brackets)', 'each'),
  ('BL-SWSLAT-1500-POST', 'Boundaryline sleekwall-slat 1500 end post and cap', 'each'),
  ('BL-SWSLAT-1800-BAY', 'Boundaryline sleekwall-slat 1800 bay, 1865 mm (panel, post, brackets)', 'each'),
  ('BL-SWSLAT-1800-POST', 'Boundaryline sleekwall-slat 1800 end post and cap', 'each'),
  ('BL-SWSOLID-1800-BAY', 'Boundaryline sleekwall-solid 1800 bay, 1825 mm (panel, post, brackets)', 'each'),
  ('BL-SWSOLID-1800-POST', 'Boundaryline sleekwall-solid 1800 end post and cap', 'each'),
  ('BL-CP-1200-BAY', 'Boundaryline colourpanel-classic 1200 bay, 2380 mm (panel, post, brackets)', 'each'),
  ('BL-CP-1500-BAY', 'Boundaryline colourpanel-classic 1500 bay, 2380 mm (panel, post, brackets)', 'each'),
  ('BL-CP-1800-BAY', 'Boundaryline colourpanel-classic 1800 bay, 2380 mm (panel, post, brackets)', 'each'),
  ('BL-CPST-1500-BAY', 'Boundaryline colourpanel-slattop 1500 bay, 2380 mm (panel, post, brackets)', 'each'),
  ('BL-CPST-1800-BAY', 'Boundaryline colourpanel-slattop 1800 bay, 2380 mm (panel, post, brackets)', 'each'),
  ('BL-CSLAT-1200-BAY', 'Boundaryline colourslat-steel 1200 bay, 2380 mm (panel, post, brackets)', 'each'),
  ('BL-CSLAT-1500-BAY', 'Boundaryline colourslat-steel 1500 bay, 2380 mm (panel, post, brackets)', 'each'),
  ('BL-CSLAT-1800-BAY', 'Boundaryline colourslat-steel 1800 bay, 2380 mm (panel, post, brackets)', 'each'),
  ('BL-SMWH-1200-BAY', 'Boundaryline smartwall-horizontal 1200 bay, 1830 mm (panel, post, brackets)', 'each'),
  ('BL-SMWH-1500-BAY', 'Boundaryline smartwall-horizontal 1500 bay, 1830 mm (panel, post, brackets)', 'each'),
  ('BL-SMWH-1800-BAY', 'Boundaryline smartwall-horizontal 1800 bay, 1830 mm (panel, post, brackets)', 'each'),
  ('BL-SMWV-1800-BAY', 'Boundaryline vertical-smartwall 1800 bay, 2250 mm (panel, post, brackets)', 'each');
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 329.32, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-DELTA-950-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 51.07, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-DELTA-950-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 366.77, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-DELTA-1200-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 51.07, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-DELTA-1200-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 348.4, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-VECTA-1200-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 51.07, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-VECTA-1200-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 401.73, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-VECTA-1500-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 60.18, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-VECTA-1500-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 383.76, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-POLO-1200-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 51.07, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-POLO-1200-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 463.9, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-POLO-1500-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 60.18, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-POLO-1500-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 613.97, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-POLO-1800-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 95.85, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-POLO-1800-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 456.42, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-AXIS-1200-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 41.74, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-AXIS-1200-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 411.29, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-TITAN-1200-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 67.89, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-TITAN-1200-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 463.74, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-ARC-950-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 78.51, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-ARC-950-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 538.52, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-ARC-1200-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 78.51, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-ARC-1200-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 648.1, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-ARC-1500-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 101.52, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-ARC-1500-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 736.64, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-ARC-1800-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 101.52, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-ARC-1800-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 413.25, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-ATLAS-950-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 49.8, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-ATLAS-950-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 458.71, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-ATLAS-1200-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 49.8, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-ATLAS-1200-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 565.36, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-ATLAS-1500-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 99.72, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-ATLAS-1500-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 705.34, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-ATLAS-1800-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 99.72, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-ATLAS-1800-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 499.12, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-JUNO-950-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 49.8, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-JUNO-950-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 565.93, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-JUNO-1200-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 49.8, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-JUNO-1200-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 690.14, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-JUNO-1500-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 99.72, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-JUNO-1500-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 850.7, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-JUNO-1800-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 99.72, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-JUNO-1800-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 456.19, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-OPUS-950-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 49.8, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-OPUS-950-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 512.32, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-OPUS-1200-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 49.8, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-OPUS-1200-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 628.05, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-OPUS-1500-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 99.72, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-OPUS-1500-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 778.02, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-OPUS-1800-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 99.72, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-OPUS-1800-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 531.19, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-RONDO-950-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 71.76, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-RONDO-950-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 598.01, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-RONDO-1200-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 71.76, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-RONDO-1200-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 700.24, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-RONDO-1500-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 99.72, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-RONDO-1500-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 865.14, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-RONDO-1800-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 99.72, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-RONDO-1800-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 466.3, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-FORTE-950-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 49.8, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-FORTE-950-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 522.42, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-FORTE-1200-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 49.8, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-FORTE-1200-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 638.17, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-FORTE-1500-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 99.72, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-FORTE-1500-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 792.46, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-FORTE-1800-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 99.72, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-FORTE-1800-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 491.79, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-SWSLAT-1200-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 67.89, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-SWSLAT-1200-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 621.19, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-SWSLAT-1500-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 86.9, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-SWSLAT-1500-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 704.2, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-SWSLAT-1800-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 95.85, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-SWSLAT-1800-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 799.01, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-SWSOLID-1800-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 109.53, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-SWSOLID-1800-POST' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 207.11, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-CP-1200-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 225.5, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-CP-1500-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 253.86, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-CP-1800-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 359.24, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-CPST-1500-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 382.29, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-CPST-1800-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 541.94, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-CSLAT-1200-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 679.33, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-CSLAT-1500-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 804.18, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-CSLAT-1800-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 294.47, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-SMWH-1200-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 334.95, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-SMWH-1500-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 380.09, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-SMWH-1800-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 467.95, 'Boundaryline web 2026-12', '2026-12-12' FROM components WHERE code = 'BL-SMWV-1800-BAY' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
