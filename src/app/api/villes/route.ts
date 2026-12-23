import { owned } from "@/server/auth";
import { searchCity } from "@/server/sources/weather";

export const GET = owned(async (request) => {
  const name = new URL(request.url).searchParams.get("nom")?.trim().slice(0, 80) ?? "";
  return Response.json({ villes: name.length < 2 ? [] : await searchCity(name, 6) });
});
