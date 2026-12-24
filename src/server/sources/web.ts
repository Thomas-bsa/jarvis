import "server-only";
import { entities } from "@/core/text";

// Public pages and open data. No name, address or key ever leaves with these requests.
const AGENT = "DeltaAssistant/1.0 (personal assistant)";

export async function read(url: string, accept: string, timeout = 7000): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Accept: accept, "User-Agent": AGENT, "Accept-Language": "fr" },
      cache: "no-store",
      signal: AbortSignal.timeout(timeout),
    });
  } catch {
    throw new Error(`${new URL(url).hostname} ne répond pas.`);
  }
  if (!res.ok) throw new Error(`${new URL(url).hostname} a répondu ${res.status}.`);
  return res;
}

export const readJson = async <T>(url: string, timeout?: number) => (await read(url, "application/json", timeout)).json() as Promise<T>;

export const decode = (s: string) =>
  entities(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"))
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
