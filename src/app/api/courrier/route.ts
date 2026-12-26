import { clip } from "@/core/text";
import { owned } from "@/server/auth";
import { GoogleError } from "@/server/google/link";
import { openMail } from "@/server/google/mail";
import { getProfile } from "@/server/profile";

/** A message touched in a list, to be read on the screen. */
export const GET = owned(async (request) => {
  const id = (new URL(request.url).searchParams.get("id") ?? "").replace(/[^\w-]/g, "");
  if (!id) return Response.json({ error: "Quel message ?" }, { status: 400 });
  try {
    const m = await openMail(id, (await getProfile()).city.tz);
    return Response.json({ panel: { kind: "mail", title: clip(m.mail.subject || "Sans objet", 80), mail: m.mail, body: m.text.slice(0, 20000), files: m.files } });
  } catch (e) {
    if (e instanceof GoogleError) return Response.json({ error: e.message }, { status: 502 });
    throw e;
  }
});
