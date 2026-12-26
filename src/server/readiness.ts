import "server-only";
import { db } from "./db";
import { getTelegram } from "./telegram/link";

// Can Delta really ring? It says so instead of letting a reminder fail in silence.

export async function clockRunning(): Promise<boolean> {
  const clock = await db.get("state", "horloge");
  return typeof clock?.last === "string" && Date.now() - Date.parse(clock.last) < 45 * 60 * 1000;
}

/** A device, or Telegram: somewhere to be reached. */
export async function reachable(): Promise<boolean> {
  const [devices, telegram] = await Promise.all([db.all("device", { limit: 1 }), getTelegram()]);
  return devices.length > 0 || Boolean(telegram.chat && telegram.alerts);
}

export async function soundCheck(): Promise<string> {
  const [reached, running] = await Promise.all([reachable(), clockRunning()]);
  if (reached && running) return "";
  const missing = !reached && !running ? "les notifications et l'horloge ne sont pas encore activées" : !reached ? "aucun appareil n'a encore activé les notifications" : "l'horloge n'est pas activée";
  return ` Mais ${missing} (Réglages, Notifications) : préviens que cela ne sonnera pas tant que ce n'est pas fait.`;
}
