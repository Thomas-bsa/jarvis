"use client";

// What this device allows: being installed as an application, and ringing.

export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export const isInstalled = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

// ---------- Installation ----------

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let offer: InstallPrompt | null = null;
const watchers = new Set<() => void>();
const announce = () => watchers.forEach((w) => w());

// The browser makes its offer once, soon after the page opens: catch it from the start.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    offer = e as InstallPrompt;
    announce();
  });
  window.addEventListener("appinstalled", () => {
    offer = null;
    announce();
  });
}

export const installOffer = {
  subscribe(w: () => void) {
    watchers.add(w);
    return () => void watchers.delete(w);
  },
  available: () => offer !== null,
  async accept() {
    await offer?.prompt();
    offer = null;
    announce();
  },
};

// ---------- Notifications ----------

export type Ringing = "attente" | "impossible" | "installer" | "refuse" | "eteint" | "allume";

export async function ringing(): Promise<Ringing> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return isApple() && !isInstalled() ? "installer" : "impossible";
  }
  if (Notification.permission === "denied") return "refuse";
  const subscription = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (!subscription || Notification.permission !== "granted") return "eteint";
  const res = await fetch(`/api/notifications?appareil=${encodeURIComponent(subscription.endpoint)}`);
  return res.ok && ((await res.json()) as { known: boolean }).known ? "allume" : "eteint";
}

const deviceName = () => {
  const system = /iPhone/.test(navigator.userAgent) ? "iPhone" : isApple() ? "iPad" : /Android/.test(navigator.userAgent) ? "Android" : "Ordinateur";
  return isInstalled() ? `${system}, application` : system;
};

/** Must start from a tap: browsers only ask the question then. */
export async function ringHere(): Promise<Ringing> {
  if ((await Notification.requestPermission()) !== "granted") return Notification.permission === "denied" ? "refuse" : "eteint";
  await navigator.serviceWorker.register("/sw.js");
  const worker = await navigator.serviceWorker.ready;
  const res = await fetch("/api/notifications");
  if (!res.ok) throw new Error("Delta ne répond pas. Réessaie dans un instant.");
  const { key } = (await res.json()) as { key: string };
  // A subscription left by an earlier application would refuse the new key.
  await (await worker.pushManager.getSubscription())?.unsubscribe();
  const subscription = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const saved = await fetch("/api/notifications", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ subscription: subscription.toJSON(), label: deviceName() }),
  });
  if (!saved.ok) throw new Error("L'abonnement n'a pas pu être enregistré.");
  return "allume";
}

export async function silenceHere(): Promise<Ringing> {
  const subscription = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (subscription) {
    await fetch("/api/notifications", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: subscription.endpoint }) });
    await subscription.unsubscribe();
  }
  return "eteint";
}
