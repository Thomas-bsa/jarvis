import "server-only";
import { lookup as resolve, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import { isPublic } from "@/core/address";

// Reads an address given by someone, or found in a page. The server must never be made to
// visit its own neighbourhood: each connection checks where the name really leads, at the
// very moment it is opened, and so does each step of a redirection.

const LARGEST = 4_000_000;
const AGENT = "Mozilla/5.0 (compatible; DeltaAssistant/1.0; personal assistant)";

export class Unreadable extends Error {}

export interface Fetched {
  url: string;
  type: string;
  body: Buffer;
}

/** Tests bring their own web, on this very machine. */
const testing = () => process.env.DELTA_WEB_URL ?? "";

const safeLookup: LookupFunction = (host, options, done) => {
  resolve(host, { ...options, all: true }, (e, found) => {
    const all = (found ?? []) as LookupAddress[];
    const good = all.filter((a) => isPublic(a.address));
    if (e || !good.length || good.length < all.length) {
      return done(e ?? Object.assign(new Error("private"), { code: "EPRIVATE" }), "", 4);
    }
    const { all: many } = options as { all?: boolean };
    if (many) return (done as unknown as (e: null, a: LookupAddress[]) => void)(null, good);
    done(null, good[0].address, good[0].family);
  });
};

/** "exemple.fr/page" as someone says it → a real address, or null. */
export function webAddress(raw: string): URL | null {
  const text = raw.trim().replace(/^["'«<\s]+|["'»>\s]+$/g, "");
  if (!text || /\s/.test(text)) return null;
  const full = /^[a-z][\w+.-]*:/i.test(text) && !/^[\w.-]+:\d/.test(text) ? text : `https://${text}`;
  if (!URL.canParse(full)) return null;
  const url = new URL(full);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || !url.hostname.includes(".")) return null;
  return url;
}

function open(url: URL, accept: string, deadline: number): Promise<http.IncomingMessage> {
  const name = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(name) && !isPublic(name)) return Promise.reject(new Unreadable("Cette adresse n'est pas sur le web public."));
  if (url.port && !["80", "443", "8080", "8443"].includes(url.port)) return Promise.reject(new Unreadable("Cette adresse n'est pas sur le web public."));
  return new Promise((ok, no) => {
    const request = (url.protocol === "https:" ? https : http).request(
      url,
      {
        lookup: safeLookup,
        headers: { "User-Agent": AGENT, Accept: accept, "Accept-Language": "fr,en;q=0.6", "Accept-Encoding": "gzip, br" },
        timeout: Math.max(1000, deadline - Date.now()),
      },
      ok
    );
    request.on("timeout", () => request.destroy(new Error("timeout")));
    request.on("error", (e: Error & { code?: string }) =>
      no(new Unreadable(e.code === "EPRIVATE" ? "Cette adresse n'est pas sur le web public." : `${url.hostname} ne répond pas.`))
    );
    request.end();
  });
}

function collect(res: http.IncomingMessage, deadline: number): Promise<Buffer> {
  return new Promise((ok, no) => {
    const parts: Buffer[] = [];
    let size = 0;
    const timer = setTimeout(() => res.destroy(new Error("timeout")), Math.max(500, deadline - Date.now()));
    const finish = () => {
      clearTimeout(timer);
      ok(Buffer.concat(parts));
    };
    res.on("data", (c: Buffer) => {
      size += c.length;
      parts.push(c);
      // Enough is enough: the beginning of a page is what matters.
      if (size > LARGEST) {
        res.destroy();
        finish();
      }
    });
    res.on("end", finish);
    res.on("error", () => {
      clearTimeout(timer);
      no(new Unreadable("La page n'est pas arrivée jusqu'au bout."));
    });
  });
}

const unpack = (body: Buffer, how: string): Buffer => {
  try {
    if (/br/.test(how)) return brotliDecompressSync(body, { maxOutputLength: LARGEST * 4 });
    if (/gzip/.test(how)) return gunzipSync(body, { maxOutputLength: LARGEST * 4 });
    if (/deflate/.test(how)) return inflateSync(body, { maxOutputLength: LARGEST * 4 });
  } catch {
    throw new Unreadable("La page est illisible.");
  }
  return body;
};

export async function visit(address: string, { accept = "text/html,application/xhtml+xml,application/pdf,text/plain;q=0.9,*/*;q=0.5", timeout = 12000 } = {}): Promise<Fetched> {
  const first = webAddress(address);
  if (!first) throw new Unreadable("Cette adresse n'est pas valable.");
  if (testing()) return visitTest(first, timeout);
  const deadline = Date.now() + timeout;
  let url = first;
  for (let step = 0; step < 6; step++) {
    const res = await open(url, accept, deadline);
    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400 && res.headers.location) {
      res.resume();
      const next = URL.canParse(res.headers.location, url) ? new URL(res.headers.location, url) : null;
      if (!next || !/^https?:$/.test(next.protocol)) break;
      url = next;
      continue;
    }
    if (status >= 400) {
      res.resume();
      throw new Unreadable(status === 404 ? "Cette page n'existe pas." : status === 401 || status === 403 || status === 429 ? `${url.hostname} refuse d'être lu par un robot.` : `${url.hostname} a répondu ${status}.`);
    }
    const body = unpack(await collect(res, deadline), String(res.headers["content-encoding"] ?? ""));
    return { url: url.href, type: String(res.headers["content-type"] ?? "").toLowerCase(), body };
  }
  throw new Unreadable("Cette page renvoie sans cesse ailleurs.");
}

async function visitTest(url: URL, timeout: number): Promise<Fetched> {
  const res = await fetch(`${testing()}/${url.host}${url.pathname}${url.search}`, { signal: AbortSignal.timeout(timeout) }).catch(() => null);
  if (!res) throw new Unreadable(`${url.hostname} ne répond pas.`);
  if (!res.ok) throw new Unreadable(res.status === 404 ? "Cette page n'existe pas." : `${url.hostname} a répondu ${res.status}.`);
  return { url: url.href, type: res.headers.get("content-type") ?? "", body: Buffer.from(await res.arrayBuffer()) };
}

/** Bytes to words, in the alphabet the page announces. */
export function decodeBody({ type, body }: Fetched): string {
  const head = body.subarray(0, 2048).toString("latin1");
  const name = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(name).decode(body);
  } catch {
    return body.toString("utf8");
  }
}
