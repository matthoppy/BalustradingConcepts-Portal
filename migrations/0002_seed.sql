-- Reference data only. No customers, jobs, or staff passwords.
-- The first admin is created at /setup with the SETUP_TOKEN secret.

INSERT INTO customer_classes (code, name, discount_pct) VALUES
  ('home_owner', 'Home Owner', 0),
  ('maintenance', 'Maintenance', 0),
  ('builder', 'Builder', 0.05),
  ('construction', 'Construction', 0.10),
  ('project', 'Project', 0.15),
  ('special_project', 'Special Project', 0.20);

INSERT INTO settings (
  id, gst, markup_aluminium, markup_hardware, markup_glass, markup_labour,
  max_discount, kerf_mm, min_offcut_mm, extrusion_cost_basis, edge_polish_per_m,
  quote_valid_days, xero_sales_account, deposit_pct
) VALUES (
  1, 0.15, 2.0, 2.0, 2.5, 2.0,
  0.35, 3.5, 500, 'cut_length', 0,
  30, '200', 0.50
);

-- PLACEHOLDER rates for Matt to replace. Not taken from a payroll system.
INSERT INTO labour_rates (area, name, rate_per_hour, placeholder) VALUES
  ('fabrication', 'Workshop fabrication', 60, 1),
  ('machining', 'Workshop machining', 60, 1),
  ('glazing', 'Workshop glazing', 60, 1),
  ('cutting', 'Workshop cutting', 60, 1),
  ('installation', 'Installation', 80, 1),
  ('delivery', 'Delivery', 90, 1),
  ('outwork', 'Outwork', 90, 1);

-- Hardware the designer emits even when the price book has no row.
-- Costs stay null until the price book, or Matt, fills them in.
INSERT INTO components (code, description, unit) VALUES
  ('BCSM608165', 'M8 x 165 coach screw (placeholder code)', 'each'),
  ('WASHER-M8', 'M8 washer (placeholder code)', 'each'),
  ('WASHER-M10', 'M10 washer (placeholder code)', 'each'),
  ('SDSM610150', 'M10 x 150 threaded rod (placeholder code)', 'each'),
  ('NTDM610', 'M10 dome nut (placeholder code)', 'each'),
  ('SCREW-6G-CSK', '6G countersunk screw (placeholder code)', 'each'),
  ('SCREW-8G-PAN', '8G pan screw (placeholder code)', 'each'),
  ('SCREW-10G-PAN', '10G pan screw (placeholder code)', 'each'),
  ('SCREW-10G', '10G screw (placeholder code)', 'each'),
  ('ZPR', 'Fin grub / ZPR (placeholder if unpriced)', 'each'),
  ('ANGG', 'Rail connector grub screw', 'each'),
  ('PHBP', 'Phantom face-fix plate (no plate)', 'each'),
  ('PRCT', 'Rectangular rail end cap', 'each'),
  ('VECT', 'Vogue end cap', 'each'),
  ('SWL6', 'Wedge for 6 mm glass', 'm'),
  ('EWORK-FP', 'Flat polish edgework', 'm'),
  ('DRILL-HOLE-BAL', 'Baluster drill', 'each'),
  ('POLISH-L', 'Polish left', 'each'),
  ('POLISH-R', 'Polish right', 'each'),
  ('DRILL-HOLE-BOT', 'Bottom rail drill', 'each');
