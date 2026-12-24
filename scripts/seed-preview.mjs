import { pbkdf2Sync, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const password = process.env.PREVIEW_DEMO_PASSWORD ?? "";
if (password.length < 12) {
  console.error("PREVIEW_DEMO_PASSWORD must be at least 12 characters.");
  process.exit(1);
}
const email = (process.env.PREVIEW_DEMO_EMAIL || "demo@balustrading.test").trim().toLowerCase();
const out = process.argv[2];
if (!out) {
  console.error("Pass the SQL output path.");
  process.exit(1);
}

const salt = randomBytes(16);
const digest = pbkdf2Sync(password, salt, 100000, 32, "sha256");
const hash = `pbkdf2$sha256$100000$${salt.toString("base64")}$${digest.toString("base64")}`.replaceAll("'", "''");
const safeEmail = email.replaceAll("'", "''");
// PREVIEW_KEEP_PASSWORD=1: an existing demo login keeps its password; the hash is only used to create it.
const keep = process.env.PREVIEW_KEEP_PASSWORD === "1";

const sql = `
UPDATE bootstrap SET used_at = datetime('now') WHERE id = 1 AND used_at IS NULL;

INSERT INTO staff_users (email, name, role, role_id, password_hash, is_demo)
SELECT '${safeEmail}', 'Demo Admin', 'admin', id, '${hash}', 1
FROM roles WHERE built_in = 'admin'
AND NOT EXISTS (SELECT 1 FROM staff_users WHERE email = '${safeEmail}');

UPDATE staff_users
SET name = 'Demo Admin',
    role = 'admin',
    role_id = (SELECT id FROM roles WHERE built_in = 'admin'),${keep ? "" : `
    password_hash = '${hash}',`}
    is_demo = 1
WHERE email = '${safeEmail}';

INSERT INTO customers (name, class_code, phone, email, notes, is_demo, kind, address)
SELECT 'Harbour Demo Ltd', 'builder', '021 000 0000', 'harbour@example.test', 'Example company for the preview. Not a real customer.', 1, 'company', '1 Demo Wharf, Auckland'
WHERE NOT EXISTS (SELECT 1 FROM customers WHERE email = 'harbour@example.test');

INSERT INTO sites (customer_id, name, address, notes)
SELECT id, 'Demo wharf', '1 Demo Wharf, Auckland', 'Example site.'
FROM customers WHERE email = 'harbour@example.test'
AND NOT EXISTS (
  SELECT 1 FROM sites WHERE customer_id = customers.id AND name = 'Demo wharf'
);

INSERT INTO jobs (number, customer_id, site_id, title, status, occupancy, notes, is_demo, job_type_code, substrate, fixing)
SELECT 'D-1001', customers.id, sites.id, 'Suntory stair example', 'quote', 'housing', 'Example job for the preview. Not a real site.', 1, 'residential', 'timber', 'top'
FROM customers
JOIN sites ON sites.customer_id = customers.id AND sites.name = 'Demo wharf'
WHERE customers.email = 'harbour@example.test'
AND NOT EXISTS (SELECT 1 FROM jobs WHERE number = 'D-1001');

UPDATE job_counter SET next_no = 1002 WHERE next_no < 1002;
`;

writeFileSync(out, sql);
console.log("Wrote preview seed SQL.");
