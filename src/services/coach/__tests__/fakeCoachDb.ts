// In-memory PostgREST stand-in for the coach service tests (not a test file).
// It evaluates the filters these services send — eq / in / is / gte / lte / lt
// and the `or` grammar of COMPLETED_SESSION_FILTER — then orders, ranges and
// limits the rows, so a test asserts on what a query RETURNS, not on which
// builder methods it happened to call. Every query is recorded.

export type Row = Record<string, unknown>;
type Predicate = (row: Row) => boolean;

export interface FakeQuery {
  table: string;
  calls: Array<{ method: string; args: unknown[] }>;
  /** Rows the query answered with. */
  returned: number;
}

const compare = (a: unknown, b: unknown): number => {
  const x = String(a);
  const y = String(b);
  return x < y ? -1 : x > y ? 1 : 0;
};

/** Split on commas that are not inside parentheses. */
function splitTopLevel(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of input) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current) parts.push(current);
  return parts;
}

/** One `or` term: `col.eq.v`, `col.is.null`, `col.not.is.null` or `and(...)`. */
function termPredicate(term: string): Predicate {
  const nested = /^(and|or)\((.*)\)$/.exec(term);
  if (nested) {
    const parts = splitTopLevel(nested[2] ?? '').map(termPredicate);
    return nested[1] === 'and'
      ? (row) => parts.every((p) => p(row))
      : (row) => parts.some((p) => p(row));
  }
  const [column = '', ...rest] = term.split('.');
  const negate = rest[0] === 'not';
  if (negate) rest.shift();
  const [op, ...valueParts] = rest;
  const value = valueParts.join('.');
  let predicate: Predicate;
  if (op === 'eq') predicate = (row) => row[column] != null && String(row[column]) === value;
  else if (op === 'is' && value === 'null') predicate = (row) => row[column] == null;
  else throw new Error(`fakeCoachDb: unsupported or-term "${term}"`);
  return negate ? (row) => !predicate(row) : predicate;
}

export interface FakeCoachDb {
  from: (table: string) => unknown;
  tables: Record<string, Row[]>;
  queries: FakeQuery[];
  /** Make every query on `table` answer with this error. */
  failTable: (table: string, message: string) => void;
}

export function createFakeCoachDb(tables: Record<string, Row[]> = {}): FakeCoachDb {
  const queries: FakeQuery[] = [];
  const failures = new Map<string, string>();

  const from = (table: string) => {
    const query: FakeQuery = { table, calls: [], returned: 0 };
    queries.push(query);
    const predicates: Predicate[] = [];
    const orders: Array<{ column: string; ascending: boolean }> = [];
    let offset = 0;
    let limit: number | undefined;
    const builder: Record<string, unknown> = {};
    const step =
      (method: string, apply: (...args: never[]) => void) =>
      (...args: unknown[]) => {
        query.calls.push({ method, args });
        (apply as (...a: unknown[]) => void)(...args);
        return builder;
      };

    builder.select = step('select', () => undefined);
    builder.eq = step('eq', (column: string, value: unknown) =>
      predicates.push((row) => row[column] === value)
    );
    builder.in = step('in', (column: string, list: unknown[]) =>
      predicates.push((row) => list.includes(row[column]))
    );
    builder.is = step('is', (column: string, value: unknown) =>
      predicates.push((row) => (value === null ? row[column] == null : row[column] === value))
    );
    builder.gte = step('gte', (column: string, value: unknown) =>
      predicates.push((row) => row[column] != null && compare(row[column], value) >= 0)
    );
    builder.lte = step('lte', (column: string, value: unknown) =>
      predicates.push((row) => row[column] != null && compare(row[column], value) <= 0)
    );
    builder.lt = step('lt', (column: string, value: unknown) =>
      predicates.push((row) => row[column] != null && compare(row[column], value) < 0)
    );
    builder.or = step('or', (expr: string) => {
      const parts = splitTopLevel(expr).map(termPredicate);
      predicates.push((row) => parts.some((p) => p(row)));
    });
    builder.order = step('order', (column: string, opts?: { ascending?: boolean }) =>
      orders.push({ column, ascending: opts?.ascending !== false })
    );
    builder.range = step('range', (start: number, end: number) => {
      offset = start;
      limit = end - start + 1;
    });
    builder.limit = step('limit', (n: number) => {
      limit = n;
    });
    // biome-ignore lint/suspicious/noThenProperty: stand-in for PostgREST's thenable query builder; production code awaits the chain.
    builder.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => {
      try {
        const failure = failures.get(table);
        if (failure) return resolve({ data: null, error: { message: failure } });
        const rows = (tables[table] ?? [])
          .filter((row) => predicates.every((p) => p(row)))
          .sort((a, b) => {
            for (const o of orders) {
              const c = compare(a[o.column], b[o.column]);
              if (c !== 0) return o.ascending ? c : -c;
            }
            return 0;
          });
        const page = rows.slice(offset, limit === undefined ? undefined : offset + limit);
        query.returned = page.length;
        return resolve({ data: page.map((r) => ({ ...r })), error: null });
      } catch (e) {
        return reject ? reject(e) : Promise.reject(e);
      }
    };
    return builder;
  };

  return {
    from,
    tables,
    queries,
    failTable: (table, message) => {
      failures.set(table, message);
    },
  };
}
