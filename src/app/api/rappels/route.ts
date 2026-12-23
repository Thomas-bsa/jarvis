import { after } from "next/server";
import { owned } from "@/server/auth";
import { db } from "@/server/db";
import { planNext } from "@/server/horloge";

/** The device rang by itself: the notification is no longer needed. */
export const DELETE = owned(async (request) => {
  const id = new URL(request.url).searchParams.get("id");
  if (id && (await db.remove("reminder", id))) after(() => planNext());
  return Response.json({ ok: true });
});
