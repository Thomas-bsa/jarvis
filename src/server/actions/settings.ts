"use server";

import { redirect } from "next/navigation";
import { RELEASES } from "@/core/news";
import type { Profile } from "@/core/types";
import { MIN_CODE, changeCode, openPassage, rightCode, signOut, signOutOthers } from "../auth";
import { cleanProfile } from "../clean";
import { db } from "../db";
import { unlink } from "../google/link";
import { removeClock } from "../horloge";
import { getProfile, saveProfile } from "../profile";
import { unplug } from "../telegram/link";
import { act, need, type Outcome } from "./common";

export async function changeProfile(change: Partial<Profile>): Promise<Outcome> {
  return act(async () => void (await saveProfile(cleanProfile(change, await getProfile()))), { plan: Boolean(change.city || change.warnBefore !== undefined) });
}

export async function newCode(current: string, next: string): Promise<Outcome> {
  return act(async () => {
    if (String(next).length < MIN_CODE) need(false, `Il faut au moins ${MIN_CODE} caractères.`);
    need(await changeCode(String(current), String(next)), "Le code actuel n'est pas le bon.");
    return { say: "Code changé. Tes autres appareils devront l'entrer de nouveau." };
  });
}

export async function newsRead(): Promise<Outcome> {
  return act(() => db.put("state", "nouveautes", { seen: RELEASES[0].id }));
}

/** The code is asked again: an unlocked phone left on a table must not be enough to bring in another one. */
export async function inviteDevice(code: string): Promise<Outcome & { token?: string }> {
  let token = "";
  const o = await act(async () => {
    need(await rightCode(String(code)), "Ce n'est pas le bon code.");
    token = await openPassage();
  });
  return o.ok ? { ...o, token } : o;
}

export async function closeOtherDevices(): Promise<Outcome> {
  return act(async () => void (await signOutOthers()));
}

/** Everything goes, including the access code: Delta is ready to be born again. */
export async function eraseEverything(code: string): Promise<Outcome> {
  const result = await act(async () => {
    need(await rightCode(String(code)), "Ce n'est pas le bon code.");
    await removeClock().catch(() => {});
    await unlink().catch(() => {});
    await unplug().catch(() => {});
    await db.erase();
    await signOut();
  });
  if (result.ok) redirect("/entrer");
  return result;
}
