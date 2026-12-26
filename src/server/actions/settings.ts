"use server";

import { redirect } from "next/navigation";
import type { Profile } from "@/core/types";
import { MIN_CODE, changeCode, rightCode, signOut, signOutOthers } from "../auth";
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
