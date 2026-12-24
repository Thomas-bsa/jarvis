import { after } from "next/server";
import { owned } from "@/server/auth";
import { getProfile } from "@/server/profile";
import { digestPending, saveTalk, sumUp, worthKeeping, type Heard } from "@/server/talks";

export const maxDuration = 60;

/** Saves the conversation as it goes; at the end, Delta sums it up in the background. */
export const POST = owned(async (request) => {
  const heard = (await request.json()) as Heard;
  if (!worthKeeping(await getProfile())) return Response.json({ ok: true });
  const id = await saveTalk(heard);
  if (id && heard.fin) {
    after(async () => {
      await sumUp(id)
        .then(() => digestPending(1))
        .catch((e) => console.error("digest", e));
    });
  }
  return Response.json({ ok: true });
});
