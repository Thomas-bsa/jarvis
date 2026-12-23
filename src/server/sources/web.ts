import "server-only";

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

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", laquo: "«", raquo: "»", hellip: "…", rsquo: "’", eacute: "é", egrave: "è", agrave: "à" };

export const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, dec, hex, name) =>
      dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : (ENTITIES[name] ?? all)
    )
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
