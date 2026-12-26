import "server-only";
import { speakable } from "@/core/text";
import { dayOf, now } from "@/core/time";
import { scrub } from "@/core/secrets";
import { tell } from "@/core/telegram";
import { isPdf, readWords } from "@/core/files";
import type { Line, Paper, Profile } from "@/core/types";
import { db, newId } from "../db";
import { GeminiError, transcribe } from "../gemini";
import { letGo } from "../held";
import { planNext } from "../horloge";
import { later } from "../later";
import { addPaper, readScan } from "../papers";
import { getProfile } from "../profile";
import { converse, type Reply } from "../relay";
import { speak, toMp3 } from "../speech";
import { saveTalk, worthKeeping } from "../talks";
import { runTool } from "../tools";
import { TelegramError, changeTelegram, fetchFile, getTelegram, telegram, write, type TelegramLink } from "./link";

// What reaches Delta through Telegram: a sentence, a voice note, a photo, a document, or a
// finger on a button.

interface File {
  file_id: string;
  file_size?: number;
  mime_type?: string;
  file_name?: string;
}
interface Message {
  message_id: number;
  chat: { id: number; type: string };
  from?: { id: number; is_bot?: boolean; first_name?: string };
  text?: string;
  caption?: string;
  voice?: File;
  audio?: File;
  video_note?: File;
  photo?: (File & { width: number })[];
  document?: File;
  location?: { latitude: number; longitude: number };
}
export interface Update {
  update_id: number;
  message?: Message;
  callback_query?: { id: string; from: { id: number }; data?: string; message?: { message_id: number; chat: { id: number; type: string } } };
}

const HELP = `Écris-moi ou envoie-moi un message vocal, comme dans l'application : agenda, rappels, listes, notes, mails, recherches, questions.

- Une photo : je la regarde et je réponds à sa légende.
- Un document (PDF, Word, Excel, PowerPoint, texte) : je le lis et je le range avec tes documents.
- /point : ta journée en quelques phrases.
- /nouveau : changer de sujet.
- /silence ou /alertes : les rappels ici, ou pas.`;

/** Telegram sends the same message again when it is not sure it was received: it is handled once. */
export async function receive(u: Update): Promise<void> {
  if (!Number.isInteger(u.update_id) || !(await db.claim("mark", `telegram:${u.update_id}`, {}))) return;
  const link = await getTelegram();
  const tap = u.callback_query;
  if (tap) {
    if (link.chat && tap.message?.chat.id === link.chat && tap.from.id === link.chat) await answerTap(link.chat, tap.id, tap.data ?? "", tap.message.message_id);
    return;
  }
  const m = u.message;
  // A robot can be found and written to by anyone: strangers get no answer.
  if (!m || m.chat.type !== "private" || m.from?.is_bot) return;
  if (link.chat !== m.chat.id) return meet(m, link);
  await answer(m, link);
}

/** The link shown in the settings holds a code that only the owner has seen. */
async function meet(m: Message, link: TelegramLink): Promise<void> {
  const code = /^\/start\s+([\w-]{20,64})$/.exec(m.text ?? "")?.[1];
  if (code && link.code && code === link.code && link.codeUntil > Date.now()) {
    await changeTelegram({ chat: m.chat.id, who: (m.from?.first_name ?? "").slice(0, 60), since: new Date().toISOString(), code: "", codeUntil: 0 });
    const profile = await getProfile();
    await write(m.chat.id, `C'est bien ${profile.tone === "tu" ? "toi" : "vous"}, ${profile.callMe || profile.name || "je vois"}. Je suis là aussi, désormais.\n\n${HELP}`);
    return;
  }
  // Only as long as nobody is linked: the owner may have pressed "start" too early.
  if (!link.chat) await write(m.chat.id, "Je ne parle qu'à une personne. Pour me relier : dans Delta, Réglages, Telegram, ouvre le lien affiché.").catch(() => {});
}

// ---------- The conversation ----------

const PAUSE = 3 * 3600 * 1000;

