import { owned } from "@/server/auth";
import { getProfile } from "@/server/profile";
import { STEPS, check, type Step } from "@/server/selftest";

export const maxDuration = 120;

export const GET = owned(async (request) => {
  const step = new URL(request.url).searchParams.get("etape") as Step;
  if (!STEPS.includes(step)) return Response.json({ etapes: STEPS });
  return Response.json(await check(step, await getProfile()));
});
