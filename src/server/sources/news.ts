import "server-only";
import type { NewsItem } from "@/core/types";
import { cached } from "../db";
import { decode, read } from "./web";

const TOP = "https://news.google.com/rss?hl=fr&gl=FR&ceid=FR:fr";
const FALLBACK = "https://www.francetvinfo.fr/titres.rss";
const about = (subject: string) => `https://news.google.com/rss/search?q=${encodeURIComponent(`${subject} when:7d`)}&hl=fr&gl=FR&ceid=FR:fr`;

const tag = (xml: string, name: string) => decode(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(xml)?.[1] ?? "");

export function parseFeed(xml: string, max = 7): NewsItem[] {
  return (xml.match(/<item[\s>][\s\S]*?<\/item>/g) ?? [])
    .map((item) => {
      const source = tag(item, "source");
      const title = tag(item, "title");
      const at = new Date(tag(item, "pubDate"));
      return {
        // Google adds " - Le Monde" at the end of its titles.
        title: source && title.endsWith(` - ${source}`) ? title.slice(0, -source.length - 3) : title,
        source,
        url: tag(item, "link"),
        at: Number.isNaN(at.getTime()) ? "" : at.toISOString(),
      };
    })
    .filter((x) => x.title && /^https?:\/\//.test(x.url))
    .slice(0, max);
}

export async function news(subject: string): Promise<NewsItem[]> {
  return cached(`actu:${subject.toLowerCase().slice(0, 80)}`, 10 * 60, async () => {
    const xml = "application/rss+xml, application/xml, text/xml";
    try {
      return parseFeed(await (await read(subject ? about(subject) : TOP, xml)).text());
    } catch (e) {
      if (subject) throw e;
      return parseFeed(await (await read(FALLBACK, xml)).text()).map((x) => ({ ...x, source: x.source || "franceinfo" }));
    }
  });
}
