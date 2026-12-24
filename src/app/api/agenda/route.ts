import { owned } from "@/server/auth";
import { openEvent } from "@/server/google/calendar";
import { getProfile } from "@/server/profile";

/** One event of Google Agenda, with its notes, its guests and its series. */
export const GET = owned(async (request) => {
  const { searchParams } = new URL(request.url);
  const { tz } = (await getProfile()).city;
  return Response.json(await openEvent(searchParams.get("agenda") ?? "", searchParams.get("evenement") ?? "", tz));
});
