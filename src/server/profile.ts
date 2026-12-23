import "server-only";
import { cache } from "react";
import { completeProfile } from "@/core/profile";
import type { Profile } from "@/core/types";
import { db } from "./db";

export const getProfile = cache(async (): Promise<Profile> => completeProfile(await db.get("profile", "me")));

export async function saveProfile(change: Partial<Profile>): Promise<Profile> {
  const updated = await db.patch("profile", "me", change);
  if (!updated) await db.put("profile", "me", change);
  return completeProfile(updated ?? change);
}
