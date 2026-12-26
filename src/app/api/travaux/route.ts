import { clip, plural } from "@/core/text";
import { owned } from "@/server/auth";
import { db } from "@/server/db";

/** How the long searches are getting on. */
export const GET = owned(async (request) => {
  const ids = (new URL(request.url).searchParams.get("ids") ?? "").split(",").filter((x) => /^[\w-]{1,40}$/.test(x)).slice(0, 5);
  const quests = ids.length ? await db.all("quest", { ids }) : [];
  const travaux = await Promise.all(
    quests.map(async (q) => {
      const done = q.found.length;
      const base = {
        id: q.id,
        etat: q.state,
        titre: clip(q.question, 80),
        etape: q.state === "ecrit" ? "J'écris le rapport" : q.plan.length ? `${plural(done, "question étudiée", "questions étudiées")} sur ${q.plan.length}` : "Je prépare mes questions",
      };
      if (q.state === "rate") return { ...base, resume: q.summary };
      if (q.state !== "fini") return base;
      return { ...base, resume: q.summary, note: q.note, rapport: q.note ? ((await db.get("note", q.note))?.body ?? "") : "" };
    })
  );
  return Response.json({ travaux });
});
