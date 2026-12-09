import { DatabaseSync } from "node:sqlite";

export function memoryDb(): DatabaseSync {
  return new DatabaseSync(":memory:");
}

/** Enough of D1 for the app's prepare/bind/first/all/run calls. */
export function asD1(db: DatabaseSync): D1Database {
  const statement = (sql: string, values: unknown[]) => ({
    bind(...next: unknown[]) {
      return statement(sql, next);
    },
    async first<T>() {
      return (db.prepare(sql).get(...(values as Array<string | number | null | bigint>)) as T | undefined) ?? null;
    },
    async all<T>() {
      return { results: db.prepare(sql).all(...(values as Array<string | number | null | bigint>)) as T[] };
    },
    async run() {
      const info = db.prepare(sql).run(...(values as Array<string | number | null | bigint>));
      return { success: true, meta: { last_row_id: Number(info.lastInsertRowid), changes: info.changes } };
    },
  });
  return {
    prepare(sql: string) {
      return statement(sql, []);
    },
  } as D1Database;
}
