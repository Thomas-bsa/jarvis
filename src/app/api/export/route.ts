import { owned } from "@/server/auth";
import { db } from "@/server/db";

/** Everything Delta knows, in one file. Keys and access codes stay where they are. */
export const GET = owned(async () => {
  const data = await db.several("profile", "event", "reminder", "calendar", "item", "note", "fact", "talk", "protocol", "brief", "connection", "health");
  // A connection's header usually holds a secret: it does not leave.
  const safe = { ...data, connection: data.connection.map((c) => ({ ...c, header: "" })) };
  return new Response(JSON.stringify(safe, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="delta-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
});
