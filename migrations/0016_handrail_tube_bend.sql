-- Handrail line: bends in our own 44.5 mm aluminium tube, done by Tube Bending Ltd.
-- The cost per bend depends on how many bends are in the job, so it is worked out in
-- src/handrail/engine.ts (TUBE_BEND_RATES) from their rate sheet, not held as one price here.
INSERT OR IGNORE INTO components (code, description, unit) VALUES
  ('HR-BEND-AL', 'Bend in 44.5 aluminium handrail tube (Tube Bending Ltd, rate by number of bends)', 'each');
