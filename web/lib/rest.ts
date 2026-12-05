// Read-only access to Supabase's REST API (PostgREST) with plain fetch: no SDK.
// Pages are rendered on the server and cached, so visitors never hit the
// database directly. A test source can be swapped in (see setSource).

export type Row = Record<string, unknown>;

export type Query = {
  select?: string;
  eq?: Record<string, string | number>;
  in?: Record<string, (string | number)[]>;
  order?: string[]; // e.g. ["match_no.asc"]
  fresh?: boolean;  // skip the cache (owner pages, right after a change)
};

type Source = (table: string, q: Query) => Promise<Row[]>;

const PAGE = 1000; // Supabase's default max rows per response
export const REVALIDATE_SECONDS = 300;

function toSearch(q: Query, offset: number): string {
  const p = new URLSearchParams();
  p.set("select", q.select ?? "*");
  for (const [k, v] of Object.entries(q.eq ?? {})) p.set(k, `eq.${v}`);
  for (const [k, vs] of Object.entries(q.in ?? {})) p.set(k, `in.(${vs.join(",")})`);
  if (q.order?.length) p.set("order", q.order.join(","));
  p.set("limit", String(PAGE));
  p.set("offset", String(offset));
  return p.toString();
}

const supabaseSource: Source = async (table, q) => {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.");
  const rows: Row[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/${table}?${toSearch(q, offset)}`, {
      headers: { apikey: key },
      ...(q.fresh ? { cache: "no-store" } : { next: { revalidate: REVALIDATE_SECONDS, tags: ["sic"] } }),
    } as RequestInit);
    if (!res.ok) throw new Error(`Supabase ${table}: HTTP ${res.status} ${await res.text()}`);
    const page = (await res.json()) as Row[];
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
};

let source: Source = supabaseSource;

/** Tests and previews replace the database with in-memory rows. */
export function setSource(s: Source) {
  source = s;
}

export function select<T = Row>(table: string, q: Query = {}): Promise<T[]> {
  return source(table, q) as Promise<T[]>;
}

/** In-memory source with the same filter semantics, for tests and previews. */
export function memorySource(tables: Record<string, Row[]>): Source {
  return async (table, q) => {
    let rows = [...(tables[table] ?? [])];
    for (const [k, v] of Object.entries(q.eq ?? {})) rows = rows.filter((r) => String(r[k]) === String(v));
    for (const [k, vs] of Object.entries(q.in ?? {})) {
      const set = new Set(vs.map(String));
      rows = rows.filter((r) => set.has(String(r[k])));
    }
    for (const o of [...(q.order ?? [])].reverse()) {
      const [col, dir] = o.split(".");
      rows.sort((a, b) => {
        const x = a[col] as number | string, y = b[col] as number | string;
        const c = x < y ? -1 : x > y ? 1 : 0;
        return dir === "desc" ? -c : c;
      });
    }
    return rows;
  };
}