interface Thread {
  id: string;
  start: string;
  lines: Line[];
}

/** The last few hours belong together; after that, it is another conversation. */
async function thread(): Promise<Thread> {
  const kept = await db.get("cache", "telegram-fil");
  if (kept && kept.until > Date.now()) return kept.value as Thread;
  return { id: newId(), start: new Date().toISOString(), lines: [] };
}

async function keep(t: Thread, profile: Profile): Promise<void> {
  const lines = t.lines.slice(-60).map((l) => ({ ...l, text: scrub(l.text) }));
  await db.put("cache", "telegram-fil", { until: Date.now() + PAUSE, value: { ...t, lines } });
  if (worthKeeping(profile)) await saveTalk({ id: t.id, debut: t.start, lignes: t.lines }).catch((e) => console.error("telegram talk", e));
}

const LOOK = "Regarde cette photo : dis ce que c'est, et ce qu'il faut en retenir.";

interface Given {
  text: string;
  image: string | null;
  spoken: boolean;
}

/** What was sent, in words that Delta can answer. */
async function understand(m: Message): Promise<Given> {
  const caption = (m.caption ?? "").trim();
  const recording = m.voice ?? m.audio ?? m.video_note;
  if (recording) {
    const heard = await transcribe((await fetchFile(recording.file_id)).toString("base64"), recording.mime_type ?? (m.video_note ? "video/mp4" : "audio/ogg"));
    if (!heard) throw new TelegramError("Je n'ai rien entendu dans ce message. Peux-tu le redire ?");
    return { text: `${heard}${caption ? `\n${caption}` : ""}`, image: null, spoken: true };
  }
  if (m.photo?.length) {
    // The sizes go up: past a thousand points, the rest is only weight.
    const photo = m.photo.find((p) => p.width >= 1000) ?? m.photo[m.photo.length - 1];
    return { text: caption || LOOK, image: (await fetchFile(photo.file_id)).toString("base64"), spoken: false };
  }
  if (m.document) return readDocument(m.document, caption);
  if (m.location) return { text: `(Je suis ici : latitude ${m.location.latitude.toFixed(4)}, longitude ${m.location.longitude.toFixed(4)}.) ${caption}`.trim(), image: null, spoken: false };
  return { text: (m.text ?? "").trim().slice(0, 8000), image: null, spoken: false };
}

async function readDocument(file: File, caption: string): Promise<Given> {
  const name = (file.file_name ?? "Document").slice(0, 120);
  const data = await fetchFile(file.file_id);
  if ((file.mime_type ?? "").startsWith("image/")) return { text: caption || LOOK, image: data.toString("base64"), spoken: false };
  let words: Pick<Paper, "kind" | "pages" | "text">;
  if (isPdf(data)) {
    const text = await readScan({ pdf: data.toString("base64") });
    words = { kind: "pdf", pages: Math.max(1, text.match(/^\[page \d+\]/gm)?.length ?? 1), text };
  } else {
    words = await readWords(name, file.mime_type ?? "", new Uint8Array(data)).catch((e: Error) => {
      throw new TelegramError(e.message);
    });
  }
  if (!words.text.trim()) throw new TelegramError(`Je n'ai trouvé aucun texte dans « ${name} ».`);
  const paper = await addPaper({ name, ...words });
  return { text: `(Je te confie un document, maintenant rangé avec les autres : « ${name} ». ${paper.summary}) ${caption || "Dis-moi en une phrase ce que c'est."}`, image: null, spoken: false };
}

