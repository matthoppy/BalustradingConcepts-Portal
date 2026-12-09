export const PERMISSIONS = [
  { key: "invoicing", label: "Invoicing and Xero", detail: "Draft invoices, deposits, and the Xero connection." },
  { key: "financials", label: "Financial reports and totals", detail: "Sell prices, GST, and quote totals." },
  { key: "costs", label: "Cost prices, rates, markups and margins", detail: "Cost prices, supplier and Glasslines rates, markups, margins, and the price book." },
  { key: "pricing_rules", label: "Labour rates and pricing rules", detail: "Hourly labour rates and system rule parameters." },
  { key: "settings", label: "Company settings", detail: "GST, kerf, job types, and other company defaults." },
  { key: "staff", label: "Staff and role management", detail: "Add people and choose what each role can do." },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];

export type PermissionMap = Record<PermissionKey, boolean>;

export function emptyPermissions(): PermissionMap {
  return { invoicing: false, financials: false, costs: false, pricing_rules: false, settings: false, staff: false };
}

export function allPermissions(): PermissionMap {
  return { invoicing: true, financials: true, costs: true, pricing_rules: true, settings: true, staff: true };
}

/** Office can invoice and see sell-side totals. Costs, rules, settings and staff stay off. */
export function officePermissions(): PermissionMap {
  return { invoicing: true, financials: true, costs: false, pricing_rules: false, settings: false, staff: false };
}

export function permissionsJson(map: PermissionMap): string {
  const out: Record<string, number> = {};
  for (const item of PERMISSIONS) out[item.key] = map[item.key] ? 1 : 0;
  return JSON.stringify(out);
}

export function parsePermissions(raw: string | null | undefined, admin: boolean): PermissionMap {
  if (admin) return allPermissions();
  const map = emptyPermissions();
  if (!raw) return map;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const item of PERMISSIONS) map[item.key] = parsed[item.key] === 1 || parsed[item.key] === true;
  } catch {
    return emptyPermissions();
  }
  return map;
}

export function can(user: { admin?: boolean; permissions?: PermissionMap } | null | undefined, key: PermissionKey): boolean {
  if (!user) return false;
  if (user.admin) return true;
  return !!user.permissions?.[key];
}

export function permissionsFromForm(body: Record<string, string>): PermissionMap {
  const map = emptyPermissions();
  for (const item of PERMISSIONS) map[item.key] = body[`perm_${item.key}`] === "1";
  return map;
}
