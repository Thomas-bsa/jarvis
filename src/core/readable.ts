import { entities } from "./text";

// The words of a web page, without its menus, banners and scripts.

export interface Readable {
  title: string;
  /** Headings as "## …", list items as "- …", one paragraph per line. */
  text: string;
  /** "2026-12-24", when the page says so. */
  date: string;
}

const RAW = new Set(["script", "style", "noscript", "template", "textarea", "title", "svg", "iframe", "object", "canvas", "video", "audio"]);
const DROP = new Set(["nav", "footer", "aside", "form", "button", "select", "dialog", "menu"]);
const VOID = new Set(["br", "hr", "img", "input", "meta", "link", "source", "wbr", "col", "area", "base", "embed", "track", "param"]);
const BLOCK = new Set("p div section article main header h1 h2 h3 h4 h5 h6 ul ol li table thead tbody tr td th blockquote pre figure figcaption dl dt dd br hr address details summary body".split(" "));
/** Names that sites give to what nobody came to read. */
const NOISE = /(?:^|[\s_-])(?:cookies?|consent|gdpr|rgpd|newsletter|partage|share|sharing|social|related|breadcrumbs?|sidebar|promo|advert\w*|ads?|pub|popup|modal|navbar|menu|skip|paywall|comments?)(?:$|[\s_-])/i;

interface Block {
  kind: string;
  text: string;
  /** Characters that belong to links: a line made of links is a menu. */
  linked: number;
  main: boolean;
}

const attribute = (attrs: string, name: string) => {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(attrs);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : "";
};

function meta(html: string, ...names: string[]): string {
  for (const name of names) {
    for (const [, attrs] of html.matchAll(/<meta\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi)) {
      if ([attribute(attrs, "property"), attribute(attrs, "name"), attribute(attrs, "itemprop")].some((x) => x.toLowerCase() === name)) {
        const content = clean(attribute(attrs, "content"));
        if (content) return content;
      }
    }
  }
  return "";
}

const clean = (s: string) => entities(s).replace(/[\s\u00a0\u200b]+/g, " ").trim();

function blocksOf(html: string, strict: boolean): Block[] {
  const blocks: Block[] = [];
  const lower = html.toLowerCase();
  /** Elements being left out, innermost last. */
  const skipped: string[] = [];
  let kind = "p";
  let text = "";
  let linked = 0;
  let link = 0;
  let main = 0;
  let row = false;
  const flush = (next: string) => {
    const said = clean(text);
    if (said) blocks.push({ kind, text: said, linked, main: main > 0 });
    text = "";
    linked = 0;
    kind = next;
  };

  const tags = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|([^<]+)|</gi;
  for (let m = tags.exec(html); m; m = tags.exec(html)) {
    const [, slash, rawName, attrs = "", words] = m;
    if (words !== undefined) {
      if (skipped.length) continue;
      text += words;
      if (link) linked += clean(words).length;
      continue;
    }
    if (!rawName) continue;
    const name = rawName.toLowerCase();
    const closing = slash === "/";
    if (skipped.length) {
      if (VOID.has(name) || attrs.endsWith("/")) continue;
      if (!closing) skipped.push(name);
      else {
        const at = skipped.lastIndexOf(name);
        if (at >= 0) skipped.length = at;
      }
      continue;
    }
    if (!closing && RAW.has(name)) {
      if (attrs.endsWith("/")) continue;
      const end = lower.indexOf(`</${name}`, tags.lastIndex);
      if (end < 0) break;
      tags.lastIndex = end;
      continue;
    }
    if (!closing && !VOID.has(name) && name !== "body" && name !== "html" && name !== "article" && name !== "main") {
      const label = `${attribute(attrs, "class")} ${attribute(attrs, "id")}`;
      const role = attribute(attrs, "role");
      const hidden = /(?:^|\s)hidden(?:\s|=|$)/i.test(attrs) || attribute(attrs, "aria-hidden") === "true" || /display\s*:\s*none/i.test(attribute(attrs, "style"));
      if (DROP.has(name) || hidden || /^(?:navigation|banner|contentinfo|complementary|search|dialog)$/.test(role) || (strict && BLOCK.has(name) && NOISE.test(label))) {
        flush("p");
        skipped.push(name);
        continue;
      }
    }
    if (name === "a") {
      link = Math.max(0, link + (closing ? -1 : 1));
      continue;
    }
    if (name === "article" || name === "main") {
      flush("p");
      main = Math.max(0, main + (closing ? -1 : 1));
      continue;
    }
    if (name === "tr") {
      flush("p");
      row = !closing;
      continue;
    }
    if ((name === "td" || name === "th") && row) {
      if (closing) text += " | ";
      continue;
    }
    if (!BLOCK.has(name)) {
      text += /^(?:span|b|i|em|strong|sup|sub|u|s|small|code|abbr|time|mark|font|q|cite)$/.test(name) ? "" : " ";
      continue;
    }
    if (row && name !== "br") continue;
    flush(closing || !/^(?:h[1-6]|li|dt)$/.test(name) ? "p" : name);
  }
  flush("p");
  return blocks;
}