async function answer(m: Message, link: TelegramLink): Promise<void> {
  const chat = m.chat.id;
  const command = /^\/(\w+)/.exec(m.text ?? "")?.[1]?.toLowerCase();
  if (command === "start" || command === "aide" || command === "help") return write(chat, HELP);
  if (command === "silence" || command === "stop" || command === "alertes") {
    const on = command === "alertes";
    await changeTelegram({ alerts: on });
    return write(chat, on ? "Tes rappels arriveront ici aussi." : "Plus de rappels ici. Réponds /alertes pour les retrouver.");
  }
  if (command === "nouveau") {
    await db.remove("cache", "telegram-fil");
    return write(chat, "Je t'écoute.");
  }

  const typing = () => void telegram("sendChatAction", { chat_id: chat, action: "typing" }).catch(() => {});
  typing();
  const pulse = setInterval(typing, 4500);
  try {
    const profile = await getProfile();
    const [given, talk] = await Promise.all([command === "point" ? { text: "Fais-moi le point sur ma journée.", image: null, spoken: false } : understand(m), thread()]);
    if (!given.text) return await write(chat, "Je ne sais pas encore lire ce genre de message.");
    talk.lines.push({ who: "moi", text: given.text });
    const reply = await converse({ profile, lines: talk.lines, image: given.image, place: "telegram", talk: talk.id, timeout: 60000 });
    if (reply.text) talk.lines.push({ who: "delta", text: reply.text });
    await say(chat, reply, given.spoken && link.voice, profile);
    await keep(talk, profile);
    if (reply.changed) later(() => planNext());
  } catch (e) {
    const known = e instanceof TelegramError || e instanceof GeminiError;
    if (!known) console.error("telegram", e);
    await write(chat, known ? (e as Error).message : "Quelque chose m'a échappé. Peux-tu recommencer ?").catch(() => {});
  } finally {
    clearInterval(pulse);
  }
}

/** The words, aloud when they answer a voice, then what was put on the board. */
async function say(chat: number, reply: Reply, aloud: boolean, profile: Profile): Promise<void> {
  const text = reply.text || (reply.panels.length ? "" : "C'est fait.");
  if (text && !(aloud && (await sayAloud(chat, text, profile)))) await write(chat, text);
  const today = dayOf(now(profile.city.tz));
  for (const p of reply.panels.slice(0, 6)) {
    const told = tell(p, today);
    if (told) await write(chat, told.text, { buttons: told.buttons, quiet: true });
  }
}

async function sayAloud(chat: number, text: string, profile: Profile): Promise<boolean> {
  try {
    const words = speakable(text);
    if (!words || words.length > 1500) return false;
    const voice = toMp3(await speak(words, profile.voice));
    const form = new FormData();
    form.set("chat_id", String(chat));
    form.set("duration", String(voice.seconds));
    // Under the sound, the words: for a place where one cannot listen.
    if (text.length <= 1000) form.set("caption", text);
    form.set("voice", new Blob([new Uint8Array(voice.data)], { type: "audio/mpeg" }), "delta.mp3");
    await telegram("sendVoice", form, 30000);
    if (text.length > 1000) await write(chat, text, { quiet: true });
    return true;
  } catch (e) {
    console.error("telegram voice", (e as Error).message);
    return false;
  }
}

/** "Envoyer", "Non": the finger of the owner is worth a yes. */
async function answerTap(chat: number, tap: string, data: string, message: number): Promise<void> {
  const [, yes, id] = /^(oui|non):([\w-]{1,60})$/.exec(data) ?? [];
  const held = id ? await letGo(id) : null;
  let say = "Cette demande a expiré.";
  if (held && yes === "non") say = "C'est abandonné.";
  else if (held) {
    const result = await runTool(held.tool, held.args, { profile: await getProfile(), image: null, place: "telegram", sure: true });
    say = result.message;
    if (result.changed) later(() => planNext());
  }
  await Promise.all([
    telegram("answerCallbackQuery", { callback_query_id: tap }).catch(() => {}),
    // The buttons have been used: they go away.
    telegram("editMessageReplyMarkup", { chat_id: chat, message_id: message, reply_markup: { inline_keyboard: [] } }).catch(() => {}),
  ]);
  await write(chat, say);
  if (!held) return;
  const [talk, profile] = await Promise.all([thread(), getProfile()]);
  if (talk.lines.length) await keep({ ...talk, lines: [...talk.lines, { who: "moi", text: yes === "oui" ? "Oui, vas-y." : "Non, laisse tomber." }, { who: "delta", text: say }] }, profile);
}
