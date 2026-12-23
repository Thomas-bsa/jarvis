import { redirect } from "next/navigation";
import { requireOwner } from "@/server/auth";
import { databaseMissing } from "@/server/db";
import { getProfile } from "@/server/profile";
import { Shell } from "@/ui/shell";

export const dynamic = "force-dynamic";

export default async function DeltaLayout({ children }: { children: React.ReactNode }) {
  if (databaseMissing()) redirect("/entrer");
  await requireOwner();
  const profile = await getProfile();
  if (!profile.born) redirect("/naissance");
  return <Shell profile={profile}>{children}</Shell>;
}
