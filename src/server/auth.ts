import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "./db";

// One owner, one access code. The code is kept as a scrypt hash, and each device
// holds a random key of which only the fingerprint is stored.

const COOKIE = "delta_session";
const YEAR = 365 * 24 * 3600;
const MAX_TRIES = 8;
const WINDOW = 15 * 60 * 1000;

export const MIN_CODE = 6;

function hash(code: string, salt: string): Promise<Buffer> {
  return new Promise((ok, no) => scrypt(code.normalize("NFC"), salt, 64, (e, key) => (e ? no(e) : ok(key))));
}
const fingerprint = (token: string) => createHash("sha256").update(token).digest("hex");

export async function hasOwner(): Promise<boolean> {
  return Boolean(await db.get("secret", "access"));
}

async function openSession(): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const h = await headers();
  const label = deviceName(h.get("user-agent") ?? "");
  await db.put("session", fingerprint(token), { label, seen: new Date().toISOString() });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: h.get("x-forwarded-proto") === "https",
    sameSite: "lax",
    path: "/",
    maxAge: YEAR,
  });
}

/** First launch: whoever chooses the code becomes the owner, and only once. */
export async function createOwner(code: string): Promise<boolean> {
  const salt = randomBytes(16).toString("hex");
  const key = (await hash(code, salt)).toString("hex");
  if (!(await db.claim("secret", "access", { salt, key }))) return false;
  await openSession();
  return true;
}

export type Entry = "ok" | "faux" | "bloque";

export async function enter(code: string): Promise<Entry> {
  const [stored, tries] = await Promise.all([db.get("secret", "access"), db.all("attempt", { newest: true, limit: MAX_TRIES })]);
  if (!stored) return "faux";
  const recent = tries.filter((t) => Date.now() - Date.parse(t.created) < WINDOW);
  if (recent.length >= MAX_TRIES) return "bloque";
  if (!(await matches(code, stored))) {
    await db.add("attempt", {});
    return "faux";
  }
  await db.removeBefore("attempt", new Date());
  await openSession();
  return "ok";
}

// ---------- Another device ----------

const PASSAGE = 5 * 60 * 1000;

/** A way in for one more device: a link shown as a picture, good once, for five minutes. */
export async function openPassage(): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.put("state", "passage", { print: fingerprint(token), until: Date.now() + PASSAGE });
  return token;
}

export async function takePassage(token: string): Promise<boolean> {
  const passage = await db.get("state", "passage");
  if (!passage || passage.print !== fingerprint(token) || Number(passage.until) < Date.now()) return false;
  // Two devices may aim at the same picture: only the first one gets in.
  if ((await db.remove("state", "passage")) !== 1) return false;
  await openSession();
  return true;
}

async function matches(code: string, stored: Record<string, string>) {
  return timingSafeEqual(await hash(code, stored.salt), Buffer.from(stored.key, "hex"));
}

export async function rightCode(code: string): Promise<boolean> {
  const stored = await db.get("secret", "access");
  return Boolean(stored && (await matches(code, stored)));
}

/** Changing the code signs every other device out. */
export async function changeCode(current: string, next: string): Promise<boolean> {
  if (!(await rightCode(current))) return false;
  const salt = randomBytes(16).toString("hex");
  await db.put("secret", "access", { salt, key: (await hash(next, salt)).toString("hex") });
  await db.remove("state", "passage");
  await signOutOthers();
  return true;
}

async function currentId(): Promise<string | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? fingerprint(token) : null;
}

export async function signOut(): Promise<void> {
  const id = await currentId();
  if (id) await db.remove("session", id);
  (await cookies()).delete(COOKIE);
}

export async function signOutOthers(): Promise<void> {
  const id = await currentId();
  const others = (await db.all("session")).filter((s) => s.id !== id).map((s) => s.id);
  await db.remove("session", ...others);
}

/** Is this request from the owner? Asked once per request, however many parts need it. */
export const isOwner = cache(async (): Promise<boolean> => {
  const id = await currentId();
  if (!id) return false;
  const session = await db.get("session", id);
  if (!session) return false;
  if (Date.now() - Date.parse(session.seen) > 24 * 3600 * 1000) {
    await db.patch("session", id, { seen: new Date().toISOString() });
  }
  return true;
});

export async function requireOwner(): Promise<void> {
  if (!(await isOwner())) redirect("/entrer");
}

/** Cookies already stay home (SameSite). This also stops a page served from a neighbouring address. */
function foreign(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return !URL.canParse(origin) || new URL(origin).host !== host;
}

/** Wraps an API route so that it only answers the owner, and always in JSON. */
export function owned<A extends unknown[]>(handler: (request: Request, ...rest: A) => Promise<Response>) {
  return async (request: Request, ...rest: A): Promise<Response> => {
    try {
      if (foreign(request)) return Response.json({ error: "Demande refusée : elle vient d'un autre site." }, { status: 403 });
      if (!(await isOwner())) return Response.json({ error: "Session expirée. Ouvre de nouveau Delta." }, { status: 401 });
      return await handler(request, ...rest);
    } catch (e) {
      console.error(new URL(request.url).pathname, e);
      return Response.json({ error: e instanceof Error ? e.message : "Erreur inattendue." }, { status: 500 });
    }
  };
}

function deviceName(agent: string): string {
  const system = /iPhone/.test(agent) ? "iPhone"
    : /iPad/.test(agent) ? "iPad"
    : /Android/.test(agent) ? "Android"
    : /Mac OS X/.test(agent) ? "Mac"
    : /Windows/.test(agent) ? "Windows"
    : /Linux/.test(agent) ? "Linux"
    : "Appareil";
  const browser = /Edg\//.test(agent) ? "Edge"
    : /OPR\//.test(agent) ? "Opera"
    : /Firefox\/|FxiOS/.test(agent) ? "Firefox"
    : /Chrome\/|CriOS/.test(agent) ? "Chrome"
    : /Safari\//.test(agent) ? "Safari"
    : "";
  return browser ? `${system}, ${browser}` : system;
}

export async function devicesOpen(): Promise<{ label: string; seen: string; current: boolean }[]> {
  const id = await currentId();
  return (await db.all("session"))
    .map((s) => ({ label: s.label, seen: s.seen, current: s.id === id }))
    .sort((a, b) => Number(b.current) - Number(a.current) || b.seen.localeCompare(a.seen));
}
