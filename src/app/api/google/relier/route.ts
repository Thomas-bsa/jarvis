import { redirect } from "next/navigation";
import { requireOwner } from "@/server/auth";
import { WINGS, startLink } from "@/server/google/link";
import { siteUrl } from "@/server/horloge";

/** Opens Google's page. A plain link leads here: a form could not leave the site. */
export async function GET(request: Request) {
  await requireOwner();
  const asked = new URL(request.url).searchParams.get("quoi")?.split(",") ?? [];
  const wings = WINGS.filter((w) => asked.includes(w));
  const site = siteUrl({ host: request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "", proto: request.headers.get("x-forwarded-proto") ?? "http" });
  const page = await startLink(wings.length ? wings : [...WINGS], site).catch((e: unknown) => {
    console.error("google start", e);
    return "/reglages?google=cle#google";
  });
  redirect(page);
}
