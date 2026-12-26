import "server-only";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { bare, inPieces, type Button } from "@/core/telegram";
import { db } from "../db";

// Delta's own robot on Telegram, created by the owner. It only answers one person: the one
// who opened the link shown in the settings.

export interface TelegramLink {
  /** The owner's private conversation with the robot. */
  chat: number | null;
  who: string;
  since: string | null;
  /** Shown once, to recognise the owner. */
  code: string;
  codeUntil: number;
  /** Answers aloud when spoken to. */
  voice: boolean;
  /** Reminders and messages also arrive there. */
  alerts: boolean;
}

export const completeTelegram = (raw: Record<string, unknown> | null | undefined): TelegramLink => ({
  chat: null, who: "", since: null, code: "", codeUntil: 0, voice: true, alerts: true, ...(raw as Partial<TelegramLink> | null),
});
export const getTelegram = async () => completeTelegram(await db.get("state", "telegram"));
export async function changeTelegram(change: Partial<TelegramLink>): Promise<void> {
  if (!(await db.patch("state", "telegram", change))) await db.put("state", "telegram", { ...change });
}

/** token, hook (what Telegram must say to be let in), bot (its name), site. */
const keys = () => db.get("secret", "telegram");

export class TelegramError extends Error {
  readonly status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.name = "TelegramError";
    this.status = status;
  }
}

/** DELTA_TELEGRAM_URL is for tests. */
const base = () => process.env.DELTA_TELEGRAM_URL ?? "https://api.telegram.org";

async function ask<T>(token: string, method: string, body: object | FormData = {}, timeout = 15000): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${base()}/bot${token}/${method}`, {
      method: "POST",
      ...(body instanceof FormData ? { body } : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      cache: "no-store",
      signal: AbortSignal.timeout(timeout),
    });
  } catch {
    // The address holds the token: the error that names it must go no further.
    throw new TelegramError("Telegram ne répond pas.");
  }
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
  if (!data.ok) throw new TelegramError(data.description ?? `Telegram refuse (${res.status}).`, res.status);
  return data.result as T;
}

export async function telegram<T>(method: string, body?: object | FormData, timeout?: number): Promise<T> {
  const k = await keys();
  if (!k) throw new TelegramError("Aucun robot Telegram n'est relié.");
  return ask<T>(k.token, method, body, timeout);
}

export async function rightHook(given: string): Promise<boolean> {
  const wanted = (await keys())?.hook;
  return Boolean(wanted) && given.length === wanted!.length && timingSafeEqual(Buffer.from(given), Buffer.from(wanted!));
}

// ---------- Linking ----------

const COMMANDS = [
  { command: "point", description: "Ma journée en quelques phrases" },
  { command: "nouveau", description: "Changer de sujet" },
  { command: "silence", description: "Ne plus recevoir les rappels ici" },
  { command: "alertes", description: "Recevoir de nouveau les rappels ici" },
  { command: "aide", description: "Ce que je sais faire ici" },
];

/** Tries the key of the robot, and tells Telegram where Delta lives. Returns the robot's name. */
export async function plug(token: string, site: string): Promise<string> {
  const clean = token.trim();
  if (!/^\d{5,16}:[\w-]{30,60}$/.test(clean)) throw new TelegramError("Cette clé n'a pas la bonne forme : des chiffres, deux points, puis une longue suite de lettres.");
  if (!process.env.DELTA_TELEGRAM_URL && !site.startsWith("https://")) throw new TelegramError("Telegram ne peut écrire qu'à une adresse https : fais-le depuis la version en ligne de Delta.");
  const me = await ask<{ username: string }>(clean, "getMe").catch((e: TelegramError) => {
    throw e.status === 401 || e.status === 404 ? new TelegramError("Telegram ne reconnaît pas cette clé. Recopie-la en entier depuis BotFather.", e.status) : e;
  });
  const hook = randomBytes(32).toString("base64url");
  // Saved first: Telegram may write the very second it knows the address.
  const before = await keys();
  await db.put("secret", "telegram", { token: clean, hook, bot: me.username, site });
  try {
    // One message at a time, in the order they were written.
    await ask(clean, "setWebhook", { url: `${site}/api/telegram`, secret_token: hook, max_connections: 1, drop_pending_updates: true, allowed_updates: ["message", "callback_query"] });
  } catch (e) {
    if (before) await db.put("secret", "telegram", { token: before.token, hook: before.hook, bot: before.bot, site: before.site });
    else await db.remove("secret", "telegram");
    throw e;
  }
  await ask(clean, "setMyCommands", { commands: COMMANDS }).catch(() => {});
  if (before?.bot !== me.username) await changeTelegram({ chat: null, who: "", since: null });
  await freshCode();
  return me.username;
}

/** The link that says who the owner is. Good for a quarter of an hour, once. */
export async function freshCode(): Promise<void> {
  await changeTelegram({ code: randomBytes(18).toString("base64url"), codeUntil: Date.now() + 15 * 60 * 1000 });
}

export async function unplug(): Promise<void> {
  await telegram("deleteWebhook", { drop_pending_updates: true }).catch(() => {});
  await db.remove("secret", "telegram");
  await db.remove("cache", "telegram-fil");
  await changeTelegram({ chat: null, who: "", since: null, code: "", codeUntil: 0 });
}

export interface TelegramState {
  bot: string | null;
  who: string | null;
  /** Page that opens the robot and recognises the owner. */
  pair: string | null;
  voice: boolean;
  alerts: boolean;
}

export async function telegramState(): Promise<TelegramState> {
  const [k, t] = await Promise.all([keys(), getTelegram()]);
  return {
    bot: k?.bot ?? null,
    who: t.chat ? t.who || "toi" : null,
    pair: k && !t.chat && t.code && t.codeUntil > Date.now() ? `https://t.me/${k.bot}?start=${t.code}` : null,
    voice: t.voice,
    alerts: t.alerts,
  };
}

