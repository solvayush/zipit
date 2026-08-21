"use client";

import { useEffect, useState } from "react";

type Status = "checking" | "idle" | "working" | "enabled" | "denied" | "unsupported" | "unconfigured" | "error";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function urlBase64ToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = `${value}${padding}`.replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

function serializeSubscription(subscription: PushSubscription) {
  const serialized = subscription.toJSON();
  const endpoint = serialized.endpoint;
  const p256dh = serialized.keys?.p256dh;
  const auth = serialized.keys?.auth;
  if (!endpoint || !p256dh || !auth) throw new Error("Browser returned an incomplete push subscription.");
  return { endpoint, expirationTime: serialized.expirationTime ?? null, keys: { p256dh, auth } };
}

async function saveSubscription(subscription: PushSubscription): Promise<void> {
  const response = await fetch("/api/push/subscription", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(serializeSubscription(subscription)),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(body.error || "Could not save notification settings.");
  }
}

async function deleteSubscription(subscription: PushSubscription): Promise<void> {
  const response = await fetch("/api/push/subscription", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(body.error || "Could not remove notification settings.");
  }
}

export function NotificationControl({
  reporterAllowed,
  onRequireSignIn,
}: {
  reporterAllowed: boolean;
  onRequireSignIn: () => void;
}) {
  const [status, setStatus] = useState<Status>("checking");
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      void Promise.resolve().then(() => { if (!cancelled) setStatus("unsupported"); });
      return () => { cancelled = true; };
    }
    if (!VAPID_PUBLIC_KEY) {
      void Promise.resolve().then(() => { if (!cancelled) setStatus("unconfigured"); });
      return () => { cancelled = true; };
    }

    void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((registration) => registration.pushManager.getSubscription())
      .then(async (existing) => {
        if (cancelled) return;
        setSubscription(existing);
        if (existing && reporterAllowed) await saveSubscription(existing);
        if (!cancelled) setStatus(existing ? "enabled" : Notification.permission === "denied" ? "denied" : "idle");
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "Notifications could not start.");
          setStatus("error");
        }
      });

    return () => { cancelled = true; };
  }, [reporterAllowed]);

  async function toggleNotifications() {
    if (!reporterAllowed) {
      onRequireSignIn();
      return;
    }

    setStatus("working");
    setError(null);
    try {
      if (subscription) {
        await deleteSubscription(subscription);
        await subscription.unsubscribe();
        setSubscription(null);
        setStatus("idle");
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus("denied");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const nextSubscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
      await saveSubscription(nextSubscription);
      setSubscription(nextSubscription);
      setStatus("enabled");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Notification settings could not be changed.");
      setStatus("error");
    }
  }

  const label = status === "enabled"
    ? "NOTIFICATIONS ON"
    : status === "working" || status === "checking"
      ? "CHECKING PUSH..."
      : status === "denied"
        ? "PUSH BLOCKED"
        : status === "unsupported"
          ? "PUSH UNSUPPORTED"
          : status === "unconfigured"
            ? "PUSH NOT CONFIGURED"
            : "NOTIFY ME";
  const disabled = status === "working" || status === "checking" || status === "denied" || status === "unsupported" || status === "unconfigured";

  return (
    <button
      aria-pressed={status === "enabled"}
      className={status === "enabled" ? "notification-button pressable enabled" : "notification-button pressable"}
      disabled={disabled}
      onClick={() => void toggleNotifications()}
      title={error ?? (status === "denied" ? "Allow notifications in your browser settings." : undefined)}
      type="button"
    >
      <span aria-hidden="true">{status === "enabled" ? "●" : "○"}</span> {label}
    </button>
  );
}
