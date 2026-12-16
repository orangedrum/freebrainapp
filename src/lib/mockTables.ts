/**
 * mockTables — localStorage persistence for the dev-bypass mock client.
 *
 * The mock stores each table as a JSON array under `dev_table_<name>`.
 * Split out of `mockSupabase.ts` so both that file and `mockRpc.ts` can read
 * and write tables without importing each other (no cycle, AGENTS.md §1).
 *
 * These keys are also written directly by `devBypass.ts` (`seedMockTables`),
 * which translates legacy localStorage keys into table format on startup.
 */

export function readTable(table: string): any[] {
  try {
    return JSON.parse(localStorage.getItem(`dev_table_${table}`) || "[]");
  } catch {
    return [];
  }
}

export function writeTable(table: string, rows: any[]): void {
  localStorage.setItem(`dev_table_${table}`, JSON.stringify(rows));
}

export function genId(): string {
  return `dev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