/** What Telegram thinks of the link, for the self-test. */
export async function telegramHealth(): Promise<{ bot: string; paired: boolean; trouble: string | null } | null> {
  const k = await keys();
  if (!k) return null;
  const [info, t] = await Promise.all([ask<{ url: string; last_error_date?: number; last_error_message?: string }>(k.token, "getWebhookInfo"), getTelegram()]);
  const recent = info.last_error_date && Date.now() / 1000 - info.last_error_date < 3600;
  return {
    bot: k.bot,
    paired: Boolean(t.chat),
    trouble: info.url !== `${k.site}/api/telegram` ? "le robot écrit à une autre adresse : débranche-le puis relie-le de nouveau" : recent ? `Telegram n'a pas pu joindre Delta : ${info.last_error_message ?? "raison inconnue"}` : null,
  };
}

// ---------- Writing ----------

const keyboard = (buttons: Button[]) => (buttons.length ? { reply_markup: { inline_keyboard: buttons.map((b) => [b]) } } : {});

/** Laid out when Telegram allows it, in plain words otherwise. */
export async function write(chat: number, markdown: string, { buttons = [], quiet = false }: { buttons?: Button[]; quiet?: boolean } = {}): Promise<void> {
  const text = markdown.trim();
  if (!text) return;
  const laidOut = /[*_`~#|]|\]\(|^\s*[-\d]/m.test(text);
  if (laidOut && text.length < 30000) {
    const done = await telegram("sendRichMessage", { chat_id: chat, rich_message: { markdown: text }, disable_notification: quiet, ...keyboard(buttons) }).then(
      () => true,
      (e: TelegramError) => {
        if (e.status === 403) throw e;
        return false;
      }
    );
    if (done) return;
  }
  const pieces = inPieces(bare(text));
  for (const [i, piece] of pieces.entries()) {
    await telegram("sendMessage", { chat_id: chat, text: piece, link_preview_options: { is_disabled: true }, disable_notification: quiet, ...(i === pieces.length - 1 ? keyboard(buttons) : {}) });
  }
}

/** A reminder or a message, wherever the owner is. Returns whether it arrived. */
export async function alertOwner({ title, body, url }: { title: string; body: string; url: string }): Promise<boolean> {
  const [k, t] = await Promise.all([keys(), getTelegram()]);
  if (!k || !t.chat || !t.alerts) return false;
  try {
    await write(t.chat, `**${title}**\n\n${body}`, { buttons: k.site.startsWith("https://") ? [{ text: "Ouvrir Delta", url: `${k.site}${url}` }] : [] });
    return true;
  } catch (e) {
    // The owner has blocked or erased the robot.
    if (e instanceof TelegramError && e.status === 403) await changeTelegram({ chat: null, who: "", since: null });
    console.error("telegram alert", (e as Error).message);
    return false;
  }
}

/** A file sent to the robot. Telegram lends at most 20 MB. */
export async function fetchFile(id: string): Promise<Buffer> {
  const k = await keys();
  const { file_path } = await telegram<{ file_path?: string }>("getFile", { file_id: id });
  if (!k || !file_path) throw new TelegramError("Ce fichier est trop lourd pour Telegram (20 Mo au plus).");
  const res = await fetch(`${base()}/file/bot${k.token}/${file_path}`, { cache: "no-store", signal: AbortSignal.timeout(30000) }).catch(() => null);
  if (!res?.ok) throw new TelegramError("Le fichier n'est pas arrivé.");
  return Buffer.from(await res.arrayBuffer());
}
