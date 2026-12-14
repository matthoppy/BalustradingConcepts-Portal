import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { reportVersion, needsReview, designCheck, followUp, measureAction } from "../src/http/quote-review";

function fixture() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE jobs (id INTEGER, number TEXT, status TEXT, quote_due TEXT);
    CREATE TABLE quotes (id INTEGER, job_id INTEGER, number TEXT);
    CREATE TABLE quote_versions (id INTEGER, quote_id INTEGER, status TEXT, sell_total REAL);
    CREATE TABLE quote_items (version_id INTEGER, result_json TEXT);
    INSERT INTO jobs VALUES (1,'V6-1','accepted',NULL),(2,'V6-2','quote_sent',NULL),(3,'BC-3','quote_sent',NULL);
    INSERT INTO quotes VALUES (1,1,'V6-1'),(2,1,'Q-2'),(3,2,'V6-2');
    INSERT INTO quote_versions VALUES (1,1,'accepted',100),(2,2,'draft',20),(3,3,'sent',50),(4,3,'draft',80);
  `);
  return db;
}

test("job values use accepted then sent versions across options", () => {
  const db = fixture();
  const sql = `SELECT (SELECT v.sell_total FROM quote_versions v WHERE v.id = ${reportVersion}) AS total
    FROM jobs j ORDER BY j.id`;
  expect(db.prepare(sql).all()).toEqual([{total:100},{total:50},{total:null}]);
  db.exec("UPDATE quote_versions SET status='superseded' WHERE id=1");
  expect(db.prepare(sql).get()).toEqual({total:20});
});

test("review includes undated V6 sent jobs only and is reversible", () => {
  const db = fixture();
  const review = db.prepare(`SELECT j.id FROM jobs j WHERE ${needsReview}`);
  expect(review.all()).toEqual([{id:2}]);
  db.exec("UPDATE jobs SET quote_due='2026-11-01' WHERE id=2");
  expect(review.all()).toEqual([]);
  db.exec("UPDATE jobs SET quote_due=NULL WHERE id=2");
  expect(review.all()).toEqual([{id:2}]);
  db.exec("INSERT INTO quotes VALUES(4,2,'Q-4'); INSERT INTO quote_versions VALUES(5,4,'sent',100)");
  expect(review.all()).toEqual([]);
});

test("empty, broken and partial designs cannot supply a full revision", () => {
  const db = fixture();
  const check = db.prepare(designCheck);
  expect(check.get(1)).toEqual({runs:0,ready:0});
  db.exec(`INSERT INTO quote_items VALUES(1,'{"lines":[{}]}'),(2,'{"lines":[{}]}')`);
  expect(check.get(1)).toEqual({runs:1,ready:1});
  db.exec(`INSERT INTO quote_items VALUES(1,NULL),(1,'bad'),(1,'{"lines":[]}')`);
  expect(check.get(1)).toEqual({runs:4,ready:1});
});

test("follow-up and site visit states remain distinct", () => {
  const today = "2026-12-14";
  expect(followUp(null,today)).toBe("No date set");
  expect(followUp(today,today)).toBe("Due today");
  expect(followUp("2026-12-13",today)).toBe("Overdue");
  expect(measureAction(false,false,false)).toBe("Book site measure");
  expect(measureAction(false,false,true)).toBe("Check previous site measure");
  expect(measureAction(false,true,false)).toBe("Site measure booked");
  expect(measureAction(true,true,false)).toBe("Site measure complete");
});
