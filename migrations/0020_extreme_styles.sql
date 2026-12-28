-- Extreme has rules now. The rules live in src/designer/catalogue.ts, so the rows only list the styles.
UPDATE systems SET name = 'Extreme baluster', family = 'framed_baluster', completeness = 'partial',
  summary = 'Heavy balusters for crowd loads. HPH and HPU posts are X1500, EPE and EPU are X3000.',
  decision_notes = 'Built from Unex Extreme Barriers EX-BA.01.'
  WHERE code = 'extreme';
INSERT OR IGNORE INTO systems (code, name, family, active, completeness, postless, uses_glass, summary, decision_notes, definition_json) VALUES
  ('extreme-glass', 'Extreme 4 edge glass', 'framed_glass', 1, 'partial', 0, 1,
   'Glass held on all four edges, for crowd loads. HPU posts are X1500, EPU are X3000.',
   'Built from Unex Extreme Barriers EX-BA.01.', '{}');
-- The Nov 2026 Unex price list sells these in 6.0 m and 1.5 m only. The seed had 10 m bars.
UPDATE profiles SET stock_length_mm = 6000 WHERE code IN ('HPH', 'HPU2', 'EPE', 'EPU2', 'HRT', 'HRZ', 'ERT', 'ERZ', 'ARN') AND stock_length_mm > 6000;
