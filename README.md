# Balustrading Concepts portal

Staff CRM for quoting and manufacturing balustrades. It replaces the day-to-day of Soft Tech V6 for the office: customers, jobs, a rules-based designer, pricing, a cutting list, a Glasslines glass order, purchase orders, and a Xero draft-invoice scaffold.

This is a staff tool. There is no customer login.

## Stack

The October notes in [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) and [docs/schema-draft.sql](docs/schema-draft.sql) proposed Next.js and Supabase, so a future customer portal could use row-level security. Nothing in that stack was built.

This MVP is staff-only, so it runs as one Cloudflare Worker: [Hono](https://hono.dev), D1 for the database, and an R2 binding for later file storage. Glass files are generated on request and are not stored. A customer portal, if it is built later, can add row-level security then. Until Matt asks for it, a second vendor is not worth the moving parts.

The live Worker is [https://portal.balustrading.co.nz](https://portal.balustrading.co.nz) and [https://bcl-portal.vcwvk4sm9m.workers.dev](https://bcl-portal.vcwvk4sm9m.workers.dev). `wrangler.jsonc` points at the production D1 database `bcl-portal` and the R2 bucket `bcl-portal-files`. A push to `main` deploys that Worker. Secrets stay out of the repo. The first admin was created at `/setup`. That page is closed. See [Deploy](#deploy).

Admins add roles under Staff and tick Invoicing, Financial reports, Cost prices, Labour rates and pricing rules, Company settings, and Staff. The built-in Admin role keeps every permission. The Office role can invoice and see sell totals, and cannot see cost prices, markups, labour rates, system parameters, company settings, or staff. The Installer role, added by `migrations/0009_field.sql`, sees only jobs they are booked on. They can open today, mark a visit complete with photos, and log a snag. They never see prices, costs, or margins. Admin and Office permissions are unchanged. Staff accounts are invites: the person sets their own password from a one-time link that expires after 7 days. Pending links are on the Staff page. Job type (Residential, Commercial, Pool fence, Heat pump cover) drives the barrier warnings. Only the customer and the job type are required on a new job. Safa-Slat is an active style.

Home after login is the dashboard: pipeline counts, quotes out, win rate, this week's measures and installs, glass and purchase orders still open, overdue dates, and open snags. Sell totals need the financials permission. Cost and margin need the costs permission. An installer home shows visits and snags only. Schedule has day, week, and month views, a filter by installer, and drag to reschedule. Today shows the address (maps), the phone (tap to call), notes, and the design. A secret iCal link sits on the calendar page. Do not share that link. Completing a visit stores photos in the `bcl-portal-files` bucket and writes the job timeline.

## Run it locally

```bash
npm install
npm run seed:systems
python3 scripts/import_pricebook.py /path/to/pricebook-summary.xlsx
npx wrangler d1 migrations apply bcl-portal --local
cp .dev.vars.example .dev.vars
npm run dev
```

Open http://localhost:8787/setup on a new local database. Set `SETUP_TOKEN` in `.dev.vars` to a value you choose, then create the admin on that page. There is no seeded password. `npm run dev` forces `ENVIRONMENT=development` and uses the local D1 database. Do not pass `--remote`. After the local admin exists, Staff → Pending invites holds the links for anyone else. Sessions last 14 days. Login, setup and invite acceptance each lock for 15 minutes after 8 failures.

`npm test` runs the designer, pricing, cutting, password and Xero payload tests. `npm run typecheck` regenerates Worker types and checks TypeScript.

Migrations, in the order wrangler applies them on a new database:

| File | Contents |
| --- | --- |
| `migrations/0001_schema.sql` | Tables |
| `migrations/0002_seed.sql` | Classes, settings, placeholder labour. No customers or passwords |
| `migrations/0003_systems.sql` | System rules, generated from `src/designer/catalogue.ts` |
| `migrations/0004_pricebook.sql` | Generated costs. The workbook is not committed |
| `migrations/0005_auth.sql` | Login attempts and the one-time setup flag |
| `migrations/0006_roles_jobs.sql` | Roles, job types, and the fuller customer and job columns |
| `migrations/0007_invites_safa.sql` | Staff invites, and Safa-Slat marked active |

The column list for an import is [docs/schema.md](docs/schema.md). Do not commit customer or job rows.

After the systems migration, edits made under Systems live in D1. Regenerating `0003` does not overwrite a database that has already been migrated.

## What you can do

- Customers, contacts and sites. Customer class sets the discount: Home Owner and Maintenance 0%, Builder 5%, Construction 10%, Project 15%, Special Project 20%.
- Jobs from lead through measure, quote sent, accepted, deposit paid, in production, installed, invoiced and paid. Lost and cancelled sit beside that list.
- Designs customers send from the balustrade and fence designer, on the website or in SetOut, arrive as a lead, with their picture, their own sizes and a draft quote. They are posted to `/api/designs`. The job page shows each of their sizes beside what it became in the run, what is still to sort out, and what was assumed. Boundaryline and Urban Group sides open filled in on the fence calculator. A pool fence can have a style on each side: Unex sides are runs on the draft quote, and gates in them are priced by hand. A changed design is another draft quote on the same job. The rules are in `src/designer/customer-design.ts`.
- Quotes with versions. A draft recalculates. Sent and accepted versions keep the stored price. A new version copies the inputs and calculates again. A manual discount replaces the class discount and cannot exceed 35%.
- Designer for each Unex style BCL still sells, plus Boundaryline, Extreme and handrails. Inactive 2026 styles stay in the admin list and out of the quote dropdown. Wilton is omitted.
- Mixed flat and stair runs. Pitch is an angle, or a step count with riser and tread. The elevation is to scale. Rails, channels and posts carry saw angles. Raked glass is a parallelogram in the DXF and the PDF.
- Cutting list per profile, 3.5 mm kerf, reusable offcuts from 500 mm, using the offcut store before a new bar.
- Glass order for Glasslines: one DXF per pane and a PDF, named `BC-00001_GlassOrder_YYYYMMDD.pdf`, `BC-00001_P1_850x914_06CLTGH.dxf`, and `BC-00001_Glass_DXF.zip`. Customer names are not written into those files.
- A printable purchase order for bars and hardware. Glass stays on the Glasslines order.
- Settings for markups, GST, kerf, offcut length, cut-length or full-bar extrusion cost, and the labour placeholders.
- Xero: OAuth connect, contact sync, and a draft invoice or a deposit invoice. Tokens stay in D1. No invoice is sent to a customer from this app.

## Designer rules

Rules are data on each system, not a shared macro with a style switch. The formula language is a small parser (`src/designer/formula.ts`). It does not use `eval`.

Worked level examples the tests lock to the V6 predicted column:

| Job | What matches | What does not |
| --- | --- | --- |
| Avon 242778, 3900 × 1000, top fix concrete, PRR, 6 mm | Posts, rails, channels, glass 825 × 914, plates BSLR, fixings, seals, glazing 40 min | SRD 7.70 m against V6 7.40 m. Fab 155 min and install 206.5 min against the note's rounded 154 and 206, and against V6 170 and 250 |
| Finline 241960, 3000 × 1100, face fix, one wall end | Channels, 29 fins at 1273 mm, one APQ2, coach screws | Fab 178.4 and install 218 against the note's 178 and 217, and against V6 153 and 166. Fin length follows `finAddFace` (173, not the supplier 164) |
| Ascot 242926, 2100 × 1100, top fix, double joist | Posts, VRE, bottom rail, 16 balusters, BSMB, screws | DRI2 is the fleet deduction, bay − 42 = 1008 mm. V6 stored bay − 22 = 1028 mm. Fab 107 and install 118 against the note's 106 and 120, and against V6 128 and 165. This top-fix example still uses coach screws, which is what the stored job did |

The stair example is not a stored V6 bill, because V6 stair runs were drawn in SketchUp. The test is a 3-4-5 Ascot flight: 1200 mm landing, six steps of 180 / 240, 1200 mm landing, height 900 mm from the pitch line. Slope is 1800 mm, pitch 36.87°. Caps, bottom rails, balusters and post tops are asserted, including the parallelogram glass path on an Avon flight. Assumptions are listed in [docs/designer-defaults.md](docs/designer-defaults.md).

NZBC F4 checks warn and do not block a save. Stair height is 900 mm measured vertically from the pitch line. The stair triangle warns when the perpendicular gap under the rail is over 150 mm.

## Pricing and labour

Sell price is cost times the markup (aluminium and hardware ×2, glass ×2.5, labour ×2), then the discount, then 15% GST. Money is rounded half-up to the cent. A missing cost is $0 and marked on the line. Several hardware codes in the designer have no price in the workbook (ANGG, PRCT, VECT, SWL6 and the placeholder screw codes).

Extrusions default to cut length. Purchase orders still list full bars. Edge polish is measured and rated at $0/m until Settings has a real rate.

Labour rates are placeholders, highlighted in Settings: workshop $60/h, install $80/h, delivery and outwork $90/h.

## Xero

Set these in `.dev.vars` or as Worker secrets. Do not commit them.

- `XERO_CLIENT_ID`
- `XERO_CLIENT_SECRET`
- `XERO_REDIRECT_URI` — `http://localhost:8787/app/settings/xero/callback` locally

The app uses the confidential-client code flow (no PKCE), scopes `offline_access accounting.transactions accounting.contacts`, and creates `ACCREC` drafts with amounts exclusive of GST (`OUTPUT2`, 15%). The sales account defaults to `200`. Change it in Settings to match the chart of accounts. A deposit invoice is 50% of the ex-GST nett. The live connection has not been tested against a Xero organisation.

## Auth

Passwords are PBKDF2-SHA256, 100,000 iterations. Nobody else sets a password: the first admin chooses one at `/setup`, and later people choose one from their invite link. The session cookie is HMAC-SHA256, HttpOnly, SameSite=Lax, Secure on HTTPS, and expires after 14 days. Login, setup and invite acceptance each stop for 15 minutes after 8 failures. What a person can open depends on the ticks on their role. In production the worker refuses to log anyone in until `SESSION_SECRET` is set. Locally, an empty secret falls back to a fixed dev value so `wrangler dev` works. CSRF for this MVP is SameSite=Lax only.

The first admin is created at `/setup`. The token is the Worker secret `SETUP_TOKEN`. Cloudflare does not show secret values after they are saved. Production setup is already closed. Do not clear `bootstrap.used_at`.

Cookies are host-only: there is no `Domain` attribute, so a session on `portal.balustrading.co.nz` is not sent to the public website, and a session on workers.dev stays on that host. Both production hosts set `Secure`. A browser `Origin` must match the host it is calling. `https://balustrading.co.nz` is not an allowed origin.

## Deploy

Production is the Worker `bcl-portal`. `npx wrangler deploy` from `main` publishes it. The config keeps `workers.dev` on and attaches only `portal.balustrading.co.nz`. It does not change other DNS records.

GitHub Actions runs tests on every push and pull request (`.github/workflows/ci.yml`). A push to `main` then applies any new D1 migration and deploys (`.github/workflows/deploy.yml`). That job needs a repository secret named `CLOUDFLARE_API_TOKEN`. The account id is already in the workflow.

Create the token in the Cloudflare dashboard under My Profile → API Tokens. Limit it to this account. Include Workers Scripts Edit, D1 Edit, and, so later deploys can keep the custom domain, DNS Edit and Workers Routes Edit on the `balustrading.co.nz` zone only. Add it under GitHub → Settings → Secrets and variables → Actions. Then re-run the failed Deploy workflow. Do not put the token in the repo.

### Migrations

```bash
npm run db:migrate          # local database
npm run db:migrate:remote   # production bcl-portal
```

Wrangler records applied filenames in `d1_migrations` and skips them. `0001` through `0007` are already applied on production. Add a new file under `migrations/` with the next number. Do not edit a file that has already been applied, and do not delete or reseed production to make an old file run again.

### Rotate secrets

Dashboard → Workers & Pages → `bcl-portal` → Settings → Variables and Secrets. `wrangler deploy` keeps secrets that are already stored.

- `SESSION_SECRET`: replace it and everyone signs in again. Do not commit the value.
- `SETUP_TOKEN`: only used while no staff user exists. Setup is closed.
- `DESIGN_INTAKE_TOKEN`: lets the website and SetOut send designs in. Use a long random value and put the same one on whichever sends them (`PORTAL_TOKEN` in SetOut). Without it `/api/designs` turns everything away.
- `XERO_CLIENT_ID`, `XERO_CLIENT_SECRET`, `XERO_REDIRECT_URI`: when Xero is connected, the redirect URI has to match the host used to click Connect, `https://portal.balustrading.co.nz/app/settings/xero/callback`.

## Not in this version

- Xero is a scaffold: draft invoices only, no payment webhooks, no branded invoice PDF.
- Boundaryline, Extreme, handrails, Keston fin lengths and several partial styles do not calculate a full bill. The quote can carry a manual price.
- Pack sizes are unknown, so purchase-order quantities are the exact count, not a carton.
- The R2 bucket `bcl-portal-files` stores job files uploaded on a job. Glass files are still downloaded, not stored.
- The longer pipeline in the October requirements (Stripe, a customer portal, supplier portals) is not built.

## Questions for Matt

1. Are the labour minutes and the placeholder hourly rates close enough to use, or should the coefficients change?
2. Ascot inner rail: fleet deduction is 42 mm (this app) and the stored job used 22 mm. Which is the rule? The same question applies to the bottom-rail deduction, which moves between about 130 and 210 mm in the old jobs.
3. Ascot top fix on the stored job uses coach screws, not threaded rod. Is that right for concrete as well as timber?
4. Spectra counted no horizontal AIR in V6. Should this app keep counting it? The DRH end length is marked unconfirmed.
5. Stair assumptions: vertical infill length, post top cut following the steeper bay, mitre only when chosen, cap deduction split across the outer ends, and one plate type for a mixed landing-and-stair run. Which of those should change?
6. Glasslines: are the layer names CUT, HOLES, CUTOUTS and TEXT what the cutter expects, and is the parallelogram outline (plumb ends, vertical height) the shape they want to cut?
7. Do Camden, Hampton, Metropolis, Henley, Surreal, Arena-Points or GlasStrut still get quoted? Safa-Slat is an active style. Wilton is left out entirely.
8. The fixing-spec maximum post spacing is only seeded for Ascot and Windsor. What are the others?
9. What is the edge-polish rate per metre?
10. Should quote cost stay on cut length, or move to the full bar?
11. The workbook's kg/m column is 0 or 1, so it was not imported. Stock lengths 4600 and 5200 were ignored. Is that right?
12. Viridian, Metro and Pilkington glass rows are flagged legacy. Are any of them still ordered?
13. Xero account code 200 and tax type OUTPUT2 need confirming against the live chart of accounts.
