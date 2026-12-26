import { receive, type Update } from "@/server/telegram/answer";
import { rightHook } from "@/server/telegram/link";

export const maxDuration = 300;

/** Where Telegram brings what is written to Delta's robot. */
export async function POST(request: Request) {
  if (!(await rightHook(request.headers.get("x-telegram-bot-api-secret-token") ?? ""))) return Response.json({ error: "Porte fermée." }, { status: 401 });
  const update = (await request.json().catch(() => null)) as Update | null;
  // Always received: Telegram would bring the same message again and again.
  if (update) await receive(update).catch((e) => console.error("telegram", (e as Error).message));
  return Response.json({ ok: true });
}
