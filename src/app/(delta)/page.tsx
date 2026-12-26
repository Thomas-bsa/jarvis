import { requireOwner } from "@/server/auth";
import { db } from "@/server/db";
import { syncHealthLater } from "@/server/google/health";
import { getProfile } from "@/server/profile";
import { weatherIn } from "@/server/sources/weather";
import { today } from "@/server/today";
import { Console } from "@/ui/console";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export default async function ConsolePage({ searchParams }: PageProps<"/">) {
  await requireOwner();
  const { protocole, message, naissance, partage } = await searchParams;
  const profile = await getProfile();
  syncHealthLater(profile, 20);
  // The weather may take its time: the console does not wait for it.
  const weather = weatherIn(profile.city).catch(() => null);
  const [view, protocol, brief] = await Promise.all([
    today(profile),
    typeof protocole === "string" ? db.get("protocol", protocole) : null,
    typeof message === "string" ? db.get("brief", message) : null,
  ]);
  return (
    <Console
      profile={profile}
      today={view}
      weather={weather}
      start={{
        protocol: protocol && { id: protocol.id, name: protocol.name },
        message: brief && { id: brief.id, title: brief.title, text: brief.text, at: brief.at },
        born: naissance === "1",
        shared: partage === "1",
      }}
    />
  );
}
