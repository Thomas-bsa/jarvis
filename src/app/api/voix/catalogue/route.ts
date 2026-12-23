import { VOICES } from "@/core/voices";
import { owned } from "@/server/auth";
import { frenchVoices } from "@/server/speech";

export const maxDuration = 60;

export const GET = owned(async () => Response.json({ studio: VOICES, francaises: await frenchVoices() }));
