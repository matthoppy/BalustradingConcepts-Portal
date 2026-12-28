# D1 schema

This is the production database shape after `migrations/0001_schema.sql` through `migrations/0007_invites_safa.sql`. It is the map for a customer and job import. Do not commit customer data, and do not load it through this repository.

Dates are text. The app writes `datetime('now')` (`YYYY-MM-DD HH:MM:SS`) and form dates as `YYYY-MM-DD`. Integers used as flags are 0 or 1. Foreign keys are not enforced by D1. The import can insert in any order, but ids that point at another table should match.

`d1_migrations` is wrangler's bookkeeping table (applied filename, not business data). Leave it alone. The seven migration files are already applied on production. Do not replay them and do not delete rows to "start again".

## staff_users

A person who can log in. Passwords are chosen by that person. Do not import password hashes from V6.

`id` integer primary key. `email` text unique. `name` text. `role` text, legacy label, default `staff`. `password_hash` text. `is_demo` integer default 0. `created_at` text. `role_id` integer, added later, points at `roles.id`. `calendar_token` text, unique when set, added by `0008_schedule.sql`. It is the secret in that person's iCal link. Leave it null on import.

## roles

What a staff user is allowed to do. `permissions` is JSON with keys `invoicing`, `financials`, `costs`, `pricing_rules`, `settings`, `staff`, each 0 or 1.

`id` integer primary key. `name` text unique. `built_in` text: `admin`, `installer`, or null. `permissions` text.

Seeded rows: Admin (`built_in` `admin`, every permission on), Office (invoicing and financials on, the other four off), and Installer (`built_in` `installer`, every permission off, added by `0009_field.sql`). An installer sees assigned jobs and the schedule only. They never see sell prices, costs, or margins. Admin and Office rows are not changed by that migration.

## staff_invites

A one-time link so someone can set their own password. Do not import these, and do not copy the token columns into a dump you commit.

`id` integer primary key. `name` text. `email` text. `role_id` integer. `token` text. `token_hash` text unique. `expires_at` text. `created_at` text. `created_by` integer. `revoked_at` text. `accepted_at` text.

## login_attempts

Failed login, setup, and invite attempts, used only to lock a bucket for 15 minutes. Not import data.

`id` integer primary key. `bucket` text. `attempted_at` text.

## bootstrap

One row, `id` 1. `used_at` is set when the first admin is created. Setup is closed while that value is set. Do not clear it.

## customer_classes

Discount class. `code` text primary key. `name` text. `discount_pct` real.

Seeded codes include `home_owner`, `maintenance`, `builder`, `construction`, `project`, `special_project`, and `retail`. Point `customers.class_code` at one of these.

## customers

One customer, a person or a company. `code` is the visible customer code. The app generates `C00001` style codes when it is blank, and treats it as unique even though there is no unique index.

`id` integer primary key. `name` text. `class_code` text default `home_owner`. `phone` text. `email` text. `notes` text. `is_demo` integer default 0. `created_at` text. `code` text. `kind` text default `person` (`person` or `company`). `mobile` text. `address` text. `main_contact` text. `account_type` text default `cash` (`cash` or `account`). `credit_limit` real. `tax_exempt` integer default 0. `tax_exemption_code` text. `salesperson_id` integer, a `staff_users.id`.

## contacts

People at a customer, edited on their own form so a job save does not wipe them.

`id` integer primary key. `customer_id` integer. `name` text. `role` text. `phone` text. `email` text. `mobile` text. `use_for_email` integer default 0. Set `use_for_email` to 1 when quotes should be emailed to this contact.

## sites

A customer's site. Jobs can point at `sites.id`.

`id` integer primary key. `customer_id` integer. `name` text. `address` text. `notes` text.

## job_counter, quote_counter, po_counter

One row each (`id` must be 1) holding the next number. `next_no` integer. Production starts at 1 while no jobs exist. After an import, set `job_counter.next_no` to one past the highest job number so the next job does not collide.

## job_types

The job type dropdown. `barrier` selects the height and gap checks.

`id` integer primary key. `code` text unique. `name` text. `barrier` text. `sort_order` integer. `active` integer default 1.

Seeded rows: `residential` / housing, `commercial` / other, `pool` / pool, `heat_pump` / none. `jobs.job_type_code` should be one of those codes.

## jobs

