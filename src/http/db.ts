export async function one<T>(db: D1Database, sql: string, ...binds: Array<string | number | null>): Promise<T | null> {
  const row = await db.prepare(sql).bind(...binds).first<T>();
  return row ?? null;
}

export async function many<T>(db: D1Database, sql: string, ...binds: Array<string | number | null>): Promise<T[]> {
  const result = await db.prepare(sql).bind(...binds).all<T>();
  return result.results ?? [];
}

export async function run(db: D1Database, sql: string, ...binds: Array<string | number | null>): Promise<number> {
  const result = await db.prepare(sql).bind(...binds).run();
  return Number(result.meta.last_row_id ?? 0);
}

export async function nextNumber(db: D1Database, table: "job_counter" | "quote_counter" | "po_counter", prefix: string): Promise<string> {
  const row = await one<{ next_no: number }>(db, `UPDATE ${table} SET next_no = next_no + 1 WHERE id = 1 RETURNING next_no`);
  const issued = (row?.next_no ?? 1) - 1;
  return `${prefix}${String(issued).padStart(5, "0")}`;
}
