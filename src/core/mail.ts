import { entities } from "./text";

// Reading and writing e-mail messages. No network here, only their shape.

export interface MailPart {
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; size?: number };
  parts?: MailPart[];
}

export const header = (part: MailPart | undefined, name: string): string =>
  part?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";

function bytes(base64url: string): Uint8Array<ArrayBuffer> {
  const raw = atob(base64url.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function words(part: MailPart): string {
  if (!part.body?.data) return "";
  const data = bytes(part.body.data);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    const charset = /charset="?([\w-]+)/i.exec(header(part, "content-type"))?.[1] ?? "windows-1252";
    try {
      return new TextDecoder(charset).decode(data);
    } catch {
      return new TextDecoder("windows-1252").decode(data);
    }
  }
}

/** Mails are laid out with tables: cells are only spaces here. */
export const fromHtml = (html: string) =>
  entities(
    html
      .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gi, " ")
      .replace(/\s+/g, " ")
      .replace(/<li\b[^>]*>/gi, "\n- ")
      .replace(/<br\s*\/?>|<\/(?:p|div|tr|table|h\d|ul|ol|blockquote)>/gi, "\n")
      .replace(/<[^>]*>/g, " ")
  )
    .replace(/[\u200b\u200c\u200d\u2060\ufeff\u00ad\u034f]/g, "")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** The text of a message, and the names of what is attached. */
export function readBody(message: MailPart): { text: string; files: string[] } {
  const plain: string[] = [];
  const html: string[] = [];
  const files: string[] = [];
  const walk = (p: MailPart) => {
    if (p.filename) files.push(p.filename);
    else if (p.mimeType === "text/plain") plain.push(words(p));
    else if (p.mimeType === "text/html") html.push(words(p));
    p.parts?.forEach(walk);
  };
  walk(message);
  const text = plain.join("\n").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const rich = html.length ? fromHtml(html.join("\n")) : "";
  // Some senders only write "voir la version en ligne" in plain text.
  return { text: text.length > 60 || text.length >= rich.length * 0.5 ? text : rich, files };
}

const QUOTE = /^(?:>|Le .{6,140}\ba écrit\s*:|On .{6,140}\bwrote:|-{2,} ?(?:Message (?:d'origine|transféré)|Original Message|Forwarded message)|_{10,}\s*$|(?:De|From) ?: .+\n(?:Envoyé|Date|Sent) ?:)/m;

/** What this message says, without the ones it answers. */
export function withoutQuotes(text: string): string {
  const at = QUOTE.exec(text)?.index ?? -1;
  const own = at > 0 ? text.slice(0, at).trim() : "";
  return own || text;
}

export interface Address {
  name: string;
  address: string;
}

const PLAIN = /^[\w.!#$%&'*+/=?^`{|}~-]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i;
export const isAddress = (s: string) => s.length < 255 && PLAIN.test(s);

/** `"Durand, Marie" <marie@exemple.fr>, paul@exemple.fr` */
export function addresses(raw: string): Address[] {
  const out: Address[] = [];
  for (const [, item] of raw.matchAll(/((?:"(?:[^"\\]|\\.)*"|<[^>]*>|[^,;"<])+)/g)) {
    const inside = /<([^>]*)>/.exec(item)?.[1];
    const address = (inside ?? item).trim();
    if (!isAddress(address)) continue;
    const name = inside === undefined ? "" : item.replace(/<[^>]*>/, "").trim().replace(/^"|"$/g, "").replace(/\\(.)/g, "$1").trim();
    out.push({ name: name || address, address });
  }
  return out;
}

// ---------- Writing ----------

const base64 = (s: string) => {
  let raw = "";
  for (const b of new TextEncoder().encode(s)) raw += String.fromCharCode(b);
  return btoa(raw);
};

/** Headers are in plain ASCII: anything else travels in small coded pieces. */
function coded(s: string): string {
  const text = s.replace(/[\r\n]+/g, " ").trim();
  if (/^[\x20-\x7e]*$/.test(text)) return text;
  const pieces: string[] = [];
  let piece = "";
  for (const c of text) {
    if (new TextEncoder().encode(piece + c).length > 42) {
      pieces.push(piece);
      piece = "";
    }
    piece += c;
  }
  return [...pieces, piece].map((p) => `=?UTF-8?B?${base64(p)}?=`).join("\r\n ");
}

export interface Letter {
  to: string[];
  subject: string;
  text: string;
  /** The message it answers: `Message-ID` and `References`. */
  answers?: { id: string; references: string } | null;
}

/** The whole message, as Gmail wants it: RFC 5322, then base64url. */
export function letter({ to, subject, text, answers }: Letter): string {
  const good = to.filter(isAddress);
  if (!good.length || good.length < to.length) throw new Error("Une adresse n'est pas valable.");
  const safe = (s: string) => s.replace(/[^\x21-\x7e ]/g, "").trim();
  const lines = [
    `To: ${good.join(", ")}`,
    `Subject: ${coded(subject)}`,
    ...(answers?.id ? [`In-Reply-To: ${safe(answers.id)}`, `References: ${safe(`${answers.references} ${answers.id}`)}`] : []),
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    (base64(text.replace(/\r\n?|\n/g, "\r\n")).match(/.{1,76}/g) ?? []).join("\r\n"),
  ];
  return btoa(lines.join("\r\n")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
