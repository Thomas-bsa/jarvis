import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { clock, dayOf, duration, hourOf, longDay, minutesBetween, now, toLocal } from "@/core/time";
import { requireOwner } from "@/server/auth";
import { db } from "@/server/db";
import { getProfile } from "@/server/profile";
import { Icon } from "@/ui/icons";
import { Page } from "@/ui/page";
import { TalkActions } from "@/ui/talk-actions";
import { Transcript } from "@/ui/talk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Conversation" };

export default async function Conversation({ params }: PageProps<"/memoire/[id]">) {
  await requireOwner();
  const { id } = await params;
  const [talk, profile] = await Promise.all([db.get("talk", id), getProfile()]);
  if (!talk) notFound();
  const tz = profile.city.tz;
  const start = toLocal(new Date(talk.start), tz);
  const length = Math.max(1, minutesBetween(start, toLocal(new Date(talk.end), tz)));
  return (
    <>
      <Link href="/memoire?vue=conversations" className="mx-auto -mb-4 flex min-h-10 max-w-5xl items-center gap-1 px-4 pt-[calc(1rem+env(safe-area-inset-top))] text-sm text-brume hover:text-encre lg:px-9 lg:pt-6">
        <Icon name="gauche" className="size-4" /> Conversations
      </Link>
      <Page title={talk.title} note={`${longDay(dayOf(start), dayOf(now(tz)))}, ${clock(hourOf(start))}, ${duration(length)}`}>
        {talk.summary && <p className="mt-5 max-w-prose border-l-2 border-trait-fort pl-4 text-brume">{talk.summary}</p>}
        <div className="mt-6 max-w-prose">
          <Transcript lines={talk.lines} />
        </div>
        <TalkActions id={talk.id} title={talk.title} summary={talk.summary} />
      </Page>
    </>
  );
}
