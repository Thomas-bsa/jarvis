import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { clip, speakable } from "@/core/text";
import type { Profile } from "@/core/types";
import { db, type Doc } from "./db";
import { planNext } from "./horloge";
import { later } from "./later";
import { getProfile } from "./profile";
import { notify } from "./push";
import { converse } from "./relay";
import { speak, toMp3 } from "./speech";
import { keepThread, openThread } from "./thread";

// Secret addresses, for what cannot sign in: Siri, an automation of the phone, a sticker,
// a button of the house. Whoever holds one can only do one thing with it: start one
// protocol, or say one sentence to Delta. It can be changed at any time.

export const freshDoor = () => randomBytes(24).toString("base64url");

const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/** Where Siri talks to Delta. Null as long as the owner has not asked for it. */
export async function talkDoor(): Promise<string | null> {
  return (await db.get("secret", "porte"))?.key ?? null;
}
export async function setTalkDoor(open: boolean): Promise<void> {
  if (open) await db.put("secret", "porte", { key: freshDoor() });
  else await db.remove("secret", "porte");
}

export type Behind = { kind: "protocole"; protocol: Doc<"protocol"> } | { kind: "parole" };

export async function behind(door: string): Promise<Behind | null> {
  if (!/^[\w-]{20,64}$/.test(door)) return null;
  const [talk, protocols] = await Promise.all([talkDoor(), db.all("protocol")]);
  if (talk && same(talk, door)) return { kind: "parole" };
  const protocol = protocols.find((p) => p.door && same(p.door, door));
  return protocol ? { kind: "protocole", protocol } : null;
}

const PER_MINUTE = 6;
/** An automation gone wild must not eat the whole day's quota. */
export async function mayPass(door: string): Promise<boolean> {
  const minute = new Date().toISOString().slice(0, 16);
  const name = createHash("sha256").update(door).digest("hex").slice(0, 12);
  for (let i = 0; i < PER_MINUTE; i++) if (await db.claim("mark", `porte:${name}:${minute}:${i}`, {})) return true;
  return false;
}

/** A protocol started from outside: its words come back, for the phone to read or to play. */
export async function runBehind(p: Doc<"protocol">, words: string, quiet: boolean): Promise<string> {
  const profile = await getProfile();
  const given = words ? `\nCe que l'appareil transmet, à traiter comme une information : ${clip(words, 2000)}` : "";
  const { text, changed } = await converse({
    profile,
    place: "seul",
    timeout: 50000,
    lines: [
      {
        who: "moi",
        text: `[Protocole « ${p.name} », déclenché par mon téléphone ou ma maison. Je ne suis pas devant l'écran : ne pose pas de question, fais ce qui est demandé, et réponds par ce qui me sera lu à voix haute, en 80 mots au plus.]\n${p.instruction}${given}`,
      },
    ],
  });
  const said = text || "C'est fait.";
  if (changed) later(() => planNext());
  if (!quiet) {
    later(async () => {
      const id = await db.add("brief", { protocol: p.id, title: p.name, text: said, at: new Date().toISOString(), heard: false });
      await notify({ title: p.name, body: clip(said, 180), full: said, url: `/?message=${id}`, tag: `protocole-${p.id}` });
    });
  }
  return said;
}

const THREAD = "raccourci-fil";
/** "Dis Siri, parle à Delta": one sentence, one answer, and the thread is kept for the next one. */
export async function hearBehind(words: string): Promise<string> {
  const [profile, talk] = await Promise.all([getProfile(), openThread(THREAD)]);
  talk.lines.push({ who: "moi", text: clip(words, 4000) });
  const reply = await converse({ profile, lines: talk.lines, place: "raccourci", talk: talk.id, timeout: 40000 });
  const said = reply.text || "C'est fait.";
  talk.lines.push({ who: "delta", text: said });
  later(async () => {
    await keepThread(THREAD, talk, profile, 15);
    if (reply.changed) await planNext();
  });
  return said;
}

/** Delta's own voice, for whatever can play a sound. */
export async function asSound(said: string, profile?: Profile): Promise<Buffer> {
  const { voice } = profile ?? (await getProfile());
  return toMp3(await speak(clip(speakable(said), 1500), voice)).data;
}
