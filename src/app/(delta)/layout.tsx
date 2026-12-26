import { redirect } from "next/navigation";
import { requireOwner } from "@/server/auth";
import { databaseMissing, db } from "@/server/db";
import { getLink, has } from "@/server/google/link";
import { getProfile } from "@/server/profile";
import { Shell } from "@/ui/shell";

export const dynamic = "force-dynamic";

export default async function DeltaLayout({ children }: { children: React.ReactNode }) {
  if (databaseMissing()) redirect("/entrer");
  await requireOwner();
  const profile = await getProfile();
  if (!profile.born) redirect("/naissance");
  const [link, protocols] = await Promise.all([getLink(), db.all("protocol", { omit: ["instruction"] })]);
  // Said or written, these start a protocol: the device must know them.
  const phrases = protocols.flatMap((p) => (p.phrase ? [{ phrase: p.phrase, protocol: p.name }] : []));
  return (
    // Health is in the bar as soon as Google Health is linked.
    <Shell profile={profile} health={has(link, "sante")} phrases={phrases} protocols={protocols.map((p) => p.name)}>
      {children}
    </Shell>
  );
}
