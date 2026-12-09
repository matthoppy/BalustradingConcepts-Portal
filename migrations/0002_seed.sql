-- Reference data and clearly fake demo records. No real customers.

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

-- Fake staff login. Delete this user before any real deployment.
-- Password: bcl-demo-2026
INSERT INTO staff_users (email, name, role, password_hash, is_demo) VALUES (
  'office@example.com',
  'Demo Office',
  'admin',
  'pbkdf2$sha256$100000$ChssPU5fYHGCk6S1xtfo+Q==$6guXLmJD+ElaTkPFEPCO8oQzZz/VI0g2Kf+hyiDBoRw=',
  1
);

INSERT INTO customers (name, class_code, phone, email, notes, is_demo) VALUES
  ('Hana Blake (DEMO)', 'home_owner', '021 000 0001', 'hana.blake.demo@example.com', 'Fake home owner. Grey Lynn. Not a real person.', 1),
  ('Kauri Demo Builders', 'builder', '09 000 0002', 'estimating.demo@example.com', 'Fake builder account for the class discount.', 1),
  ('Harbour Demo Construction', 'construction', '09 000 0003', 'projects.demo@example.com', 'Fake construction account.', 1);

INSERT INTO sites (customer_id, name, address, notes) VALUES
  (1, 'Grey Lynn deck', '12 Example Lane, Grey Lynn, Auckland', 'Fictional address'),
  (2, 'Demo show home', '4 Sample Road, Henderson, Auckland', 'Fictional address');

INSERT INTO contacts (customer_id, name, role, phone, email) VALUES
  (1, 'Hana Blake (DEMO)', 'Owner', '021 000 0001', 'hana.blake.demo@example.com'),
  (2, 'Ari Demo', 'Estimator', '09 000 0002', 'estimating.demo@example.com');

INSERT INTO jobs (number, customer_id, site_id, title, status, occupancy, children_present, notes, is_demo) VALUES
  ('BC-00001', 1, 1, 'Demo deck balustrade', 'lead', 'housing', 1, 'Opens onto the Avon worked example. Fake job.', 1),
  ('BC-00002', 2, 2, 'Demo stair and landing', 'measure', 'housing', 1, 'Use this to try a mixed stair run. Fake job.', 1);

INSERT INTO job_events (job_id, status, note) VALUES
  (1, 'lead', 'Demo seed'),
  (2, 'measure', 'Demo seed');

UPDATE job_counter SET next_no = 3 WHERE id = 1;

INSERT INTO quotes (job_id, number) VALUES (1, 'Q-00001');
UPDATE quote_counter SET next_no = 2 WHERE id = 1;

INSERT INTO quote_versions (quote_id, version_no, status, notes, valid_days) VALUES
  (1, 1, 'draft', 'Avon worked example, item shape 242778. Recalculates while this version is a draft.', 30);

INSERT INTO quote_items (version_id, sort_order, system_code, description, input_json) VALUES (
  1,
  1,
  'avon',
  'Front deck, top fix concrete',
  '{"heightMm":1000,"fixing":"top","substrate":"concrete","posts":5,"wallEnds":0,"gapMm":0,"plaMm":0,"capProfile":"PRR","postProfile":"VPH2","glassCode":"06CLTGH","glassThicknessMm":6,"glassLaminated":false,"glassInterlayer":"none","finishGroup":"PC1","occupancy":"housing","childrenPresent":true,"edgework":"flat polish","sections":[{"lengthMm":3900}]}'
);
