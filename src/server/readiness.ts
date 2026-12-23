import "server-only";
import { db } from "./db";

// Can Delta really ring? It says so instead of letting a reminder fail in silence.

export async function clockRunning(): Promise<boolean> {
  const clock = await db.get("state", "horloge");
  return typeof clock?.last === "string" && Date.now() - Date.parse(clock.last) < 45 * 60 * 1000;
}

export async function soundCheck(): Promise<string> {
  const [devices, running] = await Promise.all([db.all("device", { limit: 1 }), clockRunning()]);
  if (devices.length && running) return "";
  const missing = !devices.length && !running ? "les notifications et l'horloge ne sont pas encore activées" : !devices.length ? "aucun appareil n'a encore activé les notifications" : "l'horloge n'est pas activée";
  return ` Mais ${missing} (Réglages, Notifications) : préviens que cela ne sonnera pas tant que ce n'est pas fait.`;
}
