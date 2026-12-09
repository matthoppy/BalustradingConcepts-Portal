import { writeFileSync } from "node:fs";
import { SYSTEMS } from "../src/designer/catalogue.ts";

function sql(value: string): string {
  return "'" + value.replaceAll("'", "''") + "'";
}

const lines = [
  "-- Generated from src/designer/catalogue.ts. Regenerate with npm run seed:systems.",
  "-- After this migration, parameter edits in the app live in D1 and are not overwritten.",
];

for (const system of SYSTEMS) {
  const definition = JSON.stringify(system);
  lines.push(
    "INSERT INTO systems (code, name, family, active, completeness, postless, uses_glass, summary, decision_notes, definition_json) VALUES (" +
      [
        sql(system.code),
        sql(system.name),
        sql(system.family),
        system.active ? "1" : "0",
        sql(system.completeness),
        system.postless ? "1" : "0",
        system.usesGlass ? "1" : "0",
        sql(system.summary),
        sql(system.decisionNotes),
        sql(definition),
      ].join(", ") +
      ");",
  );
}

writeFileSync(new URL("../migrations/0003_systems.sql", import.meta.url), lines.join("\n") + "\n");
console.log(`wrote ${SYSTEMS.length} systems`);
