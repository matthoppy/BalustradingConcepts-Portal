-- Urban Group fencing (24 Dec 2026): guide prices ex GST from the public estimator on the
-- urbangroup.co.nz product pages. Their sum is a rate per metre (M) plus a fixed amount per job (JOB),
-- shown to the public as 10% under to 15% over. GATE is a single gate about 1 m wide.
-- Guide prices, not trade: replace them from Urban's price list when we have it.
-- Styles and heights with no published price are left out, so the calculator shows them as missing.
-- Fresno 1800 is listed on their site as 1900, which is its post height.
INSERT OR IGNORE INTO suppliers (name, notes) VALUES
  ('Urban Group', 'Fencing. 0800 80 3326, sales@urbangroup.co.nz. 71A Patiki Road, Avondale.');
INSERT OR IGNORE INTO components (code, description, unit) VALUES
  ('UG-SFCLASSIC-1200-M', 'Urban Group StabiFence Classic 1200 fence, guide price per metre', 'm'),
  ('UG-SFCLASSIC-1200-JOB', 'Urban Group StabiFence Classic 1200 fence, fixed amount per job', 'each'),
  ('UG-SFCLASSIC-1400-M', 'Urban Group StabiFence Classic 1400 fence, guide price per metre', 'm'),
  ('UG-SFCLASSIC-1400-JOB', 'Urban Group StabiFence Classic 1400 fence, fixed amount per job', 'each'),
  ('UG-SFCLASSIC-1600-M', 'Urban Group StabiFence Classic 1600 fence, guide price per metre', 'm'),
  ('UG-SFCLASSIC-1600-JOB', 'Urban Group StabiFence Classic 1600 fence, fixed amount per job', 'each'),
  ('UG-SFCLASSIC-1800-M', 'Urban Group StabiFence Classic 1800 fence, guide price per metre', 'm'),
  ('UG-SFCLASSIC-1800-JOB', 'Urban Group StabiFence Classic 1800 fence, fixed amount per job', 'each'),
  ('UG-SFCLASSIC-2000-M', 'Urban Group StabiFence Classic 2000 fence, guide price per metre', 'm'),
  ('UG-SFCLASSIC-2000-JOB', 'Urban Group StabiFence Classic 2000 fence, fixed amount per job', 'each'),
  ('UG-SFGROOVE-1200-M', 'Urban Group StabiFence Groove 1200 fence, guide price per metre', 'm'),
  ('UG-SFGROOVE-1200-JOB', 'Urban Group StabiFence Groove 1200 fence, fixed amount per job', 'each'),
  ('UG-SFGROOVE-1400-M', 'Urban Group StabiFence Groove 1400 fence, guide price per metre', 'm'),
  ('UG-SFGROOVE-1400-JOB', 'Urban Group StabiFence Groove 1400 fence, fixed amount per job', 'each'),
  ('UG-SFGROOVE-1600-M', 'Urban Group StabiFence Groove 1600 fence, guide price per metre', 'm'),
  ('UG-SFGROOVE-1600-JOB', 'Urban Group StabiFence Groove 1600 fence, fixed amount per job', 'each'),
  ('UG-SFGROOVE-1800-M', 'Urban Group StabiFence Groove 1800 fence, guide price per metre', 'm'),
  ('UG-SFGROOVE-1800-JOB', 'Urban Group StabiFence Groove 1800 fence, fixed amount per job', 'each'),
  ('UG-SFGROOVE-2000-M', 'Urban Group StabiFence Groove 2000 fence, guide price per metre', 'm'),
  ('UG-SFGROOVE-2000-JOB', 'Urban Group StabiFence Groove 2000 fence, fixed amount per job', 'each'),
  ('UG-SFSLAT-1200-M', 'Urban Group StabiFence Slat 1200 fence, guide price per metre', 'm'),
  ('UG-SFSLAT-1200-JOB', 'Urban Group StabiFence Slat 1200 fence, fixed amount per job', 'each'),
  ('UG-SFSLAT-1400-M', 'Urban Group StabiFence Slat 1400 fence, guide price per metre', 'm'),
  ('UG-SFSLAT-1400-JOB', 'Urban Group StabiFence Slat 1400 fence, fixed amount per job', 'each'),
  ('UG-SFSLAT-1600-M', 'Urban Group StabiFence Slat 1600 fence, guide price per metre', 'm'),
  ('UG-SFSLAT-1600-JOB', 'Urban Group StabiFence Slat 1600 fence, fixed amount per job', 'each'),
  ('UG-SFSLAT-1800-M', 'Urban Group StabiFence Slat 1800 fence, guide price per metre', 'm'),
  ('UG-SFSLAT-1800-JOB', 'Urban Group StabiFence Slat 1800 fence, fixed amount per job', 'each'),
  ('UG-SFSLAT-2000-M', 'Urban Group StabiFence Slat 2000 fence, guide price per metre', 'm'),
  ('UG-SFSLAT-2000-JOB', 'Urban Group StabiFence Slat 2000 fence, fixed amount per job', 'each'),
  ('UG-SFSLATTOP-1200-M', 'Urban Group StabiFence Slat Top 1200 fence, guide price per metre', 'm'),
  ('UG-SFSLATTOP-1200-JOB', 'Urban Group StabiFence Slat Top 1200 fence, fixed amount per job', 'each'),
  ('UG-SFSLATTOP-1400-M', 'Urban Group StabiFence Slat Top 1400 fence, guide price per metre', 'm'),
  ('UG-SFSLATTOP-1400-JOB', 'Urban Group StabiFence Slat Top 1400 fence, fixed amount per job', 'each'),
  ('UG-SFSLATTOP-1600-M', 'Urban Group StabiFence Slat Top 1600 fence, guide price per metre', 'm'),
  ('UG-SFSLATTOP-1600-JOB', 'Urban Group StabiFence Slat Top 1600 fence, fixed amount per job', 'each'),
  ('UG-SFSLATTOP-1800-M', 'Urban Group StabiFence Slat Top 1800 fence, guide price per metre', 'm'),
  ('UG-SFSLATTOP-1800-JOB', 'Urban Group StabiFence Slat Top 1800 fence, fixed amount per job', 'each'),
  ('UG-SFSLATTOP-2000-M', 'Urban Group StabiFence Slat Top 2000 fence, guide price per metre', 'm'),
  ('UG-SFSLATTOP-2000-JOB', 'Urban Group StabiFence Slat Top 2000 fence, fixed amount per job', 'each'),
  ('UG-COLOURFENCE-1200-M', 'Urban Group ColourFence 1200 fence, guide price per metre', 'm'),
  ('UG-COLOURFENCE-1200-JOB', 'Urban Group ColourFence 1200 fence, fixed amount per job', 'each'),
  ('UG-COLOURFENCE-1500-M', 'Urban Group ColourFence 1500 fence, guide price per metre', 'm'),
  ('UG-COLOURFENCE-1500-JOB', 'Urban Group ColourFence 1500 fence, fixed amount per job', 'each'),
  ('UG-COLOURFENCE-1800-M', 'Urban Group ColourFence 1800 fence, guide price per metre', 'm'),
  ('UG-COLOURFENCE-1800-JOB', 'Urban Group ColourFence 1800 fence, fixed amount per job', 'each'),
  ('UG-FRESNO-1800-M', 'Urban Group Fresno 1800 fence, guide price per metre', 'm'),
  ('UG-FRESNO-1800-JOB', 'Urban Group Fresno 1800 fence, fixed amount per job', 'each'),
  ('UG-AVENTIS-1000-M', 'Urban Group Aventis 1000 fence, guide price per metre', 'm'),
  ('UG-AVENTIS-1000-JOB', 'Urban Group Aventis 1000 fence, fixed amount per job', 'each'),
  ('UG-AVENTIS-1200-M', 'Urban Group Aventis 1200 fence, guide price per metre', 'm'),
  ('UG-AVENTIS-1200-JOB', 'Urban Group Aventis 1200 fence, fixed amount per job', 'each'),
  ('UG-AVENTIS-1500-M', 'Urban Group Aventis 1500 fence, guide price per metre', 'm'),
  ('UG-AVENTIS-1500-JOB', 'Urban Group Aventis 1500 fence, fixed amount per job', 'each'),
  ('UG-AVENTIS-1800-M', 'Urban Group Aventis 1800 fence, guide price per metre', 'm'),
  ('UG-AVENTIS-1800-JOB', 'Urban Group Aventis 1800 fence, fixed amount per job', 'each'),
  ('UG-PALADIN-1200-M', 'Urban Group Paladin 1200 fence, guide price per metre', 'm'),
  ('UG-PALADIN-1200-JOB', 'Urban Group Paladin 1200 fence, fixed amount per job', 'each'),
  ('UG-PALADIN-1500-M', 'Urban Group Paladin 1500 fence, guide price per metre', 'm'),
  ('UG-PALADIN-1500-JOB', 'Urban Group Paladin 1500 fence, fixed amount per job', 'each'),
  ('UG-PALADIN-1800-M', 'Urban Group Paladin 1800 fence, guide price per metre', 'm'),
  ('UG-PALADIN-1800-JOB', 'Urban Group Paladin 1800 fence, fixed amount per job', 'each'),
  ('UG-PREMIER-1000-M', 'Urban Group Premier 1000 fence, guide price per metre', 'm'),
  ('UG-PREMIER-1000-JOB', 'Urban Group Premier 1000 fence, fixed amount per job', 'each'),
  ('UG-PREMIER-1200-M', 'Urban Group Premier 1200 fence, guide price per metre', 'm'),
  ('UG-PREMIER-1200-JOB', 'Urban Group Premier 1200 fence, fixed amount per job', 'each'),
  ('UG-MAXIMUS-1200-M', 'Urban Group Maximus 1200 fence, guide price per metre', 'm'),
  ('UG-MAXIMUS-1200-JOB', 'Urban Group Maximus 1200 fence, fixed amount per job', 'each'),
  ('UG-ASSURE-1200-M', 'Urban Group Assure 1200 fence, guide price per metre', 'm'),
  ('UG-ASSURE-1200-JOB', 'Urban Group Assure 1200 fence, fixed amount per job', 'each'),
  ('UG-ASSURE-1500-M', 'Urban Group Assure 1500 fence, guide price per metre', 'm'),
  ('UG-ASSURE-1500-JOB', 'Urban Group Assure 1500 fence, fixed amount per job', 'each'),
  ('UG-ASSURE-1750-M', 'Urban Group Assure 1750 fence, guide price per metre', 'm'),
  ('UG-ASSURE-1750-JOB', 'Urban Group Assure 1750 fence, fixed amount per job', 'each'),
  ('UG-ASSUREHD-1500-M', 'Urban Group Assure HD 1500 fence, guide price per metre', 'm'),
  ('UG-ASSUREHD-1500-JOB', 'Urban Group Assure HD 1500 fence, fixed amount per job', 'each'),
  ('UG-ASSUREHD-1800-M', 'Urban Group Assure HD 1800 fence, guide price per metre', 'm'),
  ('UG-ASSUREHD-1800-JOB', 'Urban Group Assure HD 1800 fence, fixed amount per job', 'each'),
  ('UG-SECURA-1800-M', 'Urban Group Secura 1800 fence, guide price per metre', 'm'),
  ('UG-SECURA-1800-JOB', 'Urban Group Secura 1800 fence, fixed amount per job', 'each'),
  ('UG-SECURA-2100-M', 'Urban Group Secura 2100 fence, guide price per metre', 'm'),
  ('UG-SECURA-2100-JOB', 'Urban Group Secura 2100 fence, fixed amount per job', 'each'),
  ('UG-STABI-1200-GATE', 'Urban Group StabiFence 1200 gate, about 1 m wide, guide price', 'each'),
  ('UG-STABI-1400-GATE', 'Urban Group StabiFence 1400 gate, about 1 m wide, guide price', 'each'),
  ('UG-STABI-1600-GATE', 'Urban Group StabiFence 1600 gate, about 1 m wide, guide price', 'each'),
  ('UG-STABI-1800-GATE', 'Urban Group StabiFence 1800 gate, about 1 m wide, guide price', 'each'),
  ('UG-STABI-2000-GATE', 'Urban Group StabiFence 2000 gate, about 1 m wide, guide price', 'each'),
  ('UG-FRESNO-1800-GATE', 'Urban Group Fresno 1800 gate, about 1 m wide, guide price', 'each'),
  ('UG-PALADIN-1200-GATE', 'Urban Group Paladin 1200 gate, about 1 m wide, guide price', 'each'),
  ('UG-PALADIN-1500-GATE', 'Urban Group Paladin 1500 gate, about 1 m wide, guide price', 'each'),
  ('UG-PALADIN-1800-GATE', 'Urban Group Paladin 1800 gate, about 1 m wide, guide price', 'each'),
  ('UG-PREMIER-1000-GATE', 'Urban Group Premier 1000 gate, about 1 m wide, guide price', 'each'),
  ('UG-PREMIER-1200-GATE', 'Urban Group Premier 1200 gate, about 1 m wide, guide price', 'each'),
  ('UG-ASSUREHD-1500-GATE', 'Urban Group Assure HD 1500 gate, about 1 m wide, guide price', 'each'),
  ('UG-ASSUREHD-1800-GATE', 'Urban Group Assure HD 1800 gate, about 1 m wide, guide price', 'each'),
  ('UG-SECURA-1800-GATE', 'Urban Group Secura 1800 gate, about 1 m wide, guide price', 'each'),
  ('UG-SECURA-2100-GATE', 'Urban Group Secura 2100 gate, about 1 m wide, guide price', 'each');
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 155, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFCLASSIC-1200-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 130, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFCLASSIC-1200-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 175, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFCLASSIC-1400-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 154, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFCLASSIC-1400-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 179, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFCLASSIC-1600-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 157, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFCLASSIC-1600-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 186, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFCLASSIC-1800-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 163, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFCLASSIC-1800-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 205, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFCLASSIC-2000-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 181, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFCLASSIC-2000-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 169, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFGROOVE-1200-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 159, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFGROOVE-1200-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 196, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFGROOVE-1400-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 184, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFGROOVE-1400-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 205, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFGROOVE-1600-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 190, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFGROOVE-1600-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 221, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFGROOVE-1800-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 195, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFGROOVE-1800-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 245, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFGROOVE-2000-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 215, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFGROOVE-2000-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 159, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLAT-1200-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 139, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLAT-1200-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 186, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLAT-1400-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 164, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLAT-1400-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 195, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLAT-1600-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 170, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLAT-1600-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 211, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLAT-1800-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 175, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLAT-1800-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 235, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLAT-2000-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 195, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLAT-2000-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 160, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLATTOP-1200-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 135, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLATTOP-1200-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 180, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLATTOP-1400-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 160, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLATTOP-1400-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 184, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLATTOP-1600-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 165, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLATTOP-1600-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 191, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLATTOP-1800-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 170, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLATTOP-1800-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 215, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLATTOP-2000-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 185, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SFSLATTOP-2000-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 80, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-COLOURFENCE-1200-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 112, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-COLOURFENCE-1200-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 89, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-COLOURFENCE-1500-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 124, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-COLOURFENCE-1500-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 105, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-COLOURFENCE-1800-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 150, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-COLOURFENCE-1800-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 332, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-FRESNO-1800-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 498, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-FRESNO-1800-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 205, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-AVENTIS-1000-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 310, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-AVENTIS-1000-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 224, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-AVENTIS-1200-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 336, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-AVENTIS-1200-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 269, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-AVENTIS-1500-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 403.5, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-AVENTIS-1500-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 312, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-AVENTIS-1800-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 468, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-AVENTIS-1800-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 224, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-PALADIN-1200-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 336, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-PALADIN-1200-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 269, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-PALADIN-1500-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 403.5, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-PALADIN-1500-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 312, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-PALADIN-1800-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 468, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-PALADIN-1800-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 107, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-PREMIER-1000-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 160.5, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-PREMIER-1000-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 111, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-PREMIER-1200-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 166.5, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-PREMIER-1200-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 157, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-MAXIMUS-1200-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 235.5, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-MAXIMUS-1200-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 125, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-ASSURE-1200-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 187.5, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-ASSURE-1200-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 143, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-ASSURE-1500-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 214.5, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-ASSURE-1500-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 191, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-ASSURE-1750-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 286.5, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-ASSURE-1750-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 147, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-ASSUREHD-1500-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 220.5, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-ASSUREHD-1500-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 195, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-ASSUREHD-1800-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 292.5, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-ASSUREHD-1800-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 205, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SECURA-1800-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 307.5, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SECURA-1800-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 217.5, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SECURA-2100-M' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 326.25, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SECURA-2100-JOB' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 1035, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-STABI-1200-GATE' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 1035, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-STABI-1400-GATE' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 1035, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-STABI-1600-GATE' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 1035, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-STABI-1800-GATE' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 1035, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-STABI-2000-GATE' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 1000, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-FRESNO-1800-GATE' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 500, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-PALADIN-1200-GATE' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 700, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-PALADIN-1500-GATE' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 900, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-PALADIN-1800-GATE' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 150, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-PREMIER-1000-GATE' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 200, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-PREMIER-1200-GATE' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 300, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-ASSUREHD-1500-GATE' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 400, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-ASSUREHD-1800-GATE' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 400, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SECURA-1800-GATE' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
INSERT INTO component_prices (component_id, cost_each, price_list_name, effective_from) SELECT id, 500, 'Urban Group web 2026-12', '2026-12-24' FROM components WHERE code = 'UG-SECURA-2100-GATE' AND NOT EXISTS (SELECT 1 FROM component_prices cp WHERE cp.component_id = components.id);
