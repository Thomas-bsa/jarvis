import "server-only";
import { addresses, header, letter, readBody, type Address, type MailPart } from "@/core/mail";
import { entities, likeness } from "@/core/text";
import { toLocal } from "@/core/time";
import type { MailLine } from "@/core/types";
import { cached } from "../db";
import { google } from "./api";
import type { GoogleLink } from "./link";

// The owner's Gmail: reading, searching, and sending what they have approved.

interface Message {
  id: string;
  threadId: string;
  snippet?: string;
  labelIds?: string[];
  internalDate?: string;
  payload?: MailPart;
}

const line = (m: Message, tz: string): MailLine => {
  const [from] = addresses(header(m.payload, "From"));
  return {
    id: m.id,
    from: from?.name ?? (header(m.payload, "From") || "Inconnu"),
    address: from?.address ?? "",
    subject: header(m.payload, "Subject"),
    at: toLocal(new Date(Number(m.internalDate ?? 0)), tz),
    preview: entities(m.snippet ?? "").replace(/[\u200b\u200c\u034f\u00ad\ufeff]/g, "").replace(/\s+/g, " ").trim(),
    unread: Boolean(m.labelIds?.includes("UNREAD")),
  };
};

const headersOf = (id: string, wanted: string[]) => google<Message>("courrier", `users/me/messages/${encodeURIComponent(id)}`, { query: { format: "metadata", metadataHeaders: wanted } });

async function search(q: string, max: number, wanted: string[]): Promise<Message[]> {
  const { messages = [] } = await google<{ messages?: { id: string }[] }>("courrier", "users/me/messages", { query: { q, maxResults: max } });
  return Promise.all(messages.slice(0, max).map((m) => headersOf(m.id, wanted)));
}

/** `q` is what one would type in Gmail's own search box. */
export const findMails = async (q: string, max: number, tz: string): Promise<MailLine[]> => (await search(q, max, ["From", "Subject"])).map((m) => line(m, tz));

export interface OpenMail {
  mail: MailLine;
  text: string;
  files: string[];
  thread: string;
  /** Who gets the answer. */
  answerTo: Address | null;
  messageId: string;
  references: string;
}

export async function openMail(id: string, tz: string): Promise<OpenMail> {
  const m = await google<Message>("courrier", `users/me/messages/${encodeURIComponent(id)}`, { query: { format: "full" }, timeout: 12000 });
  const { text, files } = readBody(m.payload ?? {});
  const [answerTo] = [...addresses(header(m.payload, "Reply-To")), ...addresses(header(m.payload, "From"))];
  return { mail: line(m, tz), text, files, thread: m.threadId, answerTo: answerTo ?? null, messageId: header(m.payload, "Message-ID"), references: header(m.payload, "References") };
}

/** The account's own address. */
export const ownAddress = (link: GoogleLink) =>
  cached(`courrier-adresse:${link.since}`, 7 * 24 * 3600, async () => (await google<{ emailAddress: string }>("courrier", "users/me/profile")).emailAddress);

const ROBOT = /no-?reply|ne-?pas-?repondre|notification|newsletter|mailer-daemon|donotreply/i;

/** People of that name who really wrote, or were written to. The most frequent first. */
export async function findPeople(name: string, link: GoogleLink): Promise<Address[]> {
  const q = name.replace(/[^\p{L}\p{N}@._ -]+/gu, " ").trim();
  if (!q) return [];
  const [own, found] = await Promise.all([ownAddress(link).catch(() => ""), search(`{from:(${q}) to:(${q})}`, 15, ["From", "To", "Cc"])]);
  const seen = new Map<string, Address & { times: number }>();
  for (const m of found) {
    for (const a of ["From", "To", "Cc"].flatMap((h) => addresses(header(m.payload, h)))) {
      const key = a.address.toLowerCase();
      if (key === own.toLowerCase() || ROBOT.test(key)) continue;
      if (likeness(name, `${a.name} ${a.address.split("@")[0].replace(/[._-]+/g, " ")}`) < 0.5) continue;
      const known = seen.get(key);
      if (known) {
        known.times++;
        if (known.name === known.address) known.name = a.name;
      } else seen.set(key, { ...a, times: 1 });
    }
  }
  return [...seen.values()].sort((a, b) => b.times - a.times).map(({ name: n, address }) => ({ name: n, address }));
}

export interface Outgoing {
  to: string[];
  subject: string;
  text: string;
  /** The message being answered. */
  answers?: { id: string; references: string; thread: string } | null;
}

const packed = (o: Outgoing) => ({ raw: letter(o), ...(o.answers ? { threadId: o.answers.thread } : {}) });

export async function sendMail(o: Outgoing): Promise<void> {
  await google("courrier", "users/me/messages/send", { method: "POST", body: packed(o), timeout: 20000 });
}
/** Kept in Gmail's drafts, for later. */
export async function keepMail(o: Outgoing): Promise<void> {
  await google("courrier", "users/me/drafts", { method: "POST", body: { message: packed(o) }, timeout: 20000 });
}
