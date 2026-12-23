import { after } from "next/server";
import { nothingDue, rightKey, tick } from "@/server/horloge";

export const maxDuration = 120;

// The knock on the door, every minute, from Supabase or from a clock service.
// The key travels in a header, or in the address (?cle=…) for simple services.
async function knock(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? url.searchParams.get("cle") ?? "";
  try {
    if (!(await rightKey(given))) return Response.json({ error: "Clé refusée." }, { status: 401 });
    if (url.searchParams.get("attendre")) return Response.json(await tick());
    if (await nothingDue()) return Response.json({ rien: true });
  } catch (e) {
    console.error("horloge", e);
    return Response.json({ error: "Delta n'a pas pu lire sa base." }, { status: 503 });
  }
  // Answer straight away: protocols take longer than clock services are willing to wait.
  after(() => tick().catch((e) => console.error("horloge", e)));
  return Response.json({ ok: true });
}

export const GET = knock;
export const POST = knock;