One job. `number` is unique (`BC-00001`). `customer_id` is required. `occupancy` remains for the designer (`housing`, `other`, `pool`) and should match the job type. `children_present` is stored as 1. The form no longer asks it.

`id` integer primary key. `number` text unique. `customer_id` integer. `site_id` integer. `title` text. `status` text default `lead`. `occupancy` text default `housing`. `children_present` integer default 1. `notes` text. `is_demo` integer default 0. `created_at` text. `updated_at` text. `job_type_code` text default `residential`. `lead_source` text. `assignee_id` integer. `priority` text default `normal` (`low`, `normal`, `high`). `tags` text. `customer_ref` text. `variation_code` text. `region` text. `comments` text. `access_notes` text. `floor_level` text. `substrate` text. `fixing` text. `consent_required` integer. `consent_number` text. `styles` text. `approx_metres` real. `glass_spec` text. `finish_colour` text. `scope` text. `enquiry_date` text. `rfq_date` text. `quote_date` text. `quote_due` text. `quote_closed` text. `measure_date` text. `install_date` text. `lead_time_days` integer. `builder_name` text. `architect_name` text. `site_contact_name` text. `site_contact_phone` text. `site_contact_email` text. `delivery_date` text. `workshop_date` text. The last two are added by `0008_schedule.sql` and stay null until someone books a delivery or a workshop.

`status` values: `lead`, `measure`, `quote_sent`, `accepted`, `deposit_paid`, `in_production`, `installed`, `invoiced`, `paid`, `lost`, `cancelled`.

## job_parties

Sell-to, ship-to, and charge-to on a job. One row per role.

Primary key `(job_id, role)`. `role` is `sell`, `ship`, or `charge`. `source` text default `customer` (`customer`, `site`, or `custom`). `name` text. `address` text. `contact_name` text. `phone` text. `email` text.

## job_files

A file stored in the R2 bucket `bcl-portal-files`. The import does not need this table unless the files themselves are copied into that bucket.

`id` integer primary key. `job_id` integer. `r2_key` text. `filename` text. `content_type` text. `size_bytes` integer. `created_at` text.

## job_events

Status history. `actor_name` is the staff name shown on the job.

`id` integer primary key. `job_id` integer. `status` text. `note` text. `created_at` text. `actor_name` text.

## quotes

A quote header on a job. `number` is unique (`Q-00001`).

`id` integer primary key. `job_id` integer. `number` text unique. `created_at` text.

## quote_versions

One calculated version. Money columns are ex-GST except `gst_total` and `sell_total` (sell is inc-GST). `status` is `draft`, `sent`, or `accepted`.

`id` integer primary key. `quote_id` integer. `version_no` integer. Unique `(quote_id, version_no)`. `status` text default `draft`. `discount_pct` real. `manual_discount` integer default 0. `valid_days` integer. `notes` text. `cost_total` real. `gross_total` real. `nett_total` real. `gst_total` real. `sell_total` real. `created_at` text.

## quote_items

One designed run on a version. `input_json` is the designer input. `result_json` is the bill and drawing. `price_json` is the priced lines. Leave these null on an imported header that has no designed runs.

`id` integer primary key. `version_id` integer. `sort_order` integer default 0. `system_code` text. `description` text. `input_json` text. `result_json` text. `price_json` text. `manual_sell` real.

## suppliers

`id` integer primary key. `name` text unique. `notes` text.

## profiles

Extrusion profiles from the price book. Already seeded. Do not replace them as part of a customer import.

`id` integer primary key. `code` text unique. `description` text. `library` text. `classification` text. `stock_length_mm` integer default 6000.

## profile_prices

Cost per metre for a profile and finish. Already seeded.

`id` integer primary key. `profile_id` integer. `finish_group` text. `cost_per_m` real. `price_list_name` text default `seed`. `effective_from` text default `2026-01-01`. `effective_to` text.

## components

Hardware codes. Already seeded.

`id` integer primary key. `code` text unique. `description` text. `unit` text default `each`.

## component_prices

`id` integer primary key. `component_id` integer. `cost_each` real. `price_list_name` text default `seed`. `effective_from` text default `2026-01-01`. `effective_to` text.

## fills

Glass and infill codes. Already seeded. `legacy`, `unusable`, and `preferred` are 0 or 1.

