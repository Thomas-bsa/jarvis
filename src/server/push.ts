import "server-only";
import { createHash } from "node:crypto";
import webpush from "web-push";
import { db, type Kinds } from "./db";
import { alertOwner } from "./telegram/link";

// Notifications, on every device that asked for them, and on Telegram when it is linked.

type Subscription = Kinds["device"]["subscription"];

async function keys(): Promise<{ publicKey: string; privateKey: string }> {
  const stored = await db.get("secret", "push");
  if (stored) return { publicKey: stored.publicKey, privateKey: stored.privateKey };
  const fresh = webpush.generateVAPIDKeys();
  if (await db.claim("secret", "push", { ...fresh })) return fresh;
  return keys();
}

export const publicKey = async () => (await keys()).publicKey;

const deviceId = (endpoint: string) => createHash("sha256").update(endpoint).digest("base64url").slice(0, 24);

export async function addDevice(subscription: Subscription, label: string): Promise<void> {
  await db.put("device", deviceId(subscription.endpoint), { subscription, label });
}
/** Is this very subscription ours? A phone may keep one from an earlier application. */
export const knownDevice = async (endpoint: string) => Boolean(await db.get("device", deviceId(endpoint)));
export async function removeDevice(endpoint: string): Promise<void> {
  await db.remove("device", deviceId(endpoint));
}

export interface Notice {
  title: string;
  body: string;
  /** Page to open. */
  url: string;
  /** A later notice with the same tag replaces this one. */
  tag: string;
  /** Everything there is to say, where there is room for it. */
  full?: string;
}

/** Returns how many devices were reached. */
export async function notify({ full, ...notice }: Notice): Promise<number> {
  const elsewhere = alertOwner({ ...notice, body: full ?? notice.body }).catch(() => false);
  const [devices, vapid] = await Promise.all([db.all("device"), keys()]);
  const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "localhost";
  const sent = await Promise.all(
    devices.map(async (d) => {
      try {
        await webpush.sendNotification(d.subscription, JSON.stringify(notice), {
          vapidDetails: { subject: `https://${site}`, publicKey: vapid.publicKey, privateKey: vapid.privateKey },
          TTL: 6 * 3600,
          urgency: "high",
          timeout: 10000,
        });
        return true;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        // The app was removed from that device.
        if (status === 404 || status === 410) await db.remove("device", d.id);
        else console.error("push", status, (e as Error).message);
        return false;
      }
    })
  );
  return sent.filter(Boolean).length + Number(await elsewhere);
}
