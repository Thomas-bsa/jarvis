import "server-only";
import { randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { after } from "next/server";
import postgres from "postgres";
import type { HealthDays } from "@/core/health";
import { fold } from "@/core/text";
import type {
  AgendaEvent, Brief, Calendar, Connection, Fact, ListItem, Note, Paper, Place, Profile, Protocol, Quest, Reminder, Talk, Trace, Watch,
} from "@/core/types";

// Delta keeps everything as small documents in one table ("delta_docs"), which it creates
// by itself. With no database address, on a computer, the same documents go to a local file.

export interface Kinds {
  profile: Partial<Profile>;
  secret: Record<string, string>;
  session: { label: string; seen: string };
  attempt: Record<string, never>;
  event: AgendaEvent;
  reminder: Reminder;
  calendar: Calendar;
  item: ListItem;
  note: Note;
  fact: Fact;
  talk: Talk;
  protocol: Protocol;
  brief: Brief;
  connection: Connection;
  watch: Watch;
  quest: Quest;
  document: Paper;
  /** What Delta did, for the owner to read. */
  log: Trace;
  /** What waits for the owner's word: a message to send, something to erase. */
  held: { tool: string; args: Record<string, unknown>; what: string; until: number; said: string; turn?: string | null; place: Place };
  /** One document a month, named after it. */
  health: { days: HealthDays };
  device: { subscription: { endpoint: string; keys: { p256dh: string; auth: string } }; label: string };
  mark: Record<string, never>;
  state: Record<string, unknown>;
  cache: { until: number; value: unknown };
}
export type Kind = keyof Kinds;
export type Doc<K extends Kind> = Kinds[K] & { id: string; created: string };

interface Options {
  /** Newest first instead of oldest first. */
  newest?: boolean;
  limit?: number;
  /** Heavy fields to leave behind. */
  omit?: string[];
  /** Only these documents. */
  ids?: string[];
}
interface Row {
  kind: string;
  id: string;
  created: string;
  data: Record<string, unknown>;
}

interface Backend {
  rows(kinds: string[], o: Options): Promise<Row[]>;
  get(kind: string, id: string): Promise<Row | null>;
  /** Documents holding at least one of these word stems (plain letters and digits), best first. */
  search(kind: string, stems: string[], limit: number): Promise<Row[]>;
  put(kind: string, id: string, data: object): Promise<void>;
  patch(kind: string, id: string, data: object): Promise<Row | null>;
  claim(kind: string, id: string, data: object): Promise<boolean>;
  remove(kind: string, ids: string[]): Promise<number>;
  removeBefore(kind: string, iso: string): Promise<void>;
  erase(): Promise<void>;
}

// ---------- Address ----------

/** Integrations may add a prefix (STORAGE_POSTGRES_URL…), so any matching name will do. */
export function databaseVariable(): string | null {
  const keys = Object.keys(process.env).filter((k) => process.env[k]);
  const pick = (re: RegExp) => keys.filter((k) => re.test(k)).sort((a, b) => a.length - b.length)[0];
  return (
    pick(/(^|_)POSTGRES_URL$/) ??
    pick(/(^|_)DATABASE_URL$/) ??
    pick(/(^|_)SUPABASE_DB_URL$/) ??
    pick(/(^|_)POSTGRES_URL_NON_POOLING$/) ??
    null
  );
}

export class MissingDatabase extends Error {
  constructor() {
    super("Aucune base de données n'est reliée à Delta.");
    this.name = "MissingDatabase";
  }
}

/** Hosted without a database: files would vanish between two visits, so Delta refuses to start. */
export const databaseMissing = () => !databaseVariable() && Boolean(process.env.VERCEL);

// ---------- Postgres ----------

let client: postgres.Sql | null = null;
let used = 0;
let busy = 0;
let ready: Promise<void> | null = null;

function connect(): postgres.Sql {
  // Between two visits the server is frozen and its connections die silently:
  // after a few idle seconds, start from a fresh one.
  if (client && !busy && Date.now() - used > 4000) drop();
  if (!client) {
    const url = new URL(process.env[databaseVariable()!]!);
    const local = ["localhost", "127.0.0.1"].includes(url.hostname);
    url.search = ""; // hosted addresses carry flags that Postgres rejects
    client = postgres(url.toString(), {
      prepare: false, // required by Supabase's connection pooler
      max: 1,
      idle_timeout: 5,
      connect_timeout: 10,
      fetch_types: false,
      onnotice: () => {},
      ssl: local ? false : "require",
    });
  }
  used = Date.now();
  return client;
}

function drop() {
  void client?.end({ timeout: 1 }).catch(() => {});
  client = null;
}

function inTime<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  return Promise.race([
    work,
    new Promise<never>((_, no) => {
      timer = setTimeout(() => no(new Error("La base de données ne répond pas.")), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

const LOST = /CONNECTION_|CONNECT_TIMEOUT|ECONN|EPIPE|ETIMEDOUT|ne répond pas/;

async function query<T>(work: (s: postgres.Sql) => Promise<T>, retry = true): Promise<T> {
  const s = connect();
  busy++;
  try {
    ready ??= createTable(s).catch((e) => {
      ready = null;
      throw e;
    });
    await inTime(ready, 15000);
    return await inTime(work(s), 12000);
  } catch (e) {
    const code = String((e as { code?: string }).code ?? "") + String((e as Error).message);
    if (!retry || !LOST.test(code)) throw e;
    if (client === s) drop();
    return await query(work, false);
  } finally {
    busy--;
    used = Date.now();
  }
}

async function createTable(s: postgres.Sql) {
  const [t] = await s`select relrowsecurity as locked from pg_class where oid = to_regclass('public.delta_docs')`;
  if (t?.locked) return;
  await s.begin(async (tx) => {
    await tx`set local lock_timeout = '5s'`;
    // Two servers may wake up together: only one creates the table.
    await tx`select pg_advisory_xact_lock(3374471)`;
    await tx`create table if not exists public.delta_docs (
      kind text not null,
      id text not null,
      created timestamptz not null default now(),
      data jsonb not null,
      primary key (kind, id)
    )`;
    await tx`create index if not exists delta_docs_by_date on public.delta_docs (kind, created desc)`;
    // Only this server reads the table: Supabase's public address gets nothing.
    await tx`alter table public.delta_docs enable row level security`;
  });
}

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));
const row = (r: postgres.Row): Row => ({ kind: r.kind, id: r.id, created: iso(r.created), data: r.data });

/** Accents fall, in the database as in fold(). */
const ACCENTED = "àáâäãåçèéêëìíîïñòóôöõùúûüýÿÀÁÂÄÃÅÇÈÉÊËÌÍÎÏÑÒÓÔÖÕÙÚÛÜÝ";
const PLAIN = "aaaaaaceeeeiiiinooooouuuuyyaaaaaaceeeeiiiinooooouuuuy";

const pg: Backend = {
  rows: (kinds, o) =>
    query(async (s) => {
      const data = (o.omit ?? []).reduce((acc, key) => s`${acc} - ${key}::text`, s`data`);
      const order = o.newest ? s`created desc, id` : s`created, id`;
      const rows = await s`select kind, id, created, ${data} as data from public.delta_docs
        where kind in ${s(kinds)} ${o.ids ? (o.ids.length ? s`and id in ${s(o.ids)}` : s`and false`) : s``} order by ${order} ${o.limit ? s`limit ${o.limit}` : s``}`;
      return rows.map(row);
    }),
  get: (kind, id) =>
    query(async (s) => {
      const [r] = await s`select kind, id, created, data from public.delta_docs where kind = ${kind} and id = ${id}`;
      return r ? row(r) : null;
    }),
  search: (kind, stems, limit) =>
    query(async (s) => {
      if (!stems.length) return [];
      const hits = stems.reduce((sum, w) => s`${sum} + (words like ${`%${w}%`})::int`, s`0`);
      const rows = await s`select kind, id, created, data from (
          select kind, id, created, data, ${hits} as hits from (
            select *, replace(replace(translate(lower(data::text), ${ACCENTED}, ${PLAIN}), 'œ', 'oe'), 'Œ', 'oe') as words
            from public.delta_docs where kind = ${kind}
          ) plain
        ) counted where hits > 0 order by hits desc, created desc limit ${limit}`;
      return rows.map(row);
    }),
  put: (kind, id, data) =>
    query(async (s) => {
      await s`insert into public.delta_docs (kind, id, data) values (${kind}, ${id}, ${s.json(data as postgres.JSONValue)})
        on conflict (kind, id) do update set data = excluded.data`;
    }),
  patch: (kind, id, data) =>
    query(async (s) => {
      const [r] = await s`update public.delta_docs set data = data || ${s.json(data as postgres.JSONValue)}
        where kind = ${kind} and id = ${id} returning kind, id, created, data`;
      return r ? row(r) : null;
    }),
  claim: (kind, id, data) =>
    query(async (s) => {
      const rows = await s`insert into public.delta_docs (kind, id, data) values (${kind}, ${id}, ${s.json(data as postgres.JSONValue)})
        on conflict do nothing returning id`;
      return rows.length > 0;
    }),
  remove: (kind, ids) =>
    query(async (s) => {
      if (!ids.length) return 0;
      const rows = await s`delete from public.delta_docs where kind = ${kind} and id in ${s(ids)} returning id`;
      return rows.length;
    }),
  removeBefore: (kind, before) =>
    query(async (s) => {
      await s`delete from public.delta_docs where kind = ${kind} and created < ${before}`;
    }),
  erase: () =>
    query(async (s) => {
      await s`delete from public.delta_docs`;
    }),
};

/** Raw SQL, for the clock that runs inside Supabase. */
export const sql = query;

// ---------- Local file ----------

type FileData = Record<string, Record<string, { created: string; data: Record<string, unknown> }>>;
const FILE = path.join(process.cwd(), ".data", "delta.json");
let queue: Promise<unknown> = Promise.resolve();

async function load(): Promise<FileData> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8")) as FileData;
  } catch (e) {
    if ((e as { code?: string }).code === "ENOENT") return {};
    throw e;
  }
}

/** One operation at a time, and a write is never seen half done. */
function onFile<T>(work: (d: FileData) => T, write: boolean): Promise<T> {
  const next = queue.then(async () => {
    const d = await load();
    const result = work(d);
    if (write) {
      await fs.mkdir(path.dirname(FILE), { recursive: true });
      await fs.writeFile(`${FILE}.tmp`, JSON.stringify(d));
      await fs.rename(`${FILE}.tmp`, FILE);
    }
    return result;
  });
  queue = next.catch(() => {});
  return next;
}

const without = (data: Record<string, unknown>, omit?: string[]) =>
  omit?.length ? Object.fromEntries(Object.entries(data).filter(([k]) => !omit.includes(k))) : data;

const spoken = (v: unknown): string =>
  typeof v === "string" ? v : Array.isArray(v) ? v.map(spoken).join(" ") : v && typeof v === "object" ? Object.values(v).map(spoken).join(" ") : "";

const file: Backend = {
  rows: (kinds, o) =>
    onFile((d) => {
      const rows = kinds.flatMap((kind) =>
        Object.entries(d[kind] ?? {})
          .filter(([id]) => !o.ids || o.ids.includes(id))
          .map(([id, x]) => ({ kind, id, created: x.created, data: without(x.data, o.omit) }))
      );
      rows.sort((a, b) => (o.newest ? b.created.localeCompare(a.created) : a.created.localeCompare(b.created)));
      return o.limit ? rows.slice(0, o.limit) : rows;
    }, false),
  get: (kind, id) =>
    onFile((d) => {
      const x = d[kind]?.[id];
      return x ? { kind, id, created: x.created, data: x.data } : null;
    }, false),
  search: (kind, stems, limit) =>
    onFile((d) => {
      const rows = Object.entries(d[kind] ?? {}).map(([id, x]) => {
        const words = fold(spoken(x.data));
        return { hits: stems.filter((w) => words.includes(w)).length, row: { kind, id, created: x.created, data: x.data } };
      });
      return rows
        .filter((x) => x.hits)
        .sort((a, b) => b.hits - a.hits || b.row.created.localeCompare(a.row.created))
        .slice(0, limit)
        .map((x) => x.row);
    }, false),
  put: (kind, id, data) =>
    onFile((d) => {
      d[kind] ??= {};
      d[kind][id] = { created: d[kind][id]?.created ?? new Date().toISOString(), data: data as Record<string, unknown> };
    }, true),
  patch: (kind, id, data) =>
    onFile((d) => {
      const x = d[kind]?.[id];
      if (!x) return null;
      x.data = { ...x.data, ...data };
      return { kind, id, created: x.created, data: x.data };
    }, true),
  claim: (kind, id, data) =>
    onFile((d) => {
      d[kind] ??= {};
      if (d[kind][id]) return false;
      d[kind][id] = { created: new Date().toISOString(), data: data as Record<string, unknown> };
      return true;
    }, true),
  remove: (kind, ids) =>
    onFile((d) => {
      let n = 0;
      for (const id of ids) if (d[kind]?.[id] && delete d[kind][id]) n++;
      return n;
    }, true),
  removeBefore: (kind, before) =>
    onFile((d) => {
      for (const [id, x] of Object.entries(d[kind] ?? {})) if (x.created < before) delete d[kind][id];
    }, true),
  erase: () =>
    onFile((d) => {
      for (const kind of Object.keys(d)) delete d[kind];
    }, true),
};

// ---------- What the rest of Delta uses ----------

function backend(): Backend {
  if (databaseVariable()) return pg;
  if (process.env.VERCEL) throw new MissingDatabase();
  return file;
}

const doc = <K extends Kind>(r: Row) => ({ ...r.data, id: r.id, created: r.created }) as unknown as Doc<K>;
export const newId = () => randomBytes(9).toString("base64url");

export const db = {
  async all<K extends Kind>(kind: K, options: Options = {}): Promise<Doc<K>[]> {
    return (await backend().rows([kind], options)).map(doc<K>);
  },
  /** Several kinds in a single trip to the database. */
  async several<K extends Kind>(...kinds: K[]): Promise<{ [P in K]: Doc<P>[] }> {
    const out = Object.fromEntries(kinds.map((k) => [k, []])) as unknown as { [P in K]: Doc<P>[] };
    for (const r of await backend().rows(kinds, {})) out[r.kind as K].push(doc<K>(r) as never);
    return out;
  },
  async get<K extends Kind>(kind: K, id: string): Promise<Doc<K> | null> {
    const r = await backend().get(kind, id);
    return r ? doc<K>(r) : null;
  },
  /** Documents holding at least one of these word stems (see stems()), best first. */
  async search<K extends Kind>(kind: K, stems: string[], limit: number): Promise<Doc<K>[]> {
    return (await backend().search(kind, stems, limit)).map(doc<K>);
  },
  async add<K extends Kind>(kind: K, data: Kinds[K]): Promise<string> {
    const id = newId();
    await backend().put(kind, id, data);
    return id;
  },
  put: <K extends Kind>(kind: K, id: string, data: Kinds[K]) => backend().put(kind, id, data),
  async patch<K extends Kind>(kind: K, id: string, data: Partial<Kinds[K]>): Promise<Doc<K> | null> {
    const r = await backend().patch(kind, id, data);
    return r ? doc<K>(r) : null;
  },
  /** True for the first caller only: what must happen once happens once. */
  claim: <K extends Kind>(kind: K, id: string, data: Kinds[K]) => backend().claim(kind, id, data),
  remove: (kind: Kind, ...ids: string[]) => backend().remove(kind, ids),
  removeBefore: (kind: Kind, date: Date) => backend().removeBefore(kind, date.toISOString()),
  /** Everything, for good. */
  erase: () => backend().erase(),
};

const PATIENCE = 1200;
/** What is being fetched right now: two pages opened together ask only once. */
const going = new Map<string, Promise<unknown>>();

/**
 * A value kept for a while, so that Delta does not ask the same thing twice. When the
 * source is slow or down, the previous answer is given (up to `stale` seconds after it
 * expired) and the new one arrives in the background.
 */
export async function cached<T>(key: string, seconds: number, make: () => Promise<T>, stale = seconds * 6): Promise<T> {
  const hit = await db.get("cache", key).catch(() => null);
  if (hit && hit.until > Date.now()) return hit.value as T;
  const start = () => {
    const fetching = make()
      .then(async (value) => {
        await db.put("cache", key, { until: Date.now() + seconds * 1000, value }).catch(() => {});
        return value;
      })
      .finally(() => going.delete(key));
    going.set(key, fetching);
    return fetching;
  };
  const work = (going.get(key) as Promise<T> | undefined) ?? start();
  if (!hit || hit.until + stale * 1000 < Date.now()) return work;
  const late = Symbol();
  let timer: NodeJS.Timeout;
  const first = await Promise.race([work.catch(() => late), new Promise<symbol>((ok) => (timer = setTimeout(() => ok(late), PATIENCE)))]);
  clearTimeout(timer!);
  if (first !== late) return first as T;
  const finish = () => work.then(() => {}, () => {});
  try {
    after(finish);
  } catch {
    void finish(); // outside a request, nothing needs to be held open
  }
  return hit.value as T;
}
