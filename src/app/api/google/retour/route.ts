import { redirect } from "next/navigation";
import { after } from "next/server";
import { isOwner } from "@/server/auth";
import { syncHealthLater } from "@/server/google/health";
import { finishLink } from "@/server/google/link";
import { planNext } from "@/server/horloge";
import { getProfile } from "@/server/profile";

export const maxDuration = 60;

/** Google sends the owner back here, with a code that is good once. */
export async function GET(request: Request) {
  const { searchParams: p } = new URL(request.url);
  const ending = await finishLink({ code: p.get("code"), state: p.get("state"), error: p.get("error") });
  if (ending === "ok") {
    after(() => planNext());
    syncHealthLater(await getProfile(), 1);
  }
  // An application installed on an iPhone opens Google in a window where nobody is signed in.
  const here = await isOwner().catch(() => false);
  redirect(here ? `/reglages?google=${ending}#google` : `/relie?etat=${ending}`);
}
