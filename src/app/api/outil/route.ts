import { after } from "next/server";
import type { DeviceState } from "@/core/types";
import { owned } from "@/server/auth";
import { planNext } from "@/server/horloge";
import { getProfile } from "@/server/profile";
import { runTool } from "@/server/tools";

// Long enough for a real reflection, and for the searches that go on after the answer.
export const maxDuration = 300;

const words = (v: unknown) => (typeof v === "string" ? v.slice(-600) : null);

/** Delta uses one of its tools during a live conversation. */
export const POST = owned(async (request) => {
  const { nom, args, image, conversation, dit, avant, tour, appareil } = (await request.json()) as {
    nom?: string;
    args?: Record<string, unknown>;
    image?: string | null;
    conversation?: string;
    /** The owner's last words, and Delta's just before: an agreement is read there. */
    dit?: string | null;
    avant?: string | null;
    tour?: string | null;
    appareil?: DeviceState;
  };
  const result = await runTool(String(nom ?? ""), args ?? {}, {
    profile: await getProfile(), image: image || null, talk: conversation ?? null, said: words(dit), asked: words(avant), turn: words(tour), device: appareil ?? null, place: "voix",
  });
  if (result.changed) after(() => planNext());
  return Response.json(result);
});
