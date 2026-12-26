/**
 * fakeSupabase — an in-memory Supabase stand-in for hook tests.
 *
 * Implements the exact chained API the data hooks use
 * (`.from().select().eq().in().order()`, `.maybeSingle()`, `.upsert()`,
 * `.update().eq()`, `.insert()`) against plain arrays, mirroring
 * src/lib/mockSupabase. `onExec` can inject a failure for a (table, mode)
 * pair — modes are "read" | "maybeSingle" | "upsert" | "update" | "insert"
 * — to exercise error paths.
 */

export type Row = Record<string, unknown>;
export type FakeTables = Record<string, Row[]>;

type Mode = "read" | "maybeSingle" | "upsert" | "update" | "insert";
export type FailFn = (table: string, mode: Mode) => string | null;

interface ExecResult {
  data: unknown;
  error: { message: string } | null;
}

export function makeFakeClient(tables: FakeTables, onExec?: FailFn) {
  let sequence = 0;

  const from = (table: string) => {
    const rows = () => (tables[table] ??= []);
    const filters: Array<[string, unknown]> = [];
    const inFilters: Array<[string, unknown[]]> = [];
    let updateData: Row | null = null;
    let insertData: Row | null = null;
    let upsertData: Row | null = null;
    let upsertOnConflict: string | null = null;
    let wantSingle = false;

    const matched = () =>
      rows().filter(
        (row) =>
          filters.every(([col, val]) => row[col] === val) &&
          inFilters.every(([col, vals]) => vals.includes(row[col]))
      );

    const exec = (mode: Mode): Promise<ExecResult> => {
      const injected = onExec?.(table, mode) ?? null;
      if (injected) return Promise.resolve({ data: null, error: { message: injected } });

      if (upsertData) {
        const keys = (upsertOnConflict ?? "").split(",").filter(Boolean);
        const existing = rows().find((row) =>
          keys.every((key) => row[key] === (upsertData as Row)[key])
        );
        if (existing) {
          Object.assign(existing, upsertData);
        } else {
          rows().push({
            id: `gen-${++sequence}`,
            created_at: new Date().toISOString(),
            ...upsertData,
          });
        }
        return Promise.resolve({ data: null, error: null });
      }

      if (insertData) {
        rows().push({
          id: `gen-${++sequence}`,
          created_at: new Date().toISOString(),
          ...insertData,
        });
        const inserted = rows()[rows().length - 1];
        return Promise.resolve({ data: [inserted], error: null });
      }

      if (updateData) {
        matched().forEach((row) => Object.assign(row, updateData));
        return Promise.resolve({ data: null, error: null });
      }

      const found = matched();
      return Promise.resolve({
        data: wantSingle ? (found[0] ?? null) : found,
        error: null,
      });
    };

    const builder = {
      select: () => builder,
      eq: (column: string, value: unknown) => {
        filters.push([column, value]);
        return builder;
      },
      in: (column: string, values: unknown[]) => {
        inFilters.push([column, values]);
        return builder;
      },
      order: () => builder,
      maybeSingle: () => {
        wantSingle = true;
        return exec("maybeSingle");
      },
      upsert: (row: Row, options?: { onConflict?: string }) => {
        upsertData = row;
        upsertOnConflict = options?.onConflict ?? null;
        return exec("upsert");
      },
      update: (data: Row) => {
        updateData = data;
        return builder;
      },
      insert: (row: Row) => {
        insertData = row;
        return exec("insert");
      },
      then: (
        onFulfilled?: ((value: ExecResult) => unknown) | null,
        onRejected?: ((reason: unknown) => unknown) | null
      ) =>
        exec(
          wantSingle ? "maybeSingle" : updateData ? "update" : insertData ? "insert" : "read"
        ).then(onFulfilled, onRejected),
    };

    return builder;
  };

  return { from };
}
