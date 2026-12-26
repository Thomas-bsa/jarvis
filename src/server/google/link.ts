import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { Ending } from "@/core/linking";
import { db } from "../db";
import { notify } from "../push";

// The owner's Google account. Delta has its own project at Google, created by the owner,
// so nobody else stands between the two. The keys stay in the database; the browser never
// sees them, and the export leaves them out.

export const WINGS = ["agenda", "courrier", "sante"] as const;
export type Wing = (typeof WINGS)[number];

const SCOPES: Record<Wing, string[]> = {
  agenda: ["calendar.events", "calendar.calendarlist.readonly"],
  courrier: ["gmail.readonly", "gmail.compose"],
  sante: ["googlehealth.sleep.readonly", "googlehealth.activity_and_fitness.readonly", "googlehealth.health_metrics_and_measurements.readonly"],
};
const PREFIX = "https://www.googleapis.com/auth/";

export interface GoogleLink {
  /** When the account was linked, or null. */
  since: string | null;
  /** What the owner wants to use. */
  agenda: boolean;
  courrier: boolean;
  sante: boolean;
  /** What Google really allowed: a box can be left unticked. */
  granted: string[];
  /** Calendars shown or left out here, whatever is ticked in Google Agenda. */
  choice: Record<string, boolean>;
  /** Where new events go: a calendar, "delta" for Delta's own agenda, or "" for the main one. */
  target: string;
  /** Changes when what was read before is no longer true. */
  rev: number;
  /** The authorisation is lost: only the owner can give it back. */
  cut: string | null;
  /** While the project is still being tested, Google takes the authorisation back that day. */
  ends: string | null;
}

export function completeLink(raw: Record<string, unknown> | null | undefined): GoogleLink {
  const r = (raw ?? {}) as Partial<GoogleLink>;
  return {
    since: r.since ?? null,
    agenda: r.agenda ?? false,
    courrier: r.courrier ?? false,
    sante: r.sante ?? false,
    granted: r.granted ?? [],
    choice: r.choice ?? {},
    target: r.target ?? "",
    rev: r.rev ?? 0,
    cut: r.cut ?? null,
    ends: r.ends ?? null,
  };
}

export const getLink = async () => completeLink(await db.get("state", "google"));

export async function changeLink(change: Partial<GoogleLink>): Promise<void> {
  if (!(await db.patch("state", "google", change))) await db.put("state", "google", { ...change });
}

/** Linked, wanted, and allowed, at least in part. */
export const has = (l: GoogleLink, wing: Wing) => Boolean(l.since && l[wing] && SCOPES[wing].some((s) => l.granted.includes(s)));
/** Boxes that Google showed and that stayed empty. */
export const missing = (l: GoogleLink, wing: Wing) => (l.since && l[wing] ? SCOPES[wing].filter((s) => !l.granted.includes(s)) : []);

// ---------- Trouble, in plain words ----------

export type Trouble = "coupe" | "case" | "api" | "compte" | "quota" | "reseau" | "refus" | "absent";

export class GoogleError extends Error {
  readonly trouble: Trouble;
  readonly status: number;
  /** A page where the owner can put it right. */
  readonly link: string | null;
  constructor(trouble: Trouble, message: string, status = 0, link: string | null = null) {
    super(message);
    this.name = "GoogleError";
    this.trouble = trouble;
    this.status = status;
    this.link = link;
  }
}

// ---------- Addresses ----------

/** DELTA_GOOGLE_URL is for tests: a stand-in for all of Google's hosts. */
export const host = (name: string) => (process.env.DELTA_GOOGLE_URL ? `${process.env.DELTA_GOOGLE_URL}/${name}` : `https://${name}`);

export const returnAddress = (site: string) => `${site}/api/google/retour`;

// ---------- The project's own keys ----------

interface Client {
  id: string;
  secret: string;
}

export async function getClient(): Promise<Client | null> {
  const c = await db.get("secret", "google");
  return c?.clientId && c.clientSecret ? { id: c.clientId, secret: c.clientSecret } : null;
}

