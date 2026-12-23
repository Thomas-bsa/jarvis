import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireOwner } from "@/server/auth";
import { databaseMissing } from "@/server/db";
import { geminiKey } from "@/server/gemini";
import { getProfile } from "@/server/profile";
import { Birth } from "@/ui/birth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Naissance" };

export default async function Naissance() {
  if (databaseMissing()) redirect("/entrer");
  await requireOwner();
  const profile = await getProfile();
  if (profile.born) redirect("/");
  return <Birth profile={profile} canSpeak={Boolean(geminiKey())} />;
}