`id` integer primary key. `code` text unique. `description` text. `library` text. `thickness_mm` real. `cost_per_m2` real. `legacy` integer default 0. `unusable` integer default 0. `preferred` integer default 0. `price_list_name` text default `seed`.

## systems

One balustrade style. `definition_json` holds the designer rules. Already seeded. Safa-Slat is active. An empty rules array falls back to the code catalogue until someone saves the system.

`code` text primary key. `name` text. `family` text. `active` integer default 1. `completeness` text. `postless` integer default 0. `uses_glass` integer default 0. `summary` text. `decision_notes` text. `definition_json` text.

## labour_rates

Placeholder hourly rates. `area` text primary key. `name` text. `rate_per_hour` real. `placeholder` integer default 1.

## settings

One row, `id` must be 1. Company markups and cutting settings. Already seeded. Do not overwrite it from a customer file.

`gst` real. `markup_aluminium` real. `markup_hardware` real. `markup_glass` real. `markup_labour` real. `max_discount` real. `kerf_mm` real. `min_offcut_mm` real. `extrusion_cost_basis` text. `edge_polish_per_m` real. `quote_valid_days` integer. `xero_sales_account` text. `deposit_pct` real.

## purchase_orders

`id` integer primary key. `job_id` integer. `quote_version_id` integer. `number` text unique. `supplier_name` text. `status` text default `draft`. `notes` text. `created_at` text.

## purchase_order_lines

`id` integer primary key. `po_id` integer. `code` text. `description` text. `qty` real. `unit` text. `length_mm` integer. `notes` text.

## offcuts

Reusable bar offcuts. `id` integer primary key. `profile_code` text. `length_mm` integer. `status` text default `available`. `source_job` text. `created_at` text.

## xero_tokens

One row, `id` 1, for the Xero connection. Leave it empty until Xero is connected. Do not import tokens.

`access_token` text. `refresh_token` text. `expires_at` text. `tenant_id` text. `tenant_name` text.

## schedule_bookings

A measure, install, delivery, or workshop booking on one job. Added by `0008_schedule.sql`. Saving a booking writes that job's matching date (`measure_date`, `install_date`, `delivery_date`, or `workshop_date`) and may move the stage forward. It does not rewrite other jobs.

`id` integer primary key. `job_id` integer. `kind` text (`measure`, `install`, `delivery`, `workshop`, `followup`). `title` text. `starts_at` text (`YYYY-MM-DD HH:MM`). `ends_at` text. `address` text. `notes` text. `created_by` integer. `created_at` text. `updated_at` text. `completed_at` text, `completed_by` integer, and `completion_note` text are added by `0009_field.sql` when a visit is marked done.

## schedule_assignees

Who is on a booking. One row per person. Primary key `(booking_id, staff_id)`.

## xero_links

A draft invoice created from a quote version.

`id` integer primary key. `job_id` integer. `quote_version_id` integer. `xero_invoice_id` text. `kind` text. `created_at` text.

## job_snags

A problem logged from site. Added by `0009_field.sql`. Resolving it needs a resolution note. A return visit is a later install booking pointed at by `return_booking_id`.

`id` integer primary key. `job_id` integer. `booking_id` integer. `category` text. `severity` text (`low`, `normal`, `high`). `description` text. `status` text (`open` or `resolved`). `reported_by` integer. `reported_name` text. `created_at` text. `assigned_to` integer. `assigned_name` text. `resolved_by` integer. `resolved_name` text. `resolved_at` text. `resolution_note` text. `return_booking_id` integer.

## job_files extras

`0009_field.sql` adds `kind` text (`completion` or `snag`), `snag_id` integer, and `booking_id` integer. Older file rows leave those null.

## job_designs

A design a customer sent from the balustrade and fence designer, on the website or in SetOut. Added by `0022_customer_designs.sql`. One row for each design and revision, so the same one sent twice is still one job. A changed design is a new row on the same job, with its own draft quote. Do not import into it.

`id` integer primary key. `external_job_id` text and `external_id` text are the sender's ids for the job or enquiry and the design. `revision` integer, unique with `external_id`. `reference` text is its number there. `url` text opens it there. `job_id` integer. `version_id` integer is the draft quote made from it, empty for Boundaryline and Urban Group fences and styles the Portal can't set out. `picture_file_id` integer points at `job_files`. `files_kept` integer. `payload_json` text is what was sent. `plan_json` text is what became of it, empty until the job is finished. `received_at` text.