/** Reads what was pasted: the two values, or the whole file that Google offers to download. */
export function readClient(id: string, secret: string): Client | null {
  const file = [id, secret].find((x) => x.trim().startsWith("{"));
  if (file) {
    try {
      const data = JSON.parse(file) as Record<string, { client_id?: string; client_secret?: string }>;
      const found = data.web ?? data.installed ?? Object.values(data)[0];
      return found?.client_id && found.client_secret ? { id: found.client_id, secret: found.client_secret } : null;
    } catch {
      return null;
    }
  }
  const clean = { id: id.replace(/\s+/g, ""), secret: secret.replace(/\s+/g, "") };
  return /^[\w.-]+\.apps\.googleusercontent\.com$/.test(clean.id) && /^[\w-]{10,200}$/.test(clean.secret) ? clean : null;
}

export const saveClient = (c: Client) => db.put("secret", "google", { clientId: c.id, clientSecret: c.secret });

/** Asks with a made-up code: Google first looks at the keys, and refuses them if they are wrong. */
export async function knownToGoogle(c: Client, back: string): Promise<boolean> {
  try {
    await askToken({ grant_type: "authorization_code", code: "essai", redirect_uri: back }, c);
    return true;
  } catch (e) {
    return !(e instanceof TokenError && e.code === "invalid_client");
  }
}

// ---------- Linking ----------

const PATIENCE = 30 * 60 * 1000;

/** Google's page where the owner says yes. */
export async function startLink(wings: Wing[], site: string): Promise<string> {
  const client = await getClient();
  if (!client) throw new GoogleError("absent", "Il manque l'identifiant et le code secret de ton projet Google.");
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const back = returnAddress(site);
  await db.put("cache", `google:${state}`, { until: Date.now() + PATIENCE, value: { verifier, back, wings } });
  const query = new URLSearchParams({
    client_id: client.id,
    redirect_uri: back,
    response_type: "code",
    scope: wings.flatMap((w) => SCOPES[w]).map((s) => PREFIX + s).join(" "),
    access_type: "offline", // Delta also works while nobody is there
    prompt: "select_account consent",
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  });
  return `${host("accounts.google.com")}/o/oauth2/v2/auth?${query}`;
}

/**
 * Google sends the owner back here. The one-time `state` is what proves the request came
 * from Delta: an application installed on a phone may open Google in another window, where
 * nobody is signed in.
 */
export async function finishLink({ code, state, error }: { code: string | null; state: string | null; error: string | null }): Promise<Ending> {
  const id = `google:${state}`;
  const asked = state && /^[\w-]{20,60}$/.test(state) ? await db.get("cache", id) : null;
  if (!asked || asked.until < Date.now() || !(await db.remove("cache", id))) {
    // The same page opened twice: the first time did the work.
    const { since } = await getLink();
    return since && Date.now() - Date.parse(since) < 10 * 60 * 1000 ? "ok" : "expire";
  }
  if (error || !code) return error === "access_denied" ? "refus" : "souci";
  const { verifier, back, wings } = asked.value as { verifier: string; back: string; wings: Wing[] };
  try {
    const t = await askToken({ grant_type: "authorization_code", code, redirect_uri: back, code_verifier: verifier });
    if (!t.refresh_token) throw new Error("no refresh token");
    const granted = (t.scope ?? "").split(" ").map((s) => s.replace(PREFIX, "")).filter(Boolean);
    await db.put("secret", "google-token", { refresh: t.refresh_token, access: t.access_token, until: String(Date.now() + t.expires_in * 1000) });
    await changeLink({
      since: new Date().toISOString(),
      agenda: wings.includes("agenda"),
      courrier: wings.includes("courrier"),
      sante: wings.includes("sante"),
      granted,
      cut: null,
      ends: t.refresh_token_expires_in ? new Date(Date.now() + t.refresh_token_expires_in * 1000).toISOString() : null,
      rev: Date.now(),
    });
    return "ok";
  } catch (e) {
    console.error("google link", e);
    return e instanceof TokenError ? (e.code === "invalid_client" || e.code === "unauthorized_client" ? "cle" : e.code === "invalid_grant" ? "expire" : "souci") : "souci";
  }
}