const size = (blocks: Block[]) => blocks.reduce((n, b) => n + b.text.length - b.linked, 0);

/** What a machine is told about the article, when there is something. */
function described(html: string): { body: string; title: string; date: string } {
  const out = { body: "", title: "", date: "" };
  for (const [, json] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const seen = (x: unknown): void => {
        if (Array.isArray(x)) return x.forEach(seen);
        if (!x || typeof x !== "object") return;
        const o = x as Record<string, unknown>;
        if (typeof o.articleBody === "string" && o.articleBody.length > out.body.length) out.body = clean(o.articleBody);
        if (typeof o.headline === "string") out.title ||= clean(o.headline);
        if (typeof o.datePublished === "string") out.date ||= o.datePublished.slice(0, 10);
        if (o["@graph"]) seen(o["@graph"]);
      };
      seen(JSON.parse(json));
    } catch {}
  }
  return out;
}

export function readable(html: string, max = 60000): Readable {
  const machine = described(html);
  let blocks = blocksOf(html, true);
  if (size(blocks) < 400) {
    const all = blocksOf(html, false);
    if (size(all) > size(blocks) * 1.5) blocks = all;
  }
  const inside = blocks.filter((b) => b.main);
  if (size(inside) > 500 || size(inside) > size(blocks) * 0.4) blocks = inside;

  const seen = new Set<string>();
  const lines: string[] = [];
  let listed = false;
  for (const b of blocks) {
    const words = b.text.replace(/(?:\s*\|\s*)+$/, "");
    // A menu, or the same teaser twice.
    if (!words || (b.linked > b.text.length * 0.65 && b.text.length < 160 && !/^h\d$/.test(b.kind)) || (words.length > 30 && seen.has(words))) continue;
    seen.add(words);
    const item = b.kind === "li" || b.kind === "dt";
    const line = /^h[1-6]$/.test(b.kind) ? `## ${words}` : item ? `- ${words}` : words;
    lines.push(lines.length && !(item && listed) ? `\n${line}` : line);
    listed = item;
  }
  let text = lines.join("\n").trim();
  if (machine.body.length > text.length * 1.2) text = machine.body;
  const named = clean(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "");
  const summary = meta(html, "og:description", "description");
  if (text.length < 200 && summary && !text.includes(summary)) text = `${summary}\n\n${text}`.trim();
  return {
    title: (meta(html, "og:title") || machine.title || named).slice(0, 200),
    text: text.length > max ? `${text.slice(0, max)}\n(…)` : text,
    date: /^\d{4}-\d{2}-\d{2}/.exec(meta(html, "article:published_time", "date", "datepublished") || machine.date)?.[0] ?? "",
  };
}
