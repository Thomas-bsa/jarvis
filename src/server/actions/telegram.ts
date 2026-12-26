"use server";

import { headers } from "next/headers";
import { siteUrl } from "../horloge";
import { TelegramError, changeTelegram, freshCode, plug, unplug } from "../telegram/link";
import { Invalid, act, type Outcome } from "./common";

const plainly = (e: unknown): never => {
  throw e instanceof TelegramError ? new Invalid(e.message) : e;
};

/** The key that BotFather gave, tried at once. */
export async function plugRobot(token: string): Promise<Outcome> {
  return act(async () => {
    const h = await headers();
    const site = siteUrl({ host: h.get("x-forwarded-host") ?? h.get("host") ?? "", proto: h.get("x-forwarded-proto") ?? "http" });
    const bot = await plug(String(token ?? "").slice(0, 200), site).catch(plainly);
    return { say: `@${bot} est relié à Delta.` };
  });
}

export async function newPairing(): Promise<Outcome> {
  return act(freshCode);
}

export async function unplugRobot(): Promise<Outcome> {
  return act(unplug);
}

export async function setTelegram(change: { voice?: boolean; alerts?: boolean }): Promise<Outcome> {
  return act(async () => {
    await changeTelegram({ ...(typeof change.voice === "boolean" ? { voice: change.voice } : {}), ...(typeof change.alerts === "boolean" ? { alerts: change.alerts } : {}) });
  });
}