export async function unlink(): Promise<void> {
  const token = await db.get("secret", "google-token");
  await db.remove("secret", "google-token");
  await changeLink({ since: null, granted: [], cut: null, ends: null, rev: Date.now() });
  if (!token) return;
  // Google forgets Delta too. If it cannot be told, the owner can still do it from their account.
  await fetch(`${host("oauth2.googleapis.com")}/revoke`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token: token.refresh }),
    signal: AbortSignal.timeout(8000),
  }).catch((e) => console.error("google revoke", e));
}

// ---------- Tokens ----------

interface Token {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  refresh_token_expires_in?: number;
  scope?: string;
}

class TokenError extends Error {
  readonly code: string;
  constructor(code: string, detail: string) {
    super(`${code} ${detail}`.trim());
    this.code = code;
  }
}

async function askToken(fields: Record<string, string>, keys?: Client): Promise<Token> {
  const client = keys ?? (await getClient());
  if (!client) throw new TokenError("invalid_client", "no client");
  let res: Response;
  try {
    res = await fetch(`${host("oauth2.googleapis.com")}/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: client.id, client_secret: client.secret, ...fields }),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new GoogleError("reseau", "Google ne répond pas.");
  }
  const data = (await res.json().catch(() => ({}))) as Token & { error?: string; error_description?: string };
  if (res.ok && data.access_token) return data;
  if (res.status >= 500) throw new GoogleError("reseau", "Google ne répond pas.", res.status);
  throw new TokenError(data.error ?? `http ${res.status}`, data.error_description ?? "");
}

const LOST = "Google ne reconnaît plus l'autorisation donnée à Delta.";
let renewing: Promise<string> | null = null;

/** A pass for the next hour, renewed when needed. */
export async function accessToken(fresh = false): Promise<string> {
  const t = await db.get("secret", "google-token");
  if (!t) throw new GoogleError("absent", "Ton compte Google n'est pas relié à Delta.");
  if (!fresh && Number(t.until) > Date.now() + 60000) return t.access;
  renewing ??= renew(t.refresh).finally(() => (renewing = null));
  return renewing;
}

async function renew(refresh: string): Promise<string> {
  if ((await getLink()).cut) throw new GoogleError("coupe", LOST);
  try {
    const t = await askToken({ grant_type: "refresh_token", refresh_token: refresh });
    await db.patch("secret", "google-token", {
      access: t.access_token,
      until: String(Date.now() + t.expires_in * 1000),
      ...(t.refresh_token ? { refresh: t.refresh_token } : {}),
    });
    return t.access_token;
  } catch (e) {
    if (!(e instanceof TokenError)) throw e;
    const keys = e.code === "invalid_client" || e.code === "unauthorized_client";
    if (keys || e.code === "invalid_grant") await lost(refresh, keys ? "L'identifiant ou le code secret de ton projet Google n'est plus valable." : LOST);
    throw new GoogleError("coupe", keys ? "L'identifiant ou le code secret de ton projet Google n'est plus valable." : LOST);
  }
}

/** Says it once, where the owner will see it. */
async function lost(refresh: string, why: string): Promise<void> {
  // The owner may have just linked the account again.
  if ((await db.get("secret", "google-token"))?.refresh !== refresh) return;
  const link = await getLink();
  // The pass that is left is worth nothing: nobody should try it again.
  await db.patch("secret", "google-token", { until: "0" });
  await changeLink({ cut: why });
  if (!(await db.claim("mark", `google:${link.since}`, {}))) return;
  await notify({
    title: "Google est à relier",
    body: "Google a retiré l'autorisation donnée à Delta. Touche pour la rendre, en deux appuis.",
    url: "/reglages#google",
    tag: "google",
  }).catch((e) => console.error("google notify", e));
}
